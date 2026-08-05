import { supabaseAdmin } from './supabase/server';

/**
 * Cotações do Frankfurter (dados de bancos centrais, gratuito, sem chave).
 * https://frankfurter.dev
 *
 * A tabela `cambio` é SOMENTE INSERÇÃO. A taxa de um dia é escrita uma vez e
 * nunca mais muda — o banco tem um gatilho que recusa UPDATE e DELETE.
 *
 * Isso importa mais do que parece. Banco central não publica sábado, domingo
 * nem feriado, e a cotação de hoje só sai no fim da tarde. Sem o congelamento,
 * um dia sem cotação própria pegava emprestada a do dia anterior, e no dia
 * seguinte — quando a cotação real chegava — o faturamento e o lucro DAQUELE
 * dia mudavam sozinhos. Agora o dia é fixado no primeiro movimento que recebe
 * (gatilho em fato_venda_dia, fato_gasto_dia e ocorrencia_financeira) e o
 * número fica igual para sempre.
 */

const API = 'https://api.frankfurter.dev/v1';

/** moedas que precisamos cotar: as das lojas + as das contas de anúncio */
async function moedasEmUso(): Promise<string[]> {
  const sb = supabaseAdmin();
  const [lojas, contas] = await Promise.all([
    sb.from('loja').select('moeda'),
    sb.from('conta_anuncio').select('moeda'),
  ]);
  const set = new Set<string>();
  for (const l of lojas.data ?? []) if (l.moeda) set.add(l.moeda);
  for (const c of contas.data ?? []) if (c.moeda) set.add(c.moeda);
  set.delete('USD'); // USD vale 1 USD, não precisa cotar
  return [...set];
}

/** busca as cotações de um dia e grava as que ainda não existem */
export async function buscarCotacoes(dia: string, moedas?: string[]) {
  const alvos = moedas ?? (await moedasEmUso());
  if (alvos.length === 0) return { dia, gravadas: 0, moedas: [] as string[] };

  const sb = supabaseAdmin();

  // já temos todas?
  const { data: existentes } = await sb.from('cambio')
    .select('moeda').eq('dia', dia).in('moeda', alvos);
  const jaTem = new Set((existentes ?? []).map((c: any) => c.moeda));
  const faltam = alvos.filter((m) => !jaTem.has(m));
  if (faltam.length === 0) return { dia, gravadas: 0, moedas: [] };

  const url = `${API}/${dia}?base=USD&symbols=${faltam.join(',')}`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Frankfurter respondeu HTTP ${r.status}`);

  const j = await r.json();
  const taxas: Record<string, number> = j?.rates ?? {};
  // a API devolve o dia útil mais próximo quando o pedido é fim de semana
  const diaReal = (j?.date as string) ?? dia;

  const linhas = Object.entries(taxas)
    .filter(([, v]) => Number(v) > 0)
    .map(([moeda, por_usd]) => ({ dia, moeda, por_usd: Number(por_usd) }));

  if (linhas.length === 0) return { dia, gravadas: 0, moedas: [] };

  // ignoreDuplicates: nunca sobrescreve uma cotação já gravada
  const { error } = await sb.from('cambio')
    .upsert(linhas, { onConflict: 'dia,moeda', ignoreDuplicates: true });
  if (error) throw new Error(error.message);

  return {
    dia, diaReal,
    gravadas: linhas.length,
    moedas: linhas.map((l) => l.moeda),
  };
}

/** preenche os últimos N dias — usado no primeiro uso e no cron */
export async function preencherCotacoes(dias = 90) {
  const moedas = await moedasEmUso();
  if (moedas.length === 0) {
    return { ok: true, aviso: 'Nenhuma moeda além de USD em uso.', dias: 0 };
  }

  const ate = new Date();
  const de = new Date();
  de.setDate(de.getDate() - dias);

  const strDe = de.toISOString().slice(0, 10);
  const strAte = ate.toISOString().slice(0, 10);

  // um pedido só cobre o período inteiro
  const url = `${API}/${strDe}..${strAte}?base=USD&symbols=${moedas.join(',')}`;
  const r = await fetch(url, { cache: 'no-store' });
  if (!r.ok) throw new Error(`Frankfurter respondeu HTTP ${r.status}`);

  const j = await r.json();
  const porDia: Record<string, Record<string, number>> = j?.rates ?? {};

  const linhas: { dia: string; moeda: string; por_usd: number }[] = [];
  for (const [dia, taxas] of Object.entries(porDia)) {
    for (const [moeda, valor] of Object.entries(taxas)) {
      if (Number(valor) > 0) linhas.push({ dia, moeda, por_usd: Number(valor) });
    }
  }
  if (linhas.length === 0) return { ok: true, gravadas: 0, moedas };

  const sb = supabaseAdmin();
  // em lotes, para não estourar o tamanho do request
  let gravadas = 0;
  for (let i = 0; i < linhas.length; i += 500) {
    const lote = linhas.slice(i, i + 500);
    const { error } = await sb.from('cambio')
      .upsert(lote, { onConflict: 'dia,moeda', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    gravadas += lote.length;
  }

  // garante que HOJE tem taxa fixada mesmo sem venda nenhuma ainda: assim o
  // dia já nasce congelado em vez de esperar o primeiro pedido
  const { data: congeladas } = await sb.rpc('congelar_cambio', { p_dia: strAte });

  return { ok: true, gravadas, congeladas: congeladas ?? 0, moedas, de: strDe, ate: strAte };
}

/**
 * Fixa a taxa de um dia com a última conhecida, se ele ainda não tiver a sua.
 * Use quando importar histórico de um período que o câmbio não cobre.
 */
export async function congelarDia(dia: string) {
  const sb = supabaseAdmin();
  const { data, error } = await sb.rpc('congelar_cambio', { p_dia: dia });
  if (error) throw new Error(error.message);
  return { dia, congeladas: data ?? 0 };
}

/** taxa de hoje para converter USD → moeda escolhida na tela */
export async function taxasDeHoje(): Promise<Record<string, number>> {
  const sb = supabaseAdmin();
  const { data } = await sb.from('cambio')
    .select('moeda, por_usd, dia')
    .order('dia', { ascending: false })
    .limit(200);

  const mapa: Record<string, number> = { USD: 1 };
  for (const c of data ?? []) {
    if (!(c.moeda in mapa)) mapa[c.moeda] = Number(c.por_usd);
  }
  return mapa;
}

/** dias sem cotação para alguma moeda em uso — a tela avisa */
export async function diasSemCotacao(de: string, ate: string) {
  const sb = supabaseAdmin();
  const { data } = await sb.from('v_resultado_dia')
    .select('dia, moeda_loja, cambio_ok')
    .gte('dia', de).lte('dia', ate).eq('cambio_ok', false);
  return data ?? [];
}

import { supabaseServer } from './supabase/server';
import type { Periodo } from './queries';
import { casa } from './sync-meta';

export type LinhaAds = {
  id: string;
  externa_id: string;
  nome: string;
  status: string | null;
  status_efetivo: string | null;
  orcamento_diario: number | null;
  gasto: number;
  impressoes: number;
  cliques: number;
  compras: number;
  valor_compras: number;
  loja_id?: string | null;
  tipo_orcamento?: string;
  pai_id?: string | null;
};

const n = (v: any) => Number(v ?? 0);

export type FiltroCampanha = {
  contas?: string[];      // vazio ou ausente = todas
  status?: string;        // 'ACTIVE' | 'PAUSED' | '' para qualquer
  nome?: string;
  loja?: string;
  semLoja?: boolean;      // só as que não casaram com nenhuma loja
};

/** Campanhas de VÁRIAS contas de uma vez, com filtros. */
export async function getCampanhasFiltradas(
  p: Periodo, f: FiltroCampanha = {}
): Promise<(LinhaAds & {
  conta_id: string; conta: string; moeda: string;
  loja_fixa_id: string | null;
  /** como o gasto do período se dividiu entre as lojas, do maior para o menor */
  lojas: { loja_id: string | null; gasto: number }[];
})[]> {
  const sb = await supabaseServer();

  let q = sb.from('campanha')
    .select('id, externa_id, nome, status, status_efetivo, orcamento_diario, loja_id, loja_fixa_id, conta_id, conta:conta_id(nome, moeda)');

  if (f.contas?.length) q = q.in('conta_id', f.contas);
  if (f.status) q = q.eq('status', f.status);
  // ilike já é insensível a maiúscula, igual ao casamento por nomenclatura
  if (f.nome?.trim()) q = q.ilike('nome', `%${f.nome.trim()}%`);

  const { data: brutas } = await q;
  if (!brutas || brutas.length === 0) return [];

  const ids = brutas.map((c: any) => c.id);

  // gasto_usd já vem convertido pela taxa de cada dia, igual ao resto do sistema
  const { data: fatos } = await sb.from('v_campanha_dia_usd')
    .select('dia, campanha_id, gasto_usd, impressoes, cliques, compras, valor_compras_usd')
    .gte('dia', p.de).lte('dia', p.ate).in('campanha_id', ids);

  const somas = agrupar(emUsd(fatos), 'campanha_id');

  /* ---- divisão por loja, DIA A DIA ----
     A mesma campanha pode ter rodado para a Cool Flow 1 até 25/07 e para a 2
     depois. Mostrar um selo de loja só seria mentira num período longo. Aqui
     cada dia de gasto é atribuído pelo vínculo que valia NAQUELE dia — o mesmo
     critério que o lucro usa — e o resultado é somado por loja. */
  const { data: vinculos } = await sb.from('vinculo_loja_conta').select('*');
  const mapa = new Map(brutas.map((c: any) => [c.id, c]));

  /* Atribuição feita à mão pelo botão "Atribuir" da lista de não identificado.
     Ela resolve um dia de uma campanha sem criar vínculo — sem olhar para cá, a
     tela mostraria "sem loja" numa campanha cujo gasto já está na loja certa. */
  const { data: resolvidos } = await sb.from('gasto_nao_atribuido')
    .select('dia, campanha_externa_id, resolvido_loja_id')
    .not('resolvido_loja_id', 'is', null)
    .gte('dia', p.de).lte('dia', p.ate);

  const naMao = new Map<string, string>();
  for (const r of resolvidos ?? []) {
    naMao.set(`${(r as any).campanha_externa_id}|${(r as any).dia}`, (r as any).resolvido_loja_id);
  }

  const lojaNoDia = (campanhaId: string, dia: string): string | null => {
    const c: any = mapa.get(campanhaId);
    if (!c) return null;

    const doDia = (vinculos ?? []).filter(
      (v: any) => v.conta_id === c.conta_id &&
        v.valido_de <= dia && (!v.valido_ate || v.valido_ate >= dia)
    );
    const achado = doDia.find((v: any) => casa(c.nome ?? '', v.padrao_nome));
    const unicoSemPadrao = doDia.length === 1 && !doDia[0].padrao_nome ? doDia[0] : null;

    // fixada a mão ganha de tudo: vale para todo o histórico da campanha
    return c.loja_fixa_id
      ?? achado?.loja_id
      ?? unicoSemPadrao?.loja_id
      ?? naMao.get(`${c.externa_id}|${dia}`)
      ?? null;
  };

  const porCampanha = new Map<string, Map<string, number>>();
  for (const f of fatos ?? []) {
    const gasto = n((f as any).gasto_usd);
    const loja = lojaNoDia((f as any).campanha_id, (f as any).dia) ?? 'sem';
    const m = porCampanha.get((f as any).campanha_id) ?? new Map<string, number>();
    m.set(loja, (m.get(loja) ?? 0) + gasto);
    porCampanha.set((f as any).campanha_id, m);
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const refDia = p.ate < hoje ? p.ate : hoje;

  return brutas
    .map((c: any) => {
      const divisao = [...(porCampanha.get(c.id) ?? new Map()).entries()]
        .map(([loja_id, gasto]) => ({ loja_id: loja_id === 'sem' ? null : loja_id, gasto }))
        // dia com gasto zero criava um selo "sem loja US$ 0.00" que é só ruído
        .filter((x) => x.gasto > 0.005)
        .sort((a, b) => b.gasto - a.gasto);

      // campanha sem gasto no período: mostra a loja do vínculo vigente hoje
      const semGasto = divisao.length === 0;
      const atual = semGasto ? lojaNoDia(c.id, refDia) : null;

      return {
        id: c.id, externa_id: c.externa_id, nome: c.nome,
        status: c.status, status_efetivo: c.status_efetivo,
        orcamento_diario: c.orcamento_diario ? n(c.orcamento_diario) : null,
        loja_id: semGasto ? atual : divisao[0]?.loja_id ?? null,
        loja_fixa_id: c.loja_fixa_id ?? null,
        lojas: semGasto
          ? (atual ? [{ loja_id: atual, gasto: 0 }] : [])
          : divisao,
        conta_id: c.conta_id,
        conta: c.conta?.nome ?? '—',
        moeda: c.conta?.moeda ?? 'USD',
        tipo_orcamento: c.orcamento_diario ? 'CBO' : 'ABO',
        ...(somas.get(c.id) ?? vazio()),
        pai_id: null,
      };
    })
    .filter((c: any) => {
      if (f.semLoja) return c.lojas.length === 0 || c.lojas.some((x: any) => !x.loja_id);
      // aparece se QUALQUER parte do gasto no período foi para essa loja
      if (f.loja) return c.lojas.some((x: any) => x.loja_id === f.loja);
      return true;
    })
    // quem gastou mais primeiro; sem gasto, ordena por nome
    .sort((a, b) => b.gasto - a.gasto || a.nome.localeCompare(b.nome));
}

/** campanhas de uma conta, com métricas somadas do período */
export async function getCampanhas(contaId: string, p: Periodo): Promise<LinhaAds[]> {
  const sb = await supabaseServer();

  const { data: campanhas } = await sb.from('campanha')
    .select('id, externa_id, nome, status, status_efetivo, orcamento_diario, loja_id, arquivado_em')
    .eq('conta_id', contaId)
    .order('nome');

  const ids = (campanhas ?? []).map((c: any) => c.id);
  if (ids.length === 0) return [];

  const { data: fatos } = await sb.from('v_campanha_dia_usd')
    .select('campanha_id, gasto_usd, impressoes, cliques, compras, valor_compras_usd')
    .gte('dia', p.de).lte('dia', p.ate).in('campanha_id', ids);

  const somas = agrupar(emUsd(fatos), 'campanha_id');

  return (campanhas ?? []).map((c: any) => ({
    id: c.id, externa_id: c.externa_id, nome: c.nome,
    status: c.status, status_efetivo: c.status_efetivo,
    orcamento_diario: c.orcamento_diario ? n(c.orcamento_diario) : null,
    loja_id: c.loja_id,
    tipo_orcamento: c.orcamento_diario ? 'CBO' : 'ABO',
    ...(somas.get(c.id) ?? vazio()),
    pai_id: null,
  }));
}

/** conjuntos de várias campanhas de uma vez */
export async function getConjuntos(campanhaIds: string[], p: Periodo): Promise<LinhaAds[]> {
  if (campanhaIds.length === 0) return [];
  const sb = await supabaseServer();

  const { data: conjuntos } = await sb.from('conjunto')
    .select('id, campanha_id, externa_id, nome, status, status_efetivo, orcamento_diario')
    .in('campanha_id', campanhaIds).is('arquivado_em', null).order('nome');

  const ids = (conjuntos ?? []).map((c: any) => c.id);
  if (ids.length === 0) return [];

  const { data: fatos } = await sb.from('v_conjunto_dia_usd')
    .select('conjunto_id, gasto_usd, impressoes, cliques, compras, valor_compras_usd')
    .gte('dia', p.de).lte('dia', p.ate).in('conjunto_id', ids);

  const somas = agrupar(emUsd(fatos), 'conjunto_id');

  return (conjuntos ?? []).map((c: any) => ({
    id: c.id, externa_id: c.externa_id, nome: c.nome,
    status: c.status, status_efetivo: c.status_efetivo,
    orcamento_diario: c.orcamento_diario ? n(c.orcamento_diario) : null,
    pai_id: c.campanha_id,
    ...(somas.get(c.id) ?? vazio()),
  }));
}

/** anúncios de vários conjuntos */
export async function getAnuncios(conjuntoIds: string[], p: Periodo): Promise<LinhaAds[]> {
  if (conjuntoIds.length === 0) return [];
  const sb = await supabaseServer();

  const { data: anuncios } = await sb.from('anuncio')
    .select('id, conjunto_id, externa_id, nome, status, status_efetivo')
    .in('conjunto_id', conjuntoIds).is('arquivado_em', null).order('nome');

  const ids = (anuncios ?? []).map((a: any) => a.id);
  if (ids.length === 0) return [];

  const { data: fatos } = await sb.from('v_anuncio_dia_usd')
    .select('anuncio_id, gasto_usd, impressoes, cliques, compras, valor_compras_usd')
    .gte('dia', p.de).lte('dia', p.ate).in('anuncio_id', ids);

  const somas = agrupar(emUsd(fatos), 'anuncio_id');

  return (anuncios ?? []).map((a: any) => ({
    id: a.id, externa_id: a.externa_id, nome: a.nome,
    status: a.status, status_efetivo: a.status_efetivo,
    orcamento_diario: null,
    pai_id: a.conjunto_id,
    ...(somas.get(a.id) ?? vazio()),
  }));
}

/** as últimas ações que o painel executou na Meta */
export async function getLogAcoes(limite = 30) {
  const sb = await supabaseServer();
  const { data } = await sb.from('log_acao')
    .select('*').order('quando', { ascending: false }).limit(limite);
  return data ?? [];
}

/** confere se a soma das campanhas bate com o gasto atribuído às lojas */
export async function getConferencia(contaId: string, p: Periodo) {
  const sb = await supabaseServer();
  const { data } = await sb.from('v_conferencia_gasto')
    .select('*').eq('conta_id', contaId).gte('dia', p.de).lte('dia', p.ate);

  const linhas = data ?? [];
  const campanhas = linhas.reduce((a: number, r: any) => a + n(r.gasto_campanhas), 0);
  const atribuido = linhas.reduce((a: number, r: any) => a + n(r.gasto_atribuido), 0);
  return { campanhas, atribuido, diferenca: campanhas - atribuido };
}

/* ---------------- auxiliares ---------------- */

/** as views *_usd ja convertem pela taxa de cada dia; aqui so renomeio */
function emUsd(fatos: any[] | null) {
  return (fatos ?? []).map((f: any) => ({
    ...f, gasto: f.gasto_usd, valor_compras: f.valor_compras_usd,
  }));
}

function vazio() {
  return { gasto: 0, impressoes: 0, cliques: 0, compras: 0, valor_compras: 0 };
}

function agrupar(fatos: any[], chave: string) {
  const m = new Map<string, ReturnType<typeof vazio>>();
  for (const f of fatos) {
    const k = f[chave];
    const cur = m.get(k) ?? vazio();
    cur.gasto += n(f.gasto);
    cur.impressoes += n(f.impressoes);
    cur.cliques += n(f.cliques);
    cur.compras += n(f.compras);
    cur.valor_compras += n(f.valor_compras);
    m.set(k, cur);
  }
  return m;
}

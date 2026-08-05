import { supabaseAdmin } from './supabase/server';

export type LinhaRelatorio = {
  conta: string; dia: string;
  lojas?: number; atribuido?: number; orfaos?: number; erro?: string;
};

/**
 * Puxa o gasto por CAMPANHA de cada conta Meta e atribui à loja pelo padrão
 * de nomenclatura do vínculo vigente NAQUELE DIA.
 * O que não casar vai para gasto_nao_atribuido — nunca some.
 *
 * Usado pelo cron diário e pelo botão "Sincronizar agora" do painel.
 */
export async function sincronizarMeta(diasAtras = 2): Promise<{
  ok: boolean; em: string; relatorio: LinhaRelatorio[]; aviso?: string;
}> {
  const token = process.env.META_ACCESS_TOKEN;
  const em = new Date().toISOString();

  if (!token) {
    return { ok: false, em, relatorio: [], aviso: 'META_ACCESS_TOKEN não configurado' };
  }

  const v = process.env.META_API_VERSION ?? 'v21.0';
  const sb = supabaseAdmin();

  // padrão: hoje e ontem — a Meta ajusta números do dia anterior por algumas horas.
  // Períodos maiores servem para preencher histórico.
  const n = Math.min(Math.max(Math.trunc(diasAtras) || 2, 1), 90);
  const dias = Array.from({ length: n }, (_, i) => {
    const d = new Date(); d.setDate(d.getDate() - i);
    return d.toISOString().slice(0, 10);
  });
  const desde = dias[dias.length - 1];
  const ate = dias[0];

  const { data: contas } = await sb.from('conta_anuncio')
    .select('id, conta_externa_id, nome')
    .eq('plataforma', 'meta')
    .is('arquivado_em', null)
    .not('conta_externa_id', 'is', null);

  const { data: vinculos } = await sb.from('vinculo_loja_conta').select('*');

  const relatorio: LinhaRelatorio[] = [];

  for (const conta of contas ?? []) {
    // UMA chamada cobre o período inteiro: time_increment=1 faz a Meta devolver
    // uma linha por dia. Sem isso, 16 contas x 30 dias estouraria o tempo da Vercel.
    let porDia = new Map<string, any[]>();
    try {
      const url =
        `https://graph.facebook.com/${v}/${conta.conta_externa_id}/insights` +
        `?level=campaign&fields=campaign_id,campaign_name,spend,impressions,clicks` +
        `&time_range=${encodeURIComponent(JSON.stringify({ since: desde, until: ate }))}` +
        `&time_increment=1&limit=500&access_token=${token}`;

      const r = await fetch(url, { cache: 'no-store' });
      const json = await r.json();

      if (json.error) {
        relatorio.push({ conta: conta.nome, dia: ate, erro: json.error.message });
        continue;
      }
      for (const c of json.data ?? []) {
        const d: string = c.date_start ?? '';
        if (!d) continue;
        porDia.set(d, [...(porDia.get(d) ?? []), c]);
      }
    } catch (e: any) {
      relatorio.push({ conta: conta.nome, dia: ate, erro: String(e?.message ?? e) });
      continue;
    }

    // De externa_id para o id interno da campanha. Sem isso, a métrica por
    // campanha só era gravada pelo "Sincronizar estrutura", e as duas tabelas
    // divergiam: o gasto por loja ia até hoje e o por campanha ficava para trás.
    const { data: camps } = await sb.from('campanha')
      .select('id, externa_id, loja_fixa_id').eq('conta_id', conta.id);
    const idDaCampanha = new Map(
      (camps ?? []).map((c: any) => [String(c.externa_id), c.id as string])
    );
    // loja escolhida a mão ganha do padrão de nomenclatura
    const lojaFixa = new Map(
      (camps ?? [])
        .filter((c: any) => c.loja_fixa_id)
        .map((c: any) => [String(c.externa_id), c.loja_fixa_id as string])
    );

    for (const [dia, linhas] of porDia) {
      try {
        // grava a métrica por campanha com os mesmos números do gasto por loja
        for (const c of linhas) {
          const interno = idDaCampanha.get(String(c.campaign_id));
          if (!interno) continue;   // campanha ainda não sincronizada estruturalmente
          await sb.from('fato_campanha_dia').upsert({
            dia,
            campanha_id: interno,
            gasto: parseFloat(c.spend ?? '0'),
            impressoes: parseInt(c.impressions ?? '0', 10),
            cliques: parseInt(c.clicks ?? '0', 10),
          }, { onConflict: 'dia,campanha_id' });
        }

        const doDia = (vinculos ?? []).filter(
          (x: any) =>
            x.conta_id === conta.id &&
            x.valido_de <= dia &&
            (!x.valido_ate || x.valido_ate >= dia)
        );

        const porLoja = new Map<string, { gasto: number; imp: number; cli: number }>();
        const orfaos: any[] = [];

        for (const c of linhas) {
          const gasto = parseFloat(c.spend ?? '0');
          if (!gasto) continue;

          const nome: string = c.campaign_name ?? '';
          const fixada = lojaFixa.get(String(c.campaign_id));
          const match = doDia.find((x: any) => casa(nome, x.padrao_nome));
          const destino = fixada
            ? { loja_id: fixada }
            : match ?? (doDia.length === 1 && !doDia[0].padrao_nome ? doDia[0] : null);

          if (destino) {
            const cur = porLoja.get(destino.loja_id) ?? { gasto: 0, imp: 0, cli: 0 };
            cur.gasto += gasto;
            cur.imp += parseInt(c.impressions ?? '0', 10);
            cur.cli += parseInt(c.clicks ?? '0', 10);
            porLoja.set(destino.loja_id, cur);
          } else {
            orfaos.push({
              dia, conta_id: conta.id,
              campanha_externa_id: c.campaign_id,
              campanha_nome: nome, gasto,
            });
          }
        }

        for (const [loja_id, val] of porLoja) {
          const { error } = await sb.from('fato_gasto_dia').upsert({
            dia, loja_id, conta_id: conta.id,
            gasto: val.gasto, impressoes: val.imp, cliques: val.cli,
            origem: 'meta_api', atualizado_em: new Date().toISOString(),
          }, { onConflict: 'dia,loja_id,conta_id' });

          if (error?.message.includes('fechado')) {
            // dia fechado: registra ajuste auditável em vez de sobrescrever
            await sb.from('log_ajuste').insert({
              tabela: 'fato_gasto_dia',
              chave: { dia, loja_id, conta_id: conta.id },
              campo: 'gasto', valor_novo: val.gasto,
              motivo: 'Meta reprocessou gasto após o fechamento do dia',
            });
          }
        }

        for (const o of orfaos) {
          const { data: existe } = await sb.from('gasto_nao_atribuido')
            .select('id').eq('dia', o.dia).eq('conta_id', o.conta_id)
            .eq('campanha_externa_id', o.campanha_externa_id).maybeSingle();
          if (existe) {
            await sb.from('gasto_nao_atribuido').update({ gasto: o.gasto }).eq('id', existe.id);
          } else {
            await sb.from('gasto_nao_atribuido').insert(o);
          }
        }

        relatorio.push({
          conta: conta.nome, dia,
          lojas: porLoja.size,
          atribuido: [...porLoja.values()].reduce((a, x) => a + x.gasto, 0),
          orfaos: orfaos.length,
        });
      } catch (e: any) {
        relatorio.push({ conta: conta.nome, dia, erro: String(e?.message ?? e) });
      }
    }
  }

  return { ok: true, em, relatorio };
}

/** padrão estilo SQL LIKE: [LOJA1]% , %escala% , etc. Sem padrão = não casa. */
export function casa(nome: string, padrao: string | null) {
  if (!padrao) return false;
  const re = new RegExp(
    '^' +
      padrao
        .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        .replace(/%/g, '.*')
        .replace(/_/g, '.') +
      '$',
    'i'
  );
  return re.test(nome);
}

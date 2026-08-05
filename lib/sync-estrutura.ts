import { supabaseAdmin } from './supabase/server';
import { lerCampanhas, lerConjuntos, lerAnuncios, lerInsightsPeriodo, traduzErro } from './meta-api';
import { casa } from './sync-meta';

const DIAS_ANUNCIO = 30; // métrica de anúncio só dos últimos 30 dias

export type Relatorio = {
  conta: string;
  campanhas?: number; conjuntos?: number; anuncios?: number;
  sumiram?: number; erro?: string;
  /** campanhas que ganharam loja sozinhas pelo {apelido} no título */
  pela_nomenclatura?: number;
};

/**
 * Espelha a estrutura da Meta no banco e traz as métricas de cada nível.
 *
 * IMPORTANTE: sincroniza UMA conta por vez quando `contaId` é passado.
 * Rodar todas de uma vez estoura o tempo da função na Vercel se você tem
 * muitas contas — cada conta são ~6 chamadas à Meta, e elas somam rápido.
 *
 * Regras:
 *  - objeto que sumiu da Meta é ARQUIVADO, nunca apagado (o histórico fica)
 *  - a loja sai do {apelido} no título da campanha e já fica fixada
 *  - campanha fixada à mão nunca é mexida pela nomenclatura: você manda
 */
export async function sincronizarEstrutura(opcoes: {
  contaId?: string;
  dias?: number;
  maxContas?: number;
} = {}): Promise<{ ok: boolean; em: string; relatorio: Relatorio[]; aviso?: string }> {
  const em = new Date().toISOString();
  const dias = opcoes.dias ?? 2;

  if (!process.env.META_ACCESS_TOKEN) {
    return { ok: false, em, relatorio: [], aviso: 'META_ACCESS_TOKEN não configurado' };
  }

  const sb = supabaseAdmin();
  const relatorio: Relatorio[] = [];

  let q = sb.from('conta_anuncio')
    .select('id, nome, conta_externa_id')
    .eq('plataforma', 'meta').is('arquivado_em', null)
    .not('conta_externa_id', 'is', null);

  if (opcoes.contaId) q = q.eq('id', opcoes.contaId);

  const { data: todas } = await q;
  const contas = opcoes.maxContas ? (todas ?? []).slice(0, opcoes.maxContas) : (todas ?? []);

  if (contas.length === 0) {
    return { ok: false, em, relatorio: [], aviso: 'Nenhuma conta Meta com ID externo cadastrada.' };
  }

  const { data: vinculos } = await sb.from('vinculo_loja_conta').select('*');

  // janela de datas para os insights
  const ate = new Date();
  const de = new Date();
  de.setDate(de.getDate() - (dias - 1));
  const strDe = de.toISOString().slice(0, 10);
  const strAte = ate.toISOString().slice(0, 10);

  for (const conta of contas) {
    try {
      const ext = conta.conta_externa_id!;
      const agora = new Date().toISOString();
      const hoje = strAte;

      /* ---------- 1. campanhas ---------- */
      const campanhasMeta = await lerCampanhas(ext);

      const doDia = (vinculos ?? []).filter(
        (v: any) => v.conta_id === conta.id &&
          v.valido_de <= hoje && (!v.valido_ate || v.valido_ate >= hoje)
      );

      const mapaCampanha = new Map<string, string>();

      for (const c of campanhasMeta) {
        const achado = doDia.find((v: any) => casa(c.name ?? '', v.padrao_nome));
        const unicaSemPadrao = doDia.length === 1 && !doDia[0].padrao_nome ? doDia[0] : null;
        const lojaId = achado?.loja_id ?? unicaSemPadrao?.loja_id ?? null;

        const { data } = await sb.from('campanha').upsert({
          conta_id: conta.id,
          externa_id: c.id,
          nome: c.name ?? c.id,
          objetivo: c.objective ?? null,
          status: c.status ?? null,
          status_efetivo: c.effective_status ?? null,
          orcamento_diario: c.daily_budget ? Number(c.daily_budget) / 100 : null,
          orcamento_total: c.lifetime_budget ? Number(c.lifetime_budget) / 100 : null,
          estrategia_lance: c.bid_strategy ?? null,
          loja_id: lojaId,
          criada_em_meta: c.created_time ?? null,
          visto_em: agora,
          arquivado_em: null,
        }, { onConflict: 'conta_id,externa_id' }).select('id').single();

        if (data) mapaCampanha.set(c.id, data.id);
      }

      /* ---------- 2. conjuntos ---------- */
      const conjuntosMeta = await lerConjuntos(ext);
      const mapaConjunto = new Map<string, string>();

      for (const cj of conjuntosMeta) {
        const campanhaUuid = mapaCampanha.get(cj.campaign_id);
        if (!campanhaUuid) continue;

        const { data } = await sb.from('conjunto').upsert({
          campanha_id: campanhaUuid,
          externa_id: cj.id,
          nome: cj.name ?? cj.id,
          status: cj.status ?? null,
          status_efetivo: cj.effective_status ?? null,
          orcamento_diario: cj.daily_budget ? Number(cj.daily_budget) / 100 : null,
          orcamento_total: cj.lifetime_budget ? Number(cj.lifetime_budget) / 100 : null,
          otimizacao: cj.optimization_goal ?? null,
          visto_em: agora,
          arquivado_em: null,
        }, { onConflict: 'campanha_id,externa_id' }).select('id').single();

        if (data) mapaConjunto.set(cj.id, data.id);
      }

      /* ---------- 3. anúncios ---------- */
      const anunciosMeta = await lerAnuncios(ext);
      const mapaAnuncio = new Map<string, string>();

      for (const a of anunciosMeta) {
        const conjuntoUuid = mapaConjunto.get(a.adset_id);
        if (!conjuntoUuid) continue;

        const { data } = await sb.from('anuncio').upsert({
          conjunto_id: conjuntoUuid,
          externa_id: a.id,
          nome: a.name ?? a.id,
          status: a.status ?? null,
          status_efetivo: a.effective_status ?? null,
          criativo_id: a.creative?.id ?? null,
          // é isto que permite duplicar mantendo curtidas e comentários
          post_id: a.creative?.effective_object_story_id
                ?? a.creative?.object_story_id ?? null,
          visto_em: agora,
          arquivado_em: null,
        }, { onConflict: 'conjunto_id,externa_id' }).select('id').single();

        if (data) mapaAnuncio.set(a.id, data.id);
      }

      /* ---------- 4. o que sumiu da Meta vira arquivado ---------- */
      const sumiram = await arquivarSumidos(sb, conta.id, agora);

      /* ---------- 5. métricas — 1 chamada por nível, não 1 por dia ---------- */
      await gravarMetricas(sb, ext, strDe, strAte, 'campaign',
        mapaCampanha, 'fato_campanha_dia', 'campanha_id');
      await gravarMetricas(sb, ext, strDe, strAte, 'adset',
        mapaConjunto, 'fato_conjunto_dia', 'conjunto_id');
      await gravarMetricas(sb, ext, strDe, strAte, 'ad',
        mapaAnuncio, 'fato_anuncio_dia', 'anuncio_id');

      /* ---------- 6. nomenclatura: {loja} no título fixa a campanha ----------
         Roda depois das métricas de propósito. Fixar uma campanha reatribui o
         gasto dela, e reatribuir antes de o gasto existir não moveria nada. */
      const { data: pelaNomenclatura } = await sb.rpc('aplicar_nomenclatura', {
        p_conta: conta.id,
      });

      relatorio.push({
        conta: conta.nome,
        campanhas: mapaCampanha.size,
        conjuntos: mapaConjunto.size,
        anuncios: mapaAnuncio.size,
        sumiram,
        pela_nomenclatura: (pelaNomenclatura ?? []).length || undefined,
      });
    } catch (e) {
      relatorio.push({ conta: conta.nome, erro: traduzErro(e) });
    }
  }

  await limparMetricaAntigaDeAnuncio(sb);
  return { ok: true, em, relatorio };
}

/* ---------------- auxiliares ---------------- */

async function gravarMetricas(
  sb: any, contaExterna: string, de: string, ate: string,
  nivel: 'campaign' | 'adset' | 'ad',
  mapa: Map<string, string>, tabela: string, coluna: string
) {
  if (mapa.size === 0) return;

  // uma chamada só cobrindo o período, quebrada por dia pela própria Meta
  const linhas = await lerInsightsPeriodo(contaExterna, nivel, de, ate);

  for (const l of linhas) {
    const externo =
      nivel === 'campaign' ? l.campanha_externa
      : nivel === 'adset' ? l.conjunto_externo
      : l.anuncio_externo;
    if (!externo || !l.dia) continue;

    const uuid = mapa.get(externo);
    if (!uuid) continue;

    const registro: Record<string, any> = {
      dia: l.dia, [coluna]: uuid,
      gasto: l.gasto, impressoes: l.impressoes, cliques: l.cliques,
      compras: Math.round(l.compras), valor_compras: l.valor_compras,
      atualizado_em: new Date().toISOString(),
    };
    if (nivel === 'campaign') registro.alcance = l.alcance;

    await sb.from(tabela).upsert(registro, { onConflict: `dia,${coluna}` });
  }
}

/** o que não foi visto nesta rodada sumiu da Meta — arquiva, não apaga */
async function arquivarSumidos(sb: any, contaId: string, agora: string) {
  const { data: campanhas } = await sb.from('campanha')
    .update({ arquivado_em: agora })
    .eq('conta_id', contaId).is('arquivado_em', null).lt('visto_em', agora)
    .select('id');

  const ids = (campanhas ?? []).map((c: any) => c.id);
  if (ids.length) {
    const { data: cjs } = await sb.from('conjunto')
      .update({ arquivado_em: agora }).in('campanha_id', ids)
      .is('arquivado_em', null).select('id');
    const cjIds = (cjs ?? []).map((c: any) => c.id);
    if (cjIds.length) {
      await sb.from('anuncio').update({ arquivado_em: agora })
        .in('conjunto_id', cjIds).is('arquivado_em', null);
    }
  }
  return ids.length;
}

/** métrica de anúncio é a que multiplica; mantemos só a janela recente */
async function limparMetricaAntigaDeAnuncio(sb: any) {
  const corte = new Date();
  corte.setDate(corte.getDate() - DIAS_ANUNCIO);
  await sb.from('fato_anuncio_dia').delete().lt('dia', corte.toISOString().slice(0, 10));
}

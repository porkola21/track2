import { supabaseServer } from './supabase/server';
import type {
  Loja, ContaAnuncio, ResultadoDia, GastoConta, Vinculo,
  Produto, Ocorrencia, NaoAtribuido,
} from './tipos';

/* ---------------- período ---------------- */

export type Periodo = { de: string; ate: string; rotulo: string };

export function resolverPeriodo(p?: string): Periodo {
  const hoje = new Date();
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const menos = (n: number) => {
    const d = new Date(hoje); d.setDate(d.getDate() - n); return iso(d);
  };
  // periodo especifico: p = "2026-07-18..2026-07-22" (um dia so = as duas iguais)
  const faixa = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/.exec(p ?? '');
  if (faixa) {
    const [de, ate] = faixa[1] <= faixa[2] ? [faixa[1], faixa[2]] : [faixa[2], faixa[1]];
    const br = (s: string) => s.slice(8, 10) + '/' + s.slice(5, 7);
    return { de, ate, rotulo: de === ate ? br(de) : `${br(de)} a ${br(ate)}` };
  }

  switch (p) {
    case 'hoje':    return { de: iso(hoje), ate: iso(hoje), rotulo: 'Hoje' };
    case 'ontem':   return { de: menos(1), ate: menos(1), rotulo: 'Ontem' };
    case '30d':     return { de: menos(29), ate: iso(hoje), rotulo: 'Últimos 30 dias' };
    case 'mes': {
      const p1 = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
      return { de: iso(p1), ate: iso(hoje), rotulo: 'Este mês' };
    }
    case 'mes_ant': {
      const p1 = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
      const uf = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
      return { de: iso(p1), ate: iso(uf), rotulo: 'Mês passado' };
    }
    default:        return { de: menos(6), ate: iso(hoje), rotulo: 'Últimos 7 dias' };
  }
}

/** período imediatamente anterior, do mesmo tamanho, para comparação */
export function periodoAnterior(p: Periodo): Periodo {
  const d1 = new Date(p.de + 'T12:00:00Z');
  const d2 = new Date(p.ate + 'T12:00:00Z');
  const dias = Math.round((d2.getTime() - d1.getTime()) / 86400000) + 1;
  const fim = new Date(d1); fim.setUTCDate(fim.getUTCDate() - 1);
  const ini = new Date(fim); ini.setUTCDate(ini.getUTCDate() - dias + 1);
  return {
    de: ini.toISOString().slice(0, 10),
    ate: fim.toISOString().slice(0, 10),
    rotulo: 'Período anterior',
  };
}

/* ---------------- cadastros ---------------- */

export async function getLojas(incluirArquivadas = false) {
  const sb = await supabaseServer();
  let q = sb.from('loja').select('*').order('nome');
  if (!incluirArquivadas) q = q.is('arquivado_em', null);
  const { data } = await q;
  return (data ?? []) as Loja[];
}

export async function getContas(incluirArquivadas = true) {
  const sb = await supabaseServer();
  let q = sb.from('conta_anuncio').select('*').order('nome');
  if (!incluirArquivadas) q = q.is('arquivado_em', null);
  const { data } = await q;
  return (data ?? []) as ContaAnuncio[];
}

export async function getProdutos() {
  const sb = await supabaseServer();
  const { data } = await sb.from('produto').select('*')
    .is('arquivado_em', null).order('nome');
  return (data ?? []) as Produto[];
}

/* ---------------- fatos ---------------- */

/**
 * Cotações mais recentes de cada moeda: quantas unidades valem 1 USD.
 * Usado para converter o que a view entrega em USD para a moeda da tela.
 */
export async function getTaxas(): Promise<Record<string, number>> {
  const sb = await supabaseServer();
  const { data } = await sb.from('cambio')
    .select('moeda, por_usd, dia')
    .order('dia', { ascending: false })
    .limit(300);

  const mapa: Record<string, number> = { USD: 1 };
  for (const c of data ?? []) {
    if (!(c.moeda in mapa)) mapa[c.moeda] = Number(c.por_usd);
  }
  return mapa;
}

/**
 * A view já devolve tudo em USD, convertido pela taxa congelada de cada dia.
 * O parâmetro `moeda` não filtra mais nada — a conversão para a moeda da
 * tela acontece na formatação.
 */
export async function getResultado(p: Periodo, lojaId?: string, _moeda?: string) {
  const sb = await supabaseServer();
  let q = sb.from('v_resultado_dia').select('*')
    .gte('dia', p.de).lte('dia', p.ate).order('dia');
  if (lojaId) q = q.eq('loja_id', lojaId);
  const { data } = await q;
  return (data ?? []).map((r: any) => ({
    ...r,
    faturamento_bruto: Number(r.faturamento_bruto),
    ads: Number(r.ads), custo_produto: Number(r.custo_produto),
    frete: Number(r.frete), taxa_gateway: Number(r.taxa_gateway),
    imposto_venda: Number(r.imposto_venda), chargeback: Number(r.chargeback),
    reembolso: Number(r.reembolso), custo_operacional: Number(r.custo_operacional),
    ajuste_ads: Number(r.ajuste_ads), lucro: Number(r.lucro),
    pedidos: Number(r.pedidos), unidades: Number(r.unidades),
  })) as ResultadoDia[];
}

export async function getGastoPorConta(p: Periodo) {
  const sb = await supabaseServer();
  const { data } = await sb.from('v_gasto_por_conta').select('*')
    .gte('dia', p.de).lte('dia', p.ate);
  return (data ?? []).map((r: any) => ({ ...r, gasto: Number(r.gasto) })) as GastoConta[];
}

export async function getVinculos() {
  const sb = await supabaseServer();
  const { data } = await sb.from('vinculo_loja_conta').select('*')
    .order('valido_de', { ascending: false });
  return (data ?? []) as Vinculo[];
}

/* ---------------- financeiro / caixa ---------------- */

const num = (v: any) => Number(v ?? 0);

/**
 * Sacado e retido por loja.
 *  - sacado: MOVIMENTO, somado dentro do período
 *  - retido: ESTADO, o lançamento mais recente (não depende do período)
 */
export async function getCaixa(p: Periodo) {
  const sb = await supabaseServer();
  const { data } = await sb.rpc('caixa_por_loja', { p_de: p.de, p_ate: p.ate });
  return (data ?? []).map((r: any) => {
    const taxa = num(r.por_usd) || 1;
    const retido = num(r.retido) + num(r.retido_travado);
    return {
      ...r,
      sacado: num(r.sacado),
      retido,
      sacado_usd: num(r.sacado) / taxa,
      retido_usd: retido / taxa,
      travado: num(r.retido_travado) > 0,
    };
  });
}

/** Histórico dos lançamentos de caixa. */
export async function getLancamentosCaixa(limite = 40) {
  const sb = await supabaseServer();
  const { data } = await sb.from('caixa_manual').select('*')
    .order('dia', { ascending: false }).limit(limite);
  return (data ?? []).map((r: any) => ({
    ...r, sacado: num(r.sacado), retido: num(r.retido),
  }));
}

/** Saldo preso pela payments, com o quanto os chargebacks já comeram. */
export async function getRetencoes() {
  const sb = await supabaseServer();
  const { data } = await sb.from('v_retencao').select('*')
    .order('travada_em', { ascending: false });
  return (data ?? []).map((r: any) => ({
    ...r,
    saldo_retido: Number(r.saldo_retido),
    consumido: Number(r.consumido),
    saldo_atual: Number(r.saldo_atual),
    valor_liberado: r.valor_liberado === null ? null : Number(r.valor_liberado),
  }));
}

export async function getNaoAtribuidos() {
  const sb = await supabaseServer();
  const { data } = await sb.from('gasto_nao_atribuido').select('*')
    .is('resolvido_em', null).order('dia', { ascending: false }).limit(60);
  return (data ?? []).map((r: any) => ({ ...r, gasto: Number(r.gasto) })) as NaoAtribuido[];
}

export async function getOcorrencias(p: Periodo) {
  const sb = await supabaseServer();
  const { data } = await sb.from('ocorrencia_financeira').select('*')
    .gte('dia', p.de).lte('dia', p.ate)
    .order('dia', { ascending: false }).limit(200);
  return (data ?? []).map((r: any) => ({ ...r, valor: Number(r.valor) })) as Ocorrencia[];
}

/** custos de produto com o produto embutido, ordenado por vigência */
export async function getCustosProduto() {
  const sb = await supabaseServer();
  const { data } = await sb.from('custo_produto')
    .select('*, produto:produto_id(id,nome,sku,loja_id)')
    .order('valido_de', { ascending: false });
  return (data ?? []).map((r: any) => ({
    ...r, custo_unitario: Number(r.custo_unitario),
  })) as (import('./tipos').CustoProduto & { produto: Produto })[];
}

/** unidades vendidas e custo aplicado por produto no período */
export async function getCogsPorProduto(p: Periodo, lojaId?: string) {
  const sb = await supabaseServer();
  // sem o filtro de loja, o ranking de produtos mostrava itens de OUTRAS lojas
  // mesmo com uma loja selecionada no topo — parecia produto duplicado
  // custo_usd já vem convertido pela taxa de cada dia; o valor cru está na
  // moeda da loja e formatá-lo como USD daria um número errado na tela
  let q = sb.from('v_cogs_dia_usd')
    .select('produto_id, unidades, pedidos, custo_usd, loja_id')
    .gte('dia', p.de).lte('dia', p.ate);
  if (lojaId) q = q.eq('loja_id', lojaId);
  const { data } = await q;
  const mapa = new Map<string, {
    unidades: number; pedidos: number; custo: number; loja_id: string;
  }>();
  for (const r of (data ?? []) as any[]) {
    const cur = mapa.get(r.produto_id)
      ?? { unidades: 0, pedidos: 0, custo: 0, loja_id: r.loja_id };
    cur.unidades += Number(r.unidades);
    cur.pedidos += Number(r.pedidos ?? 0);
    cur.custo += Number(r.custo_usd);
    mapa.set(r.produto_id, cur);
  }
  return mapa;
}

/** produtos que venderam sem custo cadastrado no período */
export async function getProdutosSemCusto() {
  const sb = await supabaseServer();
  const { data } = await sb.from('produto')
    .select('id,nome,loja_id,custo_produto(id)')
    .is('arquivado_em', null);
  return ((data ?? []) as any[])
    .filter((p) => !p.custo_produto || p.custo_produto.length === 0)
    .map((p) => ({ id: p.id, nome: p.nome, loja_id: p.loja_id })) as
    { id: string; nome: string; loja_id: string | null }[];
}

export async function getDiasFechados(p: Periodo) {
  const sb = await supabaseServer();
  const { data } = await sb.from('fechamento_dia').select('dia')
    .gte('dia', p.de).lte('dia', p.ate);
  return new Set((data ?? []).map((r: any) => r.dia as string));
}

/** quando a Meta foi sincronizada pela última vez */
export async function getUltimaSyncMeta() {
  const sb = await supabaseServer();
  const { data } = await sb.from('fato_gasto_dia')
    .select('atualizado_em')
    .eq('origem', 'meta_api')
    .order('atualizado_em', { ascending: false })
    .limit(1).maybeSingle();
  return (data?.atualizado_em as string | undefined) ?? null;
}

/** faturamento por hora do dia (usa a tabela de pedidos crus, se houver) */
export async function getFaturamentoPorHora(diaISO: string, lojaId?: string) {
  const sb = await supabaseServer();
  let q = sb.from('pedido_hora').select('hora, faturamento, pedidos').eq('dia', diaISO);
  if (lojaId) q = q.eq('loja_id', lojaId);
  const { data, error } = await q;
  const horas = Array.from({ length: 24 }, (_, h) => ({ hora: h, faturamento: 0, pedidos: 0 }));
  if (error || !data) return horas;
  for (const r of data as any[]) {
    horas[r.hora].faturamento += Number(r.faturamento);
    horas[r.hora].pedidos += Number(r.pedidos);
  }
  return horas;
}

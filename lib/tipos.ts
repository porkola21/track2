export type Loja = {
  id: string; nome: string; cor: string; moeda: string; fuso: string;
  shopify_dominio: string | null; shopify_token?: string | null;
  /** agrupa versões da mesma operação: Cool Flow 1, 2 e 3 somam como uma linha */
  marca?: string | null;
  arquivado_em: string | null;
};

export type ContaAnuncio = {
  id: string; nome: string; plataforma: string; conta_externa_id: string | null;
  moeda: string; token_expira_em: string | null;
  arquivado_em: string | null; motivo_arquivo: string | null;
};

/** Todos os valores monetários vêm em USD, convertidos pela taxa do dia. */
export type ResultadoDia = {
  dia: string; loja_id: string; loja: string;
  faturamento_bruto: number; pedidos: number; unidades: number;
  ads: number; custo_produto: number; frete: number; taxa_gateway: number;
  imposto_venda: number; chargeback: number; reembolso: number;
  custo_operacional: number; ajuste_ads: number; lucro: number;
  // contexto de câmbio
  moeda_loja?: string; taxa_loja?: number | null; cambio_ok?: boolean;
  faturamento_original?: number; ads_original?: number;
};

export type GastoConta = {
  dia: string; conta_id: string; conta: string; arquivado_em: string | null;
  loja_id: string; loja: string; gasto: number;
};

export type Vinculo = {
  id: string; loja_id: string; conta_id: string; padrao_nome: string | null;
  valido_de: string; valido_ate: string | null;
};

export type Produto = {
  id: string; loja_id: string | null; sku: string | null; nome: string;
  /** 'unidade' = custo x quantidade · 'pedido' = uma vez por pedido */
  modo_custo?: 'unidade' | 'pedido';
  arquivado_em: string | null;
};

export type CustoProduto = {
  id: string; produto_id: string; custo_unitario: number;
  valido_de: string; valido_ate: string | null;
  /** faixa de quantidade que esta linha cobre. qtd_max null = sem teto */
  qtd_min?: number; qtd_max?: number | null;
  /** true = custo × quantidade · false = custo é o total da faixa */
  por_unidade?: boolean;
};

export type Ocorrencia = {
  id: string; dia: string; loja_id: string; tipo: string; valor: number;
  pedido_ref: string | null; dia_pedido_original: string | null; descricao: string | null;
};

export type NaoAtribuido = {
  id: string; dia: string; conta_id: string;
  campanha_externa_id: string | null; campanha_nome: string | null;
  gasto: number; resolvido_loja_id: string | null; resolvido_em: string | null;
};

/** Totais consolidados de um período */
export type Totais = {
  faturamento: number; ads: number; custo_produto: number; frete: number;
  gateway: number; imposto: number; chargeback: number; reembolso: number;
  operacional: number; lucro: number; pedidos: number; unidades: number;
  margem: number; roas: number; ticket: number; cpa: number;
};

export const ZERO: Totais = {
  faturamento: 0, ads: 0, custo_produto: 0, frete: 0, gateway: 0, imposto: 0,
  chargeback: 0, reembolso: 0, operacional: 0, lucro: 0, pedidos: 0, unidades: 0,
  margem: 0, roas: 0, ticket: 0, cpa: 0,
};

export function somar(linhas: ResultadoDia[]): Totais {
  const t = { ...ZERO };
  for (const r of linhas) {
    t.faturamento += Number(r.faturamento_bruto);
    t.ads += Number(r.ads);
    t.custo_produto += Number(r.custo_produto);
    t.frete += Number(r.frete);
    t.gateway += Number(r.taxa_gateway);
    t.imposto += Number(r.imposto_venda);
    t.chargeback += Number(r.chargeback);
    t.reembolso += Number(r.reembolso);
    t.operacional += Number(r.custo_operacional);
    t.lucro += Number(r.lucro);
    t.pedidos += Number(r.pedidos);
    t.unidades += Number(r.unidades);
  }
  t.margem = t.faturamento ? (t.lucro / t.faturamento) * 100 : 0;
  t.roas = t.ads ? t.faturamento / t.ads : 0;
  t.ticket = t.pedidos ? t.faturamento / t.pedidos : 0;
  t.cpa = t.pedidos ? t.ads / t.pedidos : 0;
  return t;
}

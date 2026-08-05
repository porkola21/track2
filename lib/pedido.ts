import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Processa UM pedido do Shopify: faturamento do dia, faturamento por hora
 * e COGS congelado com o custo vigente NO DIA do pedido.
 *
 * Usado tanto pelo webhook (tempo real) quanto pelo backfill (histórico).
 * É idempotente por dia: soma incrementos, então o backfill zera o dia antes.
 */
export async function processarPedido(
  sb: SupabaseClient,
  lojaId: string,
  pedido: any,
  fuso = 'America/Sao_Paulo'
): Promise<{ ok: boolean; dia: string; total: number; aviso?: string }> {
  const criado = new Date(pedido.created_at);
  const dia = diaLocal(criado, fuso);
  const hora = horaLocal(criado, fuso);

  const total = parseFloat(pedido.total_price ?? '0');
  const frete = parseFloat(
    pedido.total_shipping_price_set?.shop_money?.amount ?? '0'
  );
  const itens = pedido.line_items ?? [];
  const unidades = itens.reduce((a: number, i: any) => a + (i.quantity ?? 0), 0);

  /* ----------------------------------------------------------------
     Tudo é gravado numa única chamada ao banco, por dois motivos:

     1. A soma acontece dentro do INSERT. Antes eu lia o total do dia,
        somava e gravava — dois pedidos simultâneos liam o mesmo valor e
        um deles sumia. Já aconteceu em produção.

     2. O id do pedido vira trava. Um pedido pago no checkout dispara
        orders/create E orders/paid, e a Shopify reenvia o webhook se a
        resposta demorar. A segunda chegada é ignorada em vez de dobrar
        o faturamento.
     ---------------------------------------------------------------- */

  // resolve os produtos antes; o mesmo produto em duas linhas vira uma só
  const porProduto = new Map<string, number>();
  for (const item of itens) {
    const produtoId = await acharOuCriarProduto(sb, lojaId, item);
    if (!produtoId) continue;
    porProduto.set(produtoId, (porProduto.get(produtoId) ?? 0) + (item.quantity ?? 0));
  }

  const idExterno = String(pedido.id ?? pedido.admin_graphql_api_id ?? '');

  const { data: resultado, error } = await sb.rpc('registrar_pedido', {
    p_loja: lojaId,
    p_pedido_externo: idExterno,
    p_dia: dia,
    p_hora: hora,
    p_total: total,
    p_frete: frete,
    p_unidades: unidades,
    p_itens: [...porProduto.entries()].map(([produto_id, un]) => ({
      produto_id, unidades: un,
    })),
  });

  if (error) {
    if (error.message.includes('fechado')) {
      await sb.from('log_ajuste').insert({
        tabela: 'fato_venda_dia', chave: { dia, loja_id: lojaId },
        campo: 'faturamento_bruto', valor_novo: total,
        motivo: `pedido ${pedido.name ?? pedido.id} chegou depois do fechamento do dia`,
      });
      return { ok: true, dia, total, aviso: 'dia fechado, gravado como ajuste' };
    }
    return { ok: false, dia, total, aviso: error.message };
  }

  if (resultado === 'duplicado') {
    return { ok: true, dia, total, aviso: 'pedido já contabilizado, ignorado' };
  }

  return { ok: true, dia, total };
}

/**
 * Casa por SKU, depois por nome — SEMPRE dentro da mesma loja.
 *
 * Duas lojas podem vender o mesmo produto com o mesmo nome e custos diferentes.
 * Se a busca fosse global, o custo de uma vazaria para a outra e o lucro das
 * duas sairia errado. Por isso todo filtro aqui tem eq('loja_id', lojaId).
 *
 * Produtos antigos sem loja (loja_id null) ainda são aceitos como reserva, mas
 * só depois de não achar nada na loja certa.
 */
export async function acharOuCriarProduto(
  sb: SupabaseClient, lojaId: string, item: any
): Promise<string | null> {
  const nome = String(item.title ?? '').trim().toLowerCase();
  const sku = item.sku ? String(item.sku).trim() : null;

  if (sku) {
    const { data } = await sb.from('produto')
      .select('id').eq('loja_id', lojaId).eq('sku', sku)
      .is('arquivado_em', null).maybeSingle();
    if (data?.id) return data.id;
  }
  if (nome) {
    const { data } = await sb.from('produto')
      .select('id').eq('loja_id', lojaId).eq('nome_norm', nome)
      .is('arquivado_em', null).maybeSingle();
    if (data?.id) return data.id;
  }

  // cadastro antigo, sem loja fixa
  if (sku) {
    const { data } = await sb.from('produto')
      .select('id').is('loja_id', null).eq('sku', sku)
      .is('arquivado_em', null).maybeSingle();
    if (data?.id) return data.id;
  }
  if (nome) {
    const { data } = await sb.from('produto')
      .select('id').is('loja_id', null).eq('nome_norm', nome)
      .is('arquivado_em', null).maybeSingle();
    if (data?.id) return data.id;
  }

  const { data } = await sb.from('produto')
    .insert({ nome: item.title ?? 'Produto sem nome', sku, loja_id: lojaId })
    .select('id').single();
  return data?.id ?? null;
}

/** zera um dia antes de reimportar, pra o backfill não somar em cima */
export async function limparDia(sb: SupabaseClient, lojaId: string, dia: string) {
  // feito no banco porque também precisa apagar a trava de idempotência —
  // senão a reimportação acharia que todo pedido já tinha sido contado
  await sb.rpc('limpar_dia', { p_loja: lojaId, p_dia: dia });
}

/* ---------- data no fuso da loja, não em UTC ---------- */

export function diaLocal(d: Date, fuso: string) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(d); // en-CA já sai YYYY-MM-DD
}

export function horaLocal(d: Date, fuso: string) {
  return Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: fuso, hour: '2-digit', hour12: false,
    }).format(d)
  ) % 24;
}

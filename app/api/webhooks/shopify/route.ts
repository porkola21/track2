import { NextResponse, type NextRequest } from 'next/server';
import crypto from 'crypto';
import { supabaseAdmin } from '@/lib/supabase/server';
import { processarPedido, diaLocal } from '@/lib/pedido';
import { avisarVenda } from '@/lib/push';

export const dynamic = 'force-dynamic';

/**
 * Recebe orders/paid, orders/create e refunds/create.
 *
 * Autenticação: aceita HMAC (webhook criado à mão no admin) OU a chave
 * na querystring ?k= (webhook criado por nós via API, que é assinado com
 * o secret do app e não com um segredo nosso).
 */
export async function POST(req: NextRequest) {
  const cru = await req.text();

  const chaveUrl = req.nextUrl.searchParams.get('k');
  const segredo = process.env.SHOPIFY_WEBHOOK_SECRET ?? '';
  const assinatura = req.headers.get('x-shopify-hmac-sha256');

  const porChave = !!segredo && chaveUrl === segredo;
  const porHmac = !!segredo && !!assinatura && confereHmac(cru, assinatura, segredo);

  if (!porChave && !porHmac) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  const dominio = req.headers.get('x-shopify-shop-domain');
  const topico = req.headers.get('x-shopify-topic') ?? 'orders/paid';
  if (!dominio) return NextResponse.json({ erro: 'sem domínio' }, { status: 400 });

  const corpo = JSON.parse(cru);
  const sb = supabaseAdmin();

  const { data: loja } = await sb.from('loja')
    .select('id, nome, fuso, moeda').eq('shopify_dominio', dominio)
    .is('arquivado_em', null).maybeSingle();

  if (!loja) {
    return NextResponse.json({ erro: `loja ${dominio} não cadastrada` }, { status: 404 });
  }
  const fuso = loja.fuso ?? 'America/Sao_Paulo';

  /* ---------- reembolso: entra NO DIA EM QUE CAI ---------- */
  if (topico.startsWith('refunds/')) {
    const valor = somaReembolso(corpo);
    if (valor <= 0) return NextResponse.json({ ok: true, ignorado: 'reembolso zerado' });

    const hoje = diaLocal(new Date(), fuso);

    const { error } = await sb.from('ocorrencia_financeira').insert({
      dia: hoje,                              // dia em que o reembolso caiu
      loja_id: loja.id,
      tipo: 'reembolso',
      valor,
      pedido_ref: String(corpo.order_id ?? ''),
      dia_pedido_original: corpo.processed_at
        ? diaLocal(new Date(corpo.processed_at), fuso)
        : null,
      descricao: corpo.note ?? 'reembolso via Shopify',
    });
    if (error) return NextResponse.json({ erro: error.message }, { status: 500 });

    return NextResponse.json({ ok: true, tipo: 'reembolso', dia: hoje, valor });
  }

  /* ---------- pedido ---------- */
  // orders/create só entra se já vier pago; senão esperamos o orders/paid
  if (topico === 'orders/create' && corpo.financial_status !== 'paid') {
    return NextResponse.json({ ok: true, ignorado: 'pedido ainda não pago' });
  }

  const r = await processarPedido(sb, loja.id, corpo, fuso);

  // Avisa no celular. Três travas, nesta ordem:
  //  1. só venda PAGA — pedido criado e não pago não é venda;
  //  2. só venda nova — pedido repetido devolve `aviso` e não apita de novo;
  //  3. dentro de avisarVenda, o id do pedido é gravado antes do envio.
  const pago = topico === 'orders/paid' || corpo.financial_status === 'paid';
  if (pago && r.ok && !r.aviso) {
    await avisarVenda({
      lojaId: loja.id,
      lojaNome: loja.nome,
      moeda: loja.moeda ?? 'USD',
      valor: Number(r.total ?? 0),
      dia: r.dia ?? diaLocal(new Date(), fuso),
      pedido: String(corpo.id ?? corpo.order_number ?? Date.now()),
    }).catch(() => { /* aviso não pode derrubar o registro da venda */ });
  }

  return NextResponse.json(r, { status: r.ok ? 200 : 500 });
}

function confereHmac(cru: string, assinatura: string, segredo: string) {
  try {
    const esperado = crypto.createHmac('sha256', segredo).update(cru, 'utf8').digest('base64');
    const a = Buffer.from(assinatura);
    const b = Buffer.from(esperado);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

/** soma as linhas do reembolso + ajustes de frete/imposto */
function somaReembolso(r: any) {
  const itens = (r.refund_line_items ?? []).reduce(
    (a: number, i: any) => a + parseFloat(i.subtotal ?? '0') + parseFloat(i.total_tax ?? '0'),
    0
  );
  const ajustes = (r.order_adjustments ?? []).reduce(
    (a: number, i: any) => a + Math.abs(parseFloat(i.amount ?? '0')),
    0
  );
  return Math.round((itens + ajustes) * 100) / 100;
}

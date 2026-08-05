import webpush from 'web-push';
import { supabaseAdmin } from './supabase/server';

/**
 * Envio de notificação para os celulares inscritos.
 *
 * Limite de plataforma que vale registrar: notificação entregue por push toca
 * o som PADRÃO do aparelho. Nem iPhone nem Android deixam um site escolher o
 * som. Som próprio só com o app aberto — isso está no ChaChing.
 */

const PUB = process.env.VAPID_PUBLIC_KEY ?? '';
const PRIV = process.env.VAPID_PRIVATE_KEY ?? '';
const CONTATO = process.env.VAPID_CONTATO ?? 'mailto:dono@trackultimate.app';

let pronto = false;
function preparar() {
  if (pronto) return PUB && PRIV;
  if (!PUB || !PRIV) return false;
  webpush.setVapidDetails(CONTATO, PUB, PRIV);
  pronto = true;
  return true;
}

export type Aviso = {
  titulo: string;
  corpo: string;
  url?: string;
  tag?: string;        // avisos com a mesma tag se substituem em vez de empilhar
};

/** Envia para todos os aparelhos inscritos. Remove os que não existem mais. */
export async function enviarAviso(a: Aviso) {
  if (!preparar()) return { ok: false, erro: 'VAPID não configurado', enviados: 0 };

  const sb = supabaseAdmin();
  const { data: inscritos } = await sb.from('push_inscricao').select('*');
  if (!inscritos?.length) return { ok: true, enviados: 0, aviso: 'nenhum aparelho inscrito' };

  const carga = JSON.stringify({
    titulo: a.titulo, corpo: a.corpo, url: a.url ?? '/m', tag: a.tag,
  });

  let enviados = 0;
  const mortos: string[] = [];

  await Promise.all(inscritos.map(async (i: any) => {
    try {
      await webpush.sendNotification(
        { endpoint: i.endpoint, keys: { p256dh: i.p256dh, auth: i.auth } },
        carga,
        { TTL: 3600, urgency: 'high' }
      );
      enviados++;
    } catch (e: any) {
      // 404 e 410 = inscrição morta: o app foi desinstalado ou a permissão caiu
      if (e?.statusCode === 404 || e?.statusCode === 410) mortos.push(i.endpoint);
    }
  }));

  if (mortos.length) {
    await sb.from('push_inscricao').delete().in('endpoint', mortos);
  }

  await sb.from('push_inscricao')
    .update({ ultimo_envio: new Date().toISOString() })
    .in('endpoint', inscritos.map((i: any) => i.endpoint).filter((e: string) => !mortos.includes(e)));

  return { ok: true, enviados, removidos: mortos.length };
}

/** Garante que o mesmo aviso não sai duas vezes. */
export async function avisarUmaVez(tipo: string, chave: string, a: Aviso) {
  const sb = supabaseAdmin();
  const { error } = await sb.from('aviso_enviado').insert({ tipo, chave });
  if (error) return { ok: true, repetido: true, enviados: 0 };  // já foi
  return enviarAviso(a);
}

/** Cotação congelada do dia para converter o valor da venda em dólar. */
async function paraUsd(moeda: string, valor: number, dia: string) {
  if (!moeda || moeda === 'USD') return valor;
  const sb = supabaseAdmin();
  const { data } = await sb.from('cambio')
    .select('por_usd')
    .eq('moeda', moeda)
    .lte('dia', dia)
    .order('dia', { ascending: false })
    .limit(1)
    .maybeSingle();
  const t = Number(data?.por_usd ?? 0);
  return t > 0 ? valor / t : valor;
}

/**
 * O único aviso que existe: venda PAGA.
 *
 * Sai depois de o pedido entrar de verdade no banco, e só para pedido novo —
 * a Shopify reenvia webhook, e ouvir duas vezes a mesma venda faria você
 * duvidar do número.
 *
 * Não existe aviso de resumo, de prejuízo nem de silêncio. O painel é para
 * olhar quando você quiser; o celular só apita quando entra dinheiro.
 */
export async function avisarVenda(a: {
  lojaId: string; lojaNome: string; moeda: string;
  valor: number; dia: string; pedido: string;
}) {
  const cfg = await lerConfigAviso();
  if (!cfg.avisar_venda) return { ok: true, enviados: 0, aviso: 'desligado' };

  const usd = await paraUsd(a.moeda, a.valor, a.dia);
  const minimo = Number(cfg.venda_valor_minimo ?? 0);
  if (minimo > 0 && usd < minimo) {
    return { ok: true, enviados: 0, aviso: 'abaixo do mínimo' };
  }

  const dinheiro = usd.toLocaleString('pt-BR', {
    style: 'currency', currency: 'USD', minimumFractionDigits: 2,
  }).replace('US$', 'US$ ');

  // tag por pedido: se a mesma entrega chegar duas vezes, substitui em vez de empilhar
  return avisarUmaVez('venda', `${a.lojaId}|${a.pedido}`, {
    titulo: `Venda · ${a.lojaNome}`,
    corpo: `${dinheiro}`,
    url: '/m',
    tag: `venda-${a.pedido}`,
  });
}

export async function lerConfigAviso() {
  const sb = supabaseAdmin();
  const { data } = await sb.from('config_aviso')
    .select('avisar_venda, venda_valor_minimo').eq('id', true).maybeSingle();
  return data ?? { avisar_venda: true, venda_valor_minimo: 0 };
}

import { supabaseAdmin } from './supabase/server';
import { processarPedido, limparDia, diaLocal } from './pedido';

// Versões do Shopify vivem 12 meses. 2025-01 já morreu — não voltar para ela.
const API = '2026-07';

export function normalizarDominio(d: string) {
  return d.trim().toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '');
}

/* =====================================================================
   TOKEN — client credentials grant
   A Shopify nao entrega mais token permanente. Trocamos Client ID +
   Chave secreta por um token que vale 24h e renovamos antes de vencer.
   ===================================================================== */

export type Cred = { dominio: string; clientId: string; clientSecret: string };

/** cache por instancia, para nao pedir token a cada chamada */
const memoria = new Map<string, { token: string; expira: number }>();

const FOLGA = 5 * 60_000; // renova 5 min antes de vencer

/** Pede um token novo. Nao usa cache. */
export async function trocarPorToken(c: Cred) {
  const r = await fetch(`https://${c.dominio}/admin/oauth/access_token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: c.clientId,
      client_secret: c.clientSecret,
    }),
    cache: 'no-store',
  });
  const texto = await r.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* resposta nao-JSON */ }

  if (!r.ok || !json?.access_token) {
    throw new Error(traduzToken(json, r.status, texto));
  }
  // expires_in vem em segundos (86399 = 24h)
  const validade = Number(json.expires_in ?? 86399) * 1000;
  return { token: String(json.access_token), expira: Date.now() + validade };
}

/** Token valido, do cache de memoria ou pedindo um novo. */
export async function obterToken(c: Cred): Promise<string> {
  const chave = `${c.dominio}:${c.clientId}`;
  const guardado = memoria.get(chave);
  if (guardado && Date.now() < guardado.expira - FOLGA) return guardado.token;

  const novo = await trocarPorToken(c);
  memoria.set(chave, novo);
  return novo.token;
}

/**
 * Token de uma loja ja cadastrada. Reaproveita o que esta no banco enquanto
 * for valido; se venceu, pede outro e grava. Assim varias instancias da
 * Vercel nao ficam pedindo token a toa.
 */
export async function tokenDaLoja(
  lojaId: string,
  /**
   * Força um token novo mesmo que o guardado ainda esteja no prazo.
   * Necessário depois de mudar os escopos do app: o token antigo continua
   * válido por 24h, mas carrega as permissões velhas e a chamada dá 403.
   */
  forcar = false
): Promise<{ token: string; dominio: string; fuso: string }> {
  const sb = supabaseAdmin();
  const { data: l } = await sb.from('loja')
    .select('shopify_dominio, shopify_token, shopify_token_expira_em, shopify_client_id, shopify_client_secret, fuso')
    .eq('id', lojaId).single();

  if (!l?.shopify_dominio) throw new Error('Essa loja nao tem Shopify conectado.');
  const dominio = String(l.shopify_dominio);
  const fuso = String(l.fuso ?? 'America/Sao_Paulo');

  const vence = l.shopify_token_expira_em ? Date.parse(l.shopify_token_expira_em) : 0;
  if (!forcar && l.shopify_token && Date.now() < vence - FOLGA) {
    return { token: String(l.shopify_token), dominio, fuso };
  }
  if (forcar) memoria.delete(`${dominio}:${l.shopify_client_id}`);

  if (!l.shopify_client_id || !l.shopify_client_secret) {
    throw new Error(
      'Essa loja foi conectada pelo metodo antigo, que a Shopify desativou. ' +
      'Reconecte informando o Client ID e a Chave secreta do app.'
    );
  }

  const novo = await trocarPorToken({
    dominio,
    clientId: String(l.shopify_client_id),
    clientSecret: String(l.shopify_client_secret),
  });

  await sb.from('loja').update({
    shopify_token: novo.token,
    shopify_token_expira_em: new Date(novo.expira).toISOString(),
  }).eq('id', lojaId);

  return { token: novo.token, dominio, fuso };
}

function traduzToken(json: any, status: number, texto: string) {
  const e = String(json?.error ?? json?.errors ?? '');
  if (e.includes('shop_not_permitted')) {
    return 'A loja e o app nao estao na mesma organizacao do dev dashboard. ' +
           'Abra o dev dashboard, veja se a loja aparece na lista da mesma org do app.';
  }
  if (e.includes('invalid_client') || status === 401) {
    return 'Client ID ou Chave secreta incorretos. Confira em Configuracoes do app.';
  }
  if (status === 404) {
    return 'Dominio nao encontrado. Use o .myshopify.com exato da loja.';
  }
  return `Nao consegui pegar o token (HTTP ${status}): ${e || texto.slice(0, 160)}`;
}

/** Faz a chamada e devolve o corpo + a URL da próxima página (header Link). */
async function api(dominio: string, token: string, caminho: string) {
  const r = await fetch(`https://${dominio}/admin/api/${API}/${caminho}`, {
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    cache: 'no-store',
  });
  const texto = await r.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* resposta não-JSON */ }

  if (!r.ok) {
    throw new Error(
      json?.errors ? JSON.stringify(json.errors) : `HTTP ${r.status}: ${texto.slice(0, 200)}`
    );
  }
  return { json, proxima: proximaPagina(r.headers.get('link')) };
}

/** O Shopify manda a próxima página no header Link: <...page_info=xxx>; rel="next" */
function proximaPagina(link: string | null): string | null {
  if (!link) return null;
  for (const parte of link.split(',')) {
    if (!parte.includes('rel="next"')) continue;
    const m = parte.match(/<([^>]+)>/);
    if (!m) continue;
    const url = new URL(m[1]);
    return url.pathname.split(`/admin/api/${API}/`)[1] + url.search;
  }
  return null;
}

async function apiPost(dominio: string, token: string, caminho: string, corpo: any) {
  const r = await fetch(`https://${dominio}/admin/api/${API}/${caminho}`, {
    method: 'POST',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    body: JSON.stringify(corpo),
  });
  const json = await r.json().catch(() => null);
  if (!r.ok) {
    throw new Error(json?.errors ? JSON.stringify(json.errors) : `HTTP ${r.status}`);
  }
  return json;
}

/** Valida o token e devolve os dados da loja — nome, moeda, fuso. */
export async function descobrirLoja(dominio: string, token: string) {
  const { json } = await api(dominio, token, 'shop.json');
  const s = json.shop;
  return {
    nome: String(s.name),
    moeda: String(s.currency ?? 'BRL'),
    fuso: String(s.iana_timezone ?? 'America/Sao_Paulo'),
    dominio: String(s.myshopify_domain ?? dominio),
  };
}

/**
 * Cria os webhooks que faltam e REMOVE os de deploys antigos.
 *
 * Cada deploy na Vercel ganha uma URL própria (…-v21, …-v24). Como a checagem
 * era pelo endereço completo, todo deploy registrava um webhook novo e os
 * antigos continuavam ativos — apontando para versões diferentes do site que
 * gravam no MESMO banco. O pedido entrava uma vez e era contado várias.
 *
 * Agora qualquer webhook que aponte para /api/webhooks/shopify e não seja o
 * endereço atual é apagado.
 *
 * `orders/create` saiu da lista: um pedido pago no checkout dispara ele E o
 * `orders/paid`. Ficar só com `orders/paid` já é suficiente, e é o momento
 * certo — antes disso o dinheiro nem entrou.
 */
export async function garantirWebhooks(
  dominio: string, token: string, urlBase: string, chave: string
) {
  const topicos = ['orders/paid', 'refunds/create'];
  const endereco = `${urlBase}/api/webhooks/shopify?k=${encodeURIComponent(chave)}`;
  const nosso = `${urlBase}/api/webhooks/shopify`;

  const { json } = await api(dominio, token, 'webhooks.json?limit=250');
  const existentes: any[] = json?.webhooks ?? [];
  const criados: string[] = [];
  const jaTinha: string[] = [];
  const removidos: string[] = [];

  // limpa o que sobrou de deploys anteriores e o orders/create que dobrava
  for (const w of existentes) {
    const ehNosso = String(w.address).includes('/api/webhooks/shopify');
    if (!ehNosso) continue;

    const enderecoVelho = !String(w.address).startsWith(nosso);
    const topicoAposentado = !topicos.includes(w.topic);

    if (enderecoVelho || topicoAposentado) {
      try {
        await apiDelete(dominio, token, `webhooks/${w.id}.json`);
        removidos.push(`${w.topic} → ${String(w.address).split('/api/')[0]}`);
      } catch { /* se não der para apagar, seguimos: a trava do banco protege */ }
    }
  }

  for (const topic of topicos) {
    const achado = existentes.find(
      (w) => w.topic === topic && String(w.address).startsWith(nosso)
    );
    if (achado) { jaTinha.push(topic); continue; }
    await apiPost(dominio, token, 'webhooks.json', {
      webhook: { topic, address: endereco, format: 'json' },
    });
    criados.push(topic);
  }
  return { criados, jaTinha, removidos };
}

async function apiDelete(dominio: string, token: string, caminho: string) {
  const r = await fetch(`https://${dominio}/admin/api/${API}/${caminho}`, {
    method: 'DELETE',
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
  });
  if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status}`);
}

/**
 * Backfill: importa os pedidos pagos dos últimos N dias.
 * Zera cada dia antes de reprocessar, para poder rodar de novo sem duplicar.
 * Pula dias já fechados — o histórico congelado é intocável.
 */
export async function importarPedidos(
  lojaId: string, dominio: string, token: string, dias: number, fuso: string
) {
  const sb = supabaseAdmin();
  const desde = new Date();
  desde.setDate(desde.getDate() - dias);
  const desdeISO = desde.toISOString();

  const { data: fechados } = await sb.from('fechamento_dia')
    .select('dia').gte('dia', desdeISO.slice(0, 10));
  const trancados = new Set((fechados ?? []).map((f: any) => f.dia as string));

  // zera os dias abertos da janela, para reimportar sem somar em cima
  for (let i = 0; i <= dias; i++) {
    const d = new Date(desde);
    d.setDate(d.getDate() + i);
    const dia = diaLocal(d, fuso);
    if (!trancados.has(dia)) await limparDia(sb, lojaId, dia);
  }

  let caminho: string | null =
    `orders.json?status=any&financial_status=paid&limit=250` +
    `&created_at_min=${encodeURIComponent(desdeISO)}`;

  let importados = 0, pulados = 0, paginas = 0;

  while (caminho && paginas < 40) {
    paginas++;
    const { json, proxima } = await api(dominio, token, caminho);
    const pedidos: any[] = json?.orders ?? [];

    for (const p of pedidos) {
      const dia = diaLocal(new Date(p.created_at), fuso);
      if (trancados.has(dia)) { pulados++; continue; }
      const r = await processarPedido(sb, lojaId, p, fuso);
      if (r.ok) importados++;
    }
    caminho = proxima;
  }

  return { importados, pulados, dias, paginas };
}

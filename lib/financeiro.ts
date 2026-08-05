import { supabaseAdmin } from './supabase/server';
import { tokenDaLoja } from './shopify';
import { diaLocal } from './pedido';

const API = '2026-07';

/**
 * Cliente do Shopify Payments.
 *
 * Tudo aqui depende do escopo `read_shopify_payments_payouts`, que é
 * PROTEGIDO — não basta marcar, a Shopify precisa liberar. Quando não está
 * liberado a resposta vem 403, e traduzo para uma instrução em vez de um
 * erro cru.
 */

export class SemEscopoPayments extends Error {
  constructor() {
    super(
      'O app não tem permissão para ler o Shopify Payments. No dev dashboard, ' +
      'adicione os escopos read_shopify_payments_payouts e ' +
      'read_shopify_payments_accounts, clique em Lançar e reinstale o app na loja.'
    );
    this.name = 'SemEscopoPayments';
  }
}

async function api(dominio: string, token: string, caminho: string) {
  const r = await fetch(`https://${dominio}/admin/api/${API}/${caminho}`, {
    headers: { 'X-Shopify-Access-Token': token, 'Content-Type': 'application/json' },
    cache: 'no-store',
  });

  if (r.status === 403 || r.status === 401) throw new SemEscopoPayments();

  const texto = await r.text();
  let json: any = null;
  try { json = JSON.parse(texto); } catch { /* resposta não-JSON */ }

  if (!r.ok) {
    const msg = json?.errors ? JSON.stringify(json.errors) : texto.slice(0, 200);
    // a Shopify às vezes devolve 200 com "errors" falando de permissão
    if (/scope|permission|access/i.test(msg)) throw new SemEscopoPayments();
    throw new Error(`HTTP ${r.status}: ${msg}`);
  }
  if (json?.errors && /scope|permission|access/i.test(JSON.stringify(json.errors))) {
    throw new SemEscopoPayments();
  }

  return { json, proxima: proximaPagina(r.headers.get('link')) };
}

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

const n = (v: any) => Number(v ?? 0);

/**
 * Sincroniza saldo, repasses e movimentos de uma loja.
 * `dias` limita o histórico de movimentos, para não estourar o tempo da Vercel.
 */
export async function sincronizarFinanceiro(lojaId: string, dias = 60) {
  // Se der 403, quase sempre é o token antigo: ele vale 24h e continua com os
  // escopos de antes da mudança. Pede um novo e tenta de novo, uma vez.
  try {
    return await puxarFinanceiro(lojaId, dias, false);
  } catch (e: any) {
    if (e?.name !== 'SemEscopoPayments') throw e;
    return await puxarFinanceiro(lojaId, dias, true);
  }
}

async function puxarFinanceiro(lojaId: string, dias: number, tokenNovo: boolean) {
  const { token, dominio, fuso } = await tokenDaLoja(lojaId, tokenNovo);
  const sb = supabaseAdmin();

  const desde = new Date();
  desde.setDate(desde.getDate() - Math.min(Math.max(dias, 1), 180));
  const desdeISO = desde.toISOString().slice(0, 10);

  /* ---------- saldo ---------- */
  const { json: bal } = await api(dominio, token, 'shopify_payments/balance.json');
  const saldos = (bal?.balance ?? []) as any[];
  for (const s of saldos) {
    await sb.from('saldo_shopify').insert({
      loja_id: lojaId, moeda: String(s.currency), valor: n(s.amount),
    });
  }

  /* ---------- repasses ---------- */
  let caminho: string | null =
    `shopify_payments/payouts.json?limit=250&date_min=${desdeISO}`;
  let repasses = 0, paginas = 0;

  while (caminho && paginas < 10) {
    paginas++;
    const { json, proxima } = await api(dominio, token, caminho);
    for (const p of (json?.payouts ?? []) as any[]) {
      const resumo = p.summary ?? {};
      await sb.from('payout_shopify').upsert({
        loja_id: lojaId,
        externo_id: String(p.id),
        status: String(p.status),
        data: String(p.date),
        moeda: String(p.currency),
        valor: n(p.amount),
        resumo,
        retido: n(resumo.reserved_funds_gross_amount),
        atualizado_em: new Date().toISOString(),
      }, { onConflict: 'loja_id,externo_id' });
      repasses++;
    }
    caminho = proxima;
  }

  /* ---------- movimentos ---------- */
  caminho = `shopify_payments/balance/transactions.json?limit=250`;
  let movimentos = 0;
  paginas = 0;

  while (caminho && paginas < 20) {
    paginas++;
    const { json, proxima } = await api(dominio, token, caminho);
    const linhas = (json?.transactions ?? []) as any[];
    if (linhas.length === 0) break;

    let passouDoLimite = false;

    for (const t of linhas) {
      const quando = t.processed_at ? new Date(t.processed_at) : null;
      const dia = quando ? diaLocal(quando, fuso) : null;

      // a lista vem do mais novo para o mais velho; para quando sai da janela
      if (dia && dia < desdeISO) { passouDoLimite = true; continue; }

      await sb.from('mov_financeiro').upsert({
        loja_id: lojaId,
        externo_id: String(t.id),
        tipo: String(t.type ?? 'desconhecido'),
        pedido_externo_id: t.source_order_id ? String(t.source_order_id) : null,
        moeda: String(t.currency),
        valor: n(t.amount),
        taxa: Math.abs(n(t.fee)),
        liquido: n(t.net),
        processado_em: t.processed_at ?? null,
        dia,
        payout_externo_id: t.payout_id ? String(t.payout_id) : null,
        payout_status: t.payout_status ? String(t.payout_status) : null,
        atualizado_em: new Date().toISOString(),
      }, { onConflict: 'loja_id,externo_id' });
      movimentos++;
    }

    if (passouDoLimite) break;
    caminho = proxima;
  }

  return { ok: true, repasses, movimentos, saldos: saldos.length, desde: desdeISO };
}

/** Roda para todas as lojas com Shopify conectado. */
export async function sincronizarFinanceiroTodas(dias = 60) {
  const sb = supabaseAdmin();
  const { data: lojas } = await sb.from('loja')
    .select('id, nome')
    .not('shopify_dominio', 'is', null)
    .is('arquivado_em', null);

  const relatorio: any[] = [];
  for (const l of lojas ?? []) {
    try {
      relatorio.push({ loja: l.nome, ...(await sincronizarFinanceiro(l.id, dias)) });
    } catch (e: any) {
      relatorio.push({ loja: l.nome, ok: false, erro: String(e?.message ?? e) });
    }
  }
  return { ok: relatorio.every((r) => r.ok), relatorio };
}

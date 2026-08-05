'use server';

import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { supabaseServer, supabaseAdmin } from './supabase/server';
import {
  descobrirLoja, garantirWebhooks, importarPedidos, normalizarDominio,
  trocarPorToken, tokenDaLoja,
} from './shopify';
import { listarContasMeta } from './meta';
import type { Resultado } from './actions';

async function souDono() {
  const sb = await supabaseServer();
  const { data } = await sb.rpc('eh_dono');
  return data === true;
}

async function urlBase() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? 'https';
  return `${proto}://${host}`;
}

/* =====================================================================
   SHOPIFY — conecta, descobre a loja sozinho e registra os webhooks
   ===================================================================== */

export async function conectarShopify(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const dominio = normalizarDominio(String(fd.get('dominio') ?? ''));
  const clientId = String(fd.get('client_id') ?? '').trim();
  const clientSecret = String(fd.get('client_secret') ?? '').trim();
  const dias = Math.min(Math.max(parseInt(String(fd.get('dias') ?? '30'), 10) || 30, 0), 60);
  const frete = num(fd.get('frete'));
  const gwPct = num(fd.get('gateway_pct'));
  const gwFixo = num(fd.get('gateway_fixo'));

  if (!dominio.endsWith('myshopify.com')) {
    return { ok: false, msg: 'Use o domínio .myshopify.com, não o domínio da marca.' };
  }
  if (!clientId || !clientSecret) {
    return { ok: false, msg: 'Informe o Client ID e a Chave secreta do app.' };
  }

  const sb = supabaseAdmin();
  const passos: string[] = [];

  try {
    // 1. troca as credenciais por um token de 24h
    const cred = { dominio, clientId, clientSecret };
    const { token, expira } = await trocarPorToken(cred);
    passos.push('credenciais validadas');

    // 2. descobre nome, moeda e fuso
    const info = await descobrirLoja(dominio, token);
    passos.push(`loja "${info.nome}" (${info.moeda})`);

    // 3. cria ou atualiza a loja
    const { data: existente } = await sb.from('loja')
      .select('id').eq('shopify_dominio', info.dominio).maybeSingle();

    let lojaId = existente?.id as string | undefined;

    const credenciais = {
      shopify_client_id: clientId,
      shopify_client_secret: clientSecret,
      shopify_token: token,
      shopify_token_expira_em: new Date(expira).toISOString(),
    };

    if (lojaId) {
      await sb.from('loja').update({
        ...credenciais, moeda: info.moeda, fuso: info.fuso, arquivado_em: null,
      }).eq('id', lojaId);
      passos.push('loja já existia, credenciais atualizadas');
    } else {
      const { data: existentes } = await sb.from('loja').select('cor, nome');
      const usadas = new Set((existentes ?? []).map((c: any) => c.cor));
      const paleta = ['#6366f1', '#22c55e', '#eab308', '#38bdf8', '#f97316', '#ec4899', '#14b8a6', '#a855f7'];
      const cor = paleta.find((c) => !usadas.has(c)) ?? paleta[0];

      // Duas versões da mesma marca costumam ter o MESMO nome na Shopify.
      // O sistema distingue pelo domínio, mas na tela ficaria confuso: numero
      // para você conseguir ler qual é qual. Dá para renomear depois.
      const nomes = new Set((existentes ?? []).map((c: any) => c.nome));
      let nome = info.nome;
      if (nomes.has(nome)) {
        let i = 2;
        while (nomes.has(`${info.nome} ${i}`)) i++;
        nome = `${info.nome} ${i}`;
        passos.push(`já existia uma loja "${info.nome}", esta virou "${nome}"`);
      }

      const { data: nova, error } = await sb.from('loja').insert({
        nome, cor, moeda: info.moeda, fuso: info.fuso,
        shopify_dominio: info.dominio, ...credenciais,
      }).select('id').single();
      if (error) return { ok: false, msg: `Não consegui criar a loja: ${error.message}` };
      lojaId = nova.id;
      passos.push('loja criada');
    }

    // 4. custos vigentes, se ainda não houver
    const { data: cfg } = await sb.from('config_custo_loja')
      .select('id').eq('loja_id', lojaId).is('valido_ate', null).maybeSingle();
    if (!cfg) {
      await sb.from('config_custo_loja').insert({
        loja_id: lojaId,
        frete_por_pedido: frete, gateway_pct: gwPct, gateway_fixo: gwFixo,
        valido_de: new Date().toISOString().slice(0, 10),
      });
      passos.push('custos cadastrados');
    }

    // 4. webhooks em tempo real
    const chave = process.env.SHOPIFY_WEBHOOK_SECRET ?? '';
    if (!chave) return { ok: false, msg: 'Falta a variável SHOPIFY_WEBHOOK_SECRET na Vercel.' };

    const wh = await garantirWebhooks(dominio, token, await urlBase(), chave);
    passos.push(
      wh.criados.length
        ? `webhooks criados: ${wh.criados.join(', ')}`
        : 'webhooks já estavam ativos'
    );
    if (wh.removidos.length) {
      passos.push(`${wh.removidos.length} webhook(s) de deploy antigo removidos`);
    }

    // 5. histórico
    if (dias > 0) {
      const imp = await importarPedidos(lojaId!, dominio, token, dias, info.fuso);
      passos.push(
        `${imp.importados} pedido(s) importados dos últimos ${dias} dias` +
        (imp.pulados ? ` · ${imp.pulados} pulados (dias fechados)` : '')
      );
    }

    revalidatePath('/', 'layout');
    return { ok: true, msg: passos.join(' · ') };
  } catch (e: any) {
    return { ok: false, msg: traduzShopify(String(e?.message ?? e)) };
  }
}

/** Reimporta o histórico de uma loja já conectada. */
export async function reimportarShopify(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const lojaId = String(fd.get('loja_id'));
  const dias = Math.min(Math.max(parseInt(String(fd.get('dias') ?? '30'), 10) || 30, 1), 60);

  try {
    const { token, dominio, fuso } = await tokenDaLoja(lojaId);

    // reimportar é também a hora de arrumar os webhooks: se algum deploy antigo
    // ficou registrado, ele volta a duplicar assim que chegar o próximo pedido
    const chave = process.env.SHOPIFY_WEBHOOK_SECRET ?? '';
    let limpeza = '';
    if (chave) {
      try {
        const wh = await garantirWebhooks(dominio, token, await urlBase(), chave);
        if (wh.removidos.length) {
          limpeza = ` · ${wh.removidos.length} webhook(s) duplicado(s) removidos`;
        }
      } catch { /* não impede a reimportação */ }
    }

    const r = await importarPedidos(lojaId, dominio, token, dias, fuso);
    revalidatePath('/', 'layout');
    return {
      ok: true,
      msg: `${r.importados} pedido(s) reimportados dos últimos ${dias} dias` + limpeza +
           (r.pulados ? ` · ${r.pulados} pulados (dias fechados)` : ''),
    };
  } catch (e: any) {
    return { ok: false, msg: traduzShopify(String(e?.message ?? e)) };
  }
}

/* =====================================================================
   META — importa todas as contas de anúncio do token
   ===================================================================== */

export async function importarContasMeta(): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const token = process.env.META_ACCESS_TOKEN;
  if (!token) {
    return { ok: false, msg: 'Falta a variável META_ACCESS_TOKEN na Vercel.' };
  }

  try {
    const contas = await listarContasMeta(token);
    if (contas.length === 0) {
      return { ok: false, msg: 'O token não enxerga nenhuma conta de anúncio.' };
    }

    const sb = supabaseAdmin();
    const { data: jaTem } = await sb.from('conta_anuncio')
      .select('conta_externa_id').eq('plataforma', 'meta');
    const existentes = new Set((jaTem ?? []).map((c: any) => c.conta_externa_id));

    const novas = contas.filter((c) => !existentes.has(c.conta_externa_id));

    if (novas.length > 0) {
      const { error } = await sb.from('conta_anuncio').insert(
        novas.map((c) => ({
          nome: c.nome,
          plataforma: 'meta',
          conta_externa_id: c.conta_externa_id,
          moeda: c.moeda,
        }))
      );
      if (error) return { ok: false, msg: error.message };
    }

    revalidatePath('/', 'layout');
    return {
      ok: true,
      msg: `${contas.length} conta(s) encontradas · ${novas.length} nova(s) cadastrada(s)` +
           (contas.length - novas.length > 0
             ? ` · ${contas.length - novas.length} já existiam`
             : ''),
    };
  } catch (e: any) {
    return { ok: false, msg: traduzMeta(String(e?.message ?? e)) };
  }
}

/* ---------------- utilidades ---------------- */

function num(v: FormDataEntryValue | null) {
  if (v === null) return 0;
  const s = String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : 0;
}

function traduzShopify(m: string) {
  if (m.includes('401') || m.toLowerCase().includes('unauthorized'))
    return 'Token recusado pelo Shopify. Confira se copiou o Admin API access token completo.';
  if (m.includes('404'))
    return 'Domínio não encontrado. Use o formato sualoja.myshopify.com.';
  if (m.toLowerCase().includes('scope') || m.includes('403'))
    return 'Faltam permissões no app. Habilite read_orders, read_products e write_script_tags nos escopos da Admin API.';
  if (m.includes('ENOTFOUND') || m.includes('fetch failed'))
    return 'Não consegui alcançar esse domínio. Confira se está escrito certo.';
  return m;
}

function traduzMeta(m: string) {
  if (m.toLowerCase().includes('expired') || m.includes('190'))
    return 'Token da Meta expirado. Gere um novo token de longa duração.';
  if (m.toLowerCase().includes('permission'))
    return 'O token não tem permissão ads_read.';
  return m;
}

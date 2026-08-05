'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer, supabaseAdmin } from './supabase/server';
import * as meta from './meta-api';
import type { Resultado } from './actions';

type Nivel = 'campanha' | 'conjunto' | 'anuncio';

async function souDono() {
  const sb = await supabaseServer();
  const { data } = await sb.rpc('eh_dono');
  return data === true;
}

/** busca o objeto no banco, seja qual for o nível */
async function achar(nivel: Nivel, id: string) {
  const sb = supabaseAdmin();

  if (nivel === 'campanha') {
    const { data } = await sb.from('campanha')
      .select('id, externa_id, nome, status, orcamento_diario, conta_id')
      .eq('id', id).single();
    return data ? { ...data, conta_id: data.conta_id } : null;
  }
  if (nivel === 'conjunto') {
    const { data } = await sb.from('conjunto')
      .select('id, externa_id, nome, status, orcamento_diario, campanha:campanha_id(conta_id)')
      .eq('id', id).single();
    return data
      ? { ...data, conta_id: (data.campanha as any)?.conta_id ?? null }
      : null;
  }
  const { data } = await sb.from('anuncio')
    .select('id, externa_id, nome, status, conjunto:conjunto_id(campanha:campanha_id(conta_id))')
    .eq('id', id).single();
  return data
    ? {
        ...data,
        orcamento_diario: null,
        conta_id: (data.conjunto as any)?.campanha?.conta_id ?? null,
      }
    : null;
}

async function registrar(entrada: {
  acao: string; nivel: Nivel; alvo: any;
  antes: any; depois: any; ok: boolean; erro?: string;
}) {
  const sb = supabaseAdmin();
  await sb.from('log_acao').insert({
    acao: entrada.acao,
    nivel: entrada.nivel,
    alvo_id: entrada.alvo?.id ?? null,
    alvo_externo: entrada.alvo?.externa_id ?? null,
    alvo_nome: entrada.alvo?.nome ?? null,
    conta_id: entrada.alvo?.conta_id ?? null,
    valor_antes: entrada.antes,
    valor_depois: entrada.depois,
    ok: entrada.ok,
    erro: entrada.erro ?? null,
  });
}

/* =====================================================================
   PAUSAR / REATIVAR
   ===================================================================== */

export async function alternarStatus(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const nivel = String(fd.get('nivel')) as Nivel;
  const id = String(fd.get('id'));
  const novo = String(fd.get('status')) === 'ACTIVE' ? 'ACTIVE' : 'PAUSED';

  const alvo = await achar(nivel, id);
  if (!alvo) return { ok: false, msg: 'Não encontrei esse item.' };

  try {
    await meta.mudarStatus(alvo.externa_id, novo);

    const sb = supabaseAdmin();
    await sb.from(nivel).update({ status: novo }).eq('id', id);

    await registrar({
      acao: novo === 'ACTIVE' ? 'reativar' : 'pausar',
      nivel, alvo,
      antes: { status: alvo.status }, depois: { status: novo }, ok: true,
    });

    revalidatePath('/', 'layout');
    return {
      ok: true,
      msg: `${alvo.nome} → ${novo === 'ACTIVE' ? 'ativa' : 'pausada'}`,
    };
  } catch (e) {
    const erro = meta.traduzErro(e);
    await registrar({
      acao: novo === 'ACTIVE' ? 'reativar' : 'pausar',
      nivel, alvo,
      antes: { status: alvo.status }, depois: { status: novo }, ok: false, erro,
    });
    return { ok: false, msg: erro };
  }
}

/* =====================================================================
   ORÇAMENTO
   ===================================================================== */

export async function mudarOrcamento(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const nivel = String(fd.get('nivel')) as Nivel;
  const id = String(fd.get('id'));
  const valor = numero(fd.get('valor'));

  if (!(valor > 0)) return { ok: false, msg: 'Informe um valor maior que zero.' };

  const alvo = await achar(nivel, id);
  if (!alvo) return { ok: false, msg: 'Não encontrei esse item.' };

  const antes = Number(alvo.orcamento_diario ?? 0);

  try {
    await meta.mudarOrcamentoDiario(alvo.externa_id, valor);

    const sb = supabaseAdmin();
    await sb.from(nivel).update({ orcamento_diario: valor }).eq('id', id);

    await registrar({
      acao: 'orcamento', nivel, alvo,
      antes: { orcamento_diario: antes },
      depois: { orcamento_diario: valor },
      ok: true,
    });

    revalidatePath('/', 'layout');
    const mult = antes > 0 ? valor / antes : 0;
    return {
      ok: true,
      msg: `Orçamento de ${alvo.nome} alterado` +
           (mult >= 2 ? ` — atenção: é ${mult.toFixed(1)}x o valor anterior` : ''),
    };
  } catch (e) {
    const erro = meta.traduzErro(e);
    await registrar({
      acao: 'orcamento', nivel, alvo,
      antes: { orcamento_diario: antes },
      depois: { orcamento_diario: valor }, ok: false, erro,
    });
    return { ok: false, msg: erro };
  }
}

/* =====================================================================
   DUPLICAR
   ===================================================================== */

export async function duplicar(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  if (!(await souDono())) return { ok: false, msg: 'Sem permissão.' };

  const nivel = String(fd.get('nivel')) as Nivel;
  const id = String(fd.get('id'));
  const contaDestinoId = String(fd.get('conta_destino') ?? '');
  const sufixo = String(fd.get('sufixo') ?? ' (cópia)');
  const ativar = String(fd.get('ativar')) === 'sim';

  const alvo = await achar(nivel, id);
  if (!alvo) return { ok: false, msg: 'Não encontrei esse item.' };

  const mesmaConta = !contaDestinoId || contaDestinoId === alvo.conta_id;

  try {
    if (mesmaConta) {
      const r = await meta.copiarNaMesmaConta(alvo.externa_id, {
        profundo: true, sufixo, ativar,
      });
      await registrar({
        acao: 'duplicar', nivel, alvo,
        antes: null,
        depois: { novo_id: r?.copied_ad_id ?? r?.id ?? null, ativar },
        ok: true,
      });
      revalidatePath('/', 'layout');
      return {
        ok: true,
        msg: `${alvo.nome} duplicada na mesma conta` +
             (ativar ? '' : ' — a cópia nasceu pausada'),
      };
    }

    // entre contas: só campanha, e recriando
    if (nivel !== 'campanha') {
      return {
        ok: false,
        msg: 'Entre contas só dá para duplicar a campanha inteira, não um nível isolado.',
      };
    }
    return await duplicarEntreContas(alvo, contaDestinoId, sufixo, ativar);
  } catch (e) {
    const erro = meta.traduzErro(e);
    await registrar({
      acao: mesmaConta ? 'duplicar' : 'duplicar_entre_contas',
      nivel, alvo, antes: null, depois: null, ok: false, erro,
    });
    return { ok: false, msg: erro };
  }
}

/**
 * A Meta não copia entre contas. Recriamos campanha › conjunto › anúncio.
 * Os anúncios reusam o MESMO post (object_story_id), então a prova social
 * do original é preservada — só funciona porque a página é compartilhada.
 */
async function duplicarEntreContas(
  alvo: any, contaDestinoId: string, sufixo: string, ativar: boolean
): Promise<Resultado> {
  const sb = supabaseAdmin();

  const { data: destino } = await sb.from('conta_anuncio')
    .select('id, nome, conta_externa_id').eq('id', contaDestinoId).single();
  if (!destino?.conta_externa_id) {
    return { ok: false, msg: 'A conta de destino não tem ID externo cadastrado.' };
  }

  const status = ativar ? 'ACTIVE' : 'PAUSED';
  const criados: string[] = [];
  const avisos: string[] = [];

  // 1. campanha
  const orig = await meta.lerDetalhe(alvo.externa_id, [
    'name', 'objective', 'special_ad_categories', 'daily_budget',
    'lifetime_budget', 'bid_strategy',
  ]);

  const nova = await meta.criarCampanha(destino.conta_externa_id, {
    name: (orig.name ?? alvo.nome) + sufixo,
    objective: orig.objective,
    status: 'PAUSED', // sempre pausada enquanto monta
    special_ad_categories: orig.special_ad_categories ?? [],
    ...(orig.daily_budget ? { daily_budget: orig.daily_budget } : {}),
    ...(orig.bid_strategy ? { bid_strategy: orig.bid_strategy } : {}),
  });
  criados.push('campanha');

  // 2. conjuntos
  const { data: conjuntos } = await sb.from('conjunto')
    .select('id, externa_id, nome').eq('campanha_id', alvo.id).is('arquivado_em', null);

  for (const cj of conjuntos ?? []) {
    const dcj = await meta.lerDetalhe(cj.externa_id, [
      'name', 'optimization_goal', 'billing_event', 'bid_amount',
      'daily_budget', 'lifetime_budget', 'targeting', 'promoted_object',
      'attribution_spec', 'destination_type',
    ]);

    const novoCj = await meta.criarConjunto(destino.conta_externa_id, {
      name: dcj.name,
      campaign_id: nova.id,
      status: 'PAUSED',
      optimization_goal: dcj.optimization_goal,
      billing_event: dcj.billing_event,
      targeting: dcj.targeting ?? {},
      ...(dcj.daily_budget ? { daily_budget: dcj.daily_budget } : {}),
      ...(dcj.bid_amount ? { bid_amount: dcj.bid_amount } : {}),
      ...(dcj.promoted_object ? { promoted_object: dcj.promoted_object } : {}),
      ...(dcj.attribution_spec ? { attribution_spec: dcj.attribution_spec } : {}),
    });
    criados.push('conjunto');

    // 3. anúncios reusando o post original
    const { data: anuncios } = await sb.from('anuncio')
      .select('externa_id, nome, post_id').eq('conjunto_id', cj.id).is('arquivado_em', null);

    for (const an of anuncios ?? []) {
      if (!an.post_id) {
        avisos.push(`"${an.nome}" não tem post reutilizável e foi pulado`);
        continue;
      }
      const criativo = await meta.criarCriativo(destino.conta_externa_id, {
        name: `${an.nome} — reuso`,
        object_story_id: an.post_id,
      });
      await meta.criarAnuncio(destino.conta_externa_id, {
        name: an.nome,
        adset_id: novoCj.id,
        creative: { creative_id: criativo.id },
        status: 'PAUSED',
      });
      criados.push('anúncio');
    }
  }

  // 4. só agora, se pedido, ativa a campanha
  if (ativar) await meta.mudarStatus(nova.id, 'ACTIVE');

  await registrar({
    acao: 'duplicar_entre_contas', nivel: 'campanha', alvo,
    antes: { conta_origem: alvo.conta_id },
    depois: { conta_destino: destino.id, campanha_nova: nova.id, ativar },
    ok: true,
  });

  revalidatePath('/', 'layout');

  const conta = criados.reduce<Record<string, number>>((a, k) => {
    a[k] = (a[k] ?? 0) + 1; return a;
  }, {});

  return {
    ok: true,
    msg:
      `Recriada em ${destino.nome}: ` +
      Object.entries(conta).map(([k, n]) => `${n} ${k}${n > 1 ? 's' : ''}`).join(', ') +
      (ativar ? '' : ' — nasceu pausada') +
      (avisos.length ? ` · ${avisos.join(' · ')}` : ''),
  };
}

function numero(v: FormDataEntryValue | null) {
  if (v === null) return 0;
  const s = String(v).replace(/[^\d,.-]/g, '')
    .replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : 0;
}

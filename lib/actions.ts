'use server';

import { revalidatePath } from 'next/cache';
import { supabaseServer } from './supabase/server';

const n = (v: FormDataEntryValue | null) => {
  if (v === null) return 0;
  const s = String(v).replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}\b)/g, '').replace(',', '.');
  const x = parseFloat(s);
  return Number.isFinite(x) ? x : 0;
};
const s = (v: FormDataEntryValue | null) => (v === null ? null : String(v).trim() || null);

export type Resultado = { ok: boolean; msg: string };

/* ---------------- lançamento diário ---------------- */

export async function lancarDia(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const dia = String(fd.get('dia'));
  const loja_id = String(fd.get('loja_id'));

  const { error: e1 } = await sb.from('fato_venda_dia').upsert({
    dia, loja_id,
    faturamento_bruto: n(fd.get('faturamento')),
    frete_cobrado: n(fd.get('frete_cobrado')),
    pedidos: Math.round(n(fd.get('pedidos'))),
    unidades: Math.round(n(fd.get('unidades'))),
    origem: 'manual',
    atualizado_em: new Date().toISOString(),
  }, { onConflict: 'dia,loja_id' });
  if (e1) return { ok: false, msg: traduzir(e1.message) };

  const conta_id = s(fd.get('conta_id'));
  const gasto = n(fd.get('gasto'));
  if (conta_id && gasto > 0) {
    const { error: e2 } = await sb.from('fato_gasto_dia').upsert({
      dia, loja_id, conta_id, gasto, origem: 'manual',
      atualizado_em: new Date().toISOString(),
    }, { onConflict: 'dia,loja_id,conta_id' });
    if (e2) return { ok: false, msg: traduzir(e2.message) };
  }

  revalidatePath('/', 'layout');
  return { ok: true, msg: `Dia ${dia} lançado.` };
}

/* ---------------- gasto avulso numa conta ---------------- */

export async function lancarGasto(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.from('fato_gasto_dia').upsert({
    dia: String(fd.get('dia')),
    loja_id: String(fd.get('loja_id')),
    conta_id: String(fd.get('conta_id')),
    gasto: n(fd.get('gasto')),
    origem: 'manual',
    atualizado_em: new Date().toISOString(),
  }, { onConflict: 'dia,loja_id,conta_id' });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Gasto lançado.' };
}

/* ---------------- vincular loja a conta ---------------- */

export async function vincular(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('trocar_conta', {
    p_loja: String(fd.get('loja_id')),
    p_conta_nova: String(fd.get('conta_id')),
    p_padrao: s(fd.get('padrao')),
    p_a_partir_de: String(fd.get('a_partir_de')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: 'Vínculo criado. Vínculos desta loja com outras contas continuam ativos.',
  };
}

/** Encerra um vínculo numa data. O gasto dos dias anteriores fica intacto. */
export async function encerrarVinculo(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('encerrar_vinculo', {
    p_id: String(fd.get('vinculo_id')),
    p_ate: String(fd.get('ate') || new Date().toISOString().slice(0, 10)),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Vínculo encerrado. Os dias já atribuídos continuam como estão.' };
}

/* ---------------- custo de produto ---------------- */

export async function atualizarCusto(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('atualizar_custo', {
    p_produto: String(fd.get('produto_id')),
    p_custo: n(fd.get('custo')),
    p_a_partir_de: String(fd.get('a_partir_de')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Nova vigência aberta. Os dias anteriores continuam com o custo antigo.' };
}

/**
 * Abre uma vigência nova com um conjunto de faixas de quantidade.
 * O formulário manda até 3 faixas; as vazias são ignoradas.
 */
export async function definirFaixas(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const faixas: any[] = [];

  for (let i = 1; i <= 3; i++) {
    const custo = fd.get(`custo${i}`);
    if (custo === null || String(custo).trim() === '') continue;

    const min = parseInt(String(fd.get(`min${i}`) ?? '1'), 10) || 1;
    const maxBruto = String(fd.get(`max${i}`) ?? '').trim();
    faixas.push({
      min,
      max: maxBruto === '' ? null : parseInt(maxBruto, 10),
      custo: n(custo),
      por_unidade: String(fd.get(`modo${i}`)) === 'unidade',
    });
  }

  if (faixas.length === 0) {
    return { ok: false, msg: 'Preencha ao menos uma faixa com custo.' };
  }

  // a última faixa precisa ser aberta, senão pedido grande fica sem custo
  const semTeto = faixas.some((f) => f.max === null);
  if (!semTeto) {
    return {
      ok: false,
      msg: 'A última faixa precisa ficar com "até" em branco, para cobrir qualquer quantidade acima.',
    };
  }

  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('definir_faixas', {
    p_produto: String(fd.get('produto_id')),
    p_a_partir_de: String(fd.get('a_partir_de')),
    p_faixas: faixas,
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: `${faixas.length} faixa(s) gravada(s). ${data ?? 0} dia(s) aberto(s) recalculado(s). ` +
         'Dias fechados não foram tocados.',
  };
}

/* ---------------- marca e retenção ---------------- */

/** Agrupa lojas da mesma operação (Cool Flow 1, 2, 3) numa linha só. */
export async function definirMarca(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const marca = s(fd.get('marca'));
  const { error } = await sb.from('loja')
    .update({ marca }).eq('id', String(fd.get('loja_id')));
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: marca
      ? `Loja agrupada em "${marca}". Na Visão Geral ela soma com as outras da mesma marca.`
      : 'Agrupamento removido. A loja volta a aparecer sozinha.',
  };
}

/**
 * Fixa uma campanha numa loja, de forma permanente.
 * Vale para TODO o histórico dela e ganha do padrão de nomenclatura.
 */
export async function fixarLojaCampanha(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const loja = s(fd.get('loja_id'));

  const { error } = await sb.rpc('fixar_loja_campanha', {
    p_campanha: String(fd.get('campanha_id')),
    p_loja: loja,
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');

  return {
    ok: true,
    msg: loja
      ? 'Campanha fixada. Todo o gasto dela, passado e futuro, vai para essa loja.'
      : 'Campanha solta. Volta a seguir o padrão de nomenclatura, se houver.',
  };
}

/**
 * Lê o {apelido} do título de todas as campanhas e fixa as que dá para
 * reconhecer. Roda sozinha a cada sincronização; o botão é para quando você
 * acabou de renomear no Facebook e não quer esperar.
 */
export async function aplicarNomenclatura(): Promise<Resultado> {
  const sb = await supabaseServer();
  const { data, error } = await sb.rpc('aplicar_nomenclatura', { p_conta: null });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');

  const n = (data ?? []).length;
  if (n === 0) {
    return {
      ok: true,
      msg: 'Nada a mudar. Ou já está tudo fixado, ou nenhum título novo tem '
         + 'um {apelido} que case com uma loja.',
    };
  }
  const lista = (data as any[]).slice(0, 5)
    .map((r) => `${r.campanha} → ${r.loja}`).join(' · ');
  return {
    ok: true,
    msg: `${n} campanha${n > 1 ? 's' : ''} fixada${n > 1 ? 's' : ''} pelo nome. ${lista}`
       + (n > 5 ? ` … e mais ${n - 5}.` : ''),
  };
}

/** Apelidos aceitos entre chaves no título da campanha, além do nome da loja. */
export async function salvarApelidos(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const lista = String(fd.get('apelidos') ?? '')
    .split(',').map((x) => x.trim()).filter(Boolean);

  const { error } = await sb.from('loja')
    .update({ apelidos: lista }).eq('id', String(fd.get('loja_id')));
  if (error) return { ok: false, msg: traduzir(error.message) };

  await sb.rpc('aplicar_nomenclatura', { p_conta: null });
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: lista.length
      ? `Agora ${lista.map((a) => `{${a}}`).join(', ')} também apontam para esta loja.`
      : 'Apelidos removidos. Só o nome da loja é reconhecido.',
  };
}

/** Renomeia a loja. A identidade é o domínio, o nome é só rótulo de tela. */
export async function renomearLoja(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('renomear_loja', {
    p_loja: String(fd.get('loja_id')),
    p_nome: String(fd.get('nome')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Loja renomeada. Nenhum dado histórico foi afetado.' };
}

/** Lança a posição de caixa de uma loja, na mão. */
export async function lancarCaixa(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const dia = String(fd.get('dia') || new Date().toISOString().slice(0, 10));

  const { error } = await sb.from('caixa_manual').upsert({
    loja_id: String(fd.get('loja_id')),
    dia,
    disponivel: n(fd.get('disponivel')),
    a_receber: n(fd.get('a_receber')),
    retido: n(fd.get('retido')),
    sacado: n(fd.get('sacado')),
    observacao: s(fd.get('observacao')),
  }, { onConflict: 'loja_id,dia' });

  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: 'Posição lançada. A mais recente de cada loja é a que aparece no topo.',
  };
}

/** Marca a loja como travada: a payments reteve saldo. */
export async function travarLoja(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.from('retencao_loja').insert({
    loja_id: String(fd.get('loja_id')),
    travada_em: String(fd.get('travada_em')),
    destrava_em: s(fd.get('destrava_em')),
    saldo_retido: n(fd.get('saldo_retido')),
    observacao: s(fd.get('observacao')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: 'Loja travada. Os chargebacks daqui pra frente comem o saldo retido e ficam fora da Visão Geral.',
  };
}

/** O dinheiro caiu: encerra a retenção. */
export async function liberarRetencao(
  _prev: Resultado | null, fd: FormData
): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.from('retencao_loja').update({
    liberada_em: String(fd.get('liberada_em')),
    valor_liberado: n(fd.get('valor_liberado')),
  }).eq('id', String(fd.get('retencao_id')));
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: 'Retenção encerrada. O período travado continua fora do consolidado, como combinado.',
  };
}

export async function criarProduto(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { data, error } = await sb.from('produto').insert({
    nome: String(fd.get('nome')),
    sku: s(fd.get('sku')),
    loja_id: s(fd.get('loja_id')),
  }).select('id').single();
  if (error) return { ok: false, msg: traduzir(error.message) };

  const custo = n(fd.get('custo'));
  if (custo > 0) {
    await sb.from('custo_produto').insert({
      produto_id: data.id, custo_unitario: custo,
      valido_de: String(fd.get('a_partir_de') || new Date().toISOString().slice(0, 10)),
    });
  }
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Produto cadastrado.' };
}

/* ---------------- chargeback / reembolso ---------------- */

export async function lancarOcorrencia(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.from('ocorrencia_financeira').insert({
    dia: String(fd.get('dia')),
    loja_id: String(fd.get('loja_id')),
    tipo: String(fd.get('tipo')),
    valor: Math.abs(n(fd.get('valor'))),
    pedido_ref: s(fd.get('pedido_ref')),
    dia_pedido_original: s(fd.get('dia_pedido_original')),
    descricao: s(fd.get('descricao')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Lançado no dia de hoje. O dia da venda original não foi alterado.' };
}

/* ---------------- cadastros ---------------- */

export async function criarLoja(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { data, error } = await sb.from('loja').insert({
    nome: String(fd.get('nome')),
    cor: String(fd.get('cor') || '#6366f1'),
    shopify_dominio: s(fd.get('shopify_dominio')),
  }).select('id').single();
  if (error) return { ok: false, msg: traduzir(error.message) };

  await sb.from('config_custo_loja').insert({
    loja_id: data.id,
    frete_por_pedido: n(fd.get('frete')),
    gateway_pct: n(fd.get('gateway_pct')),
    gateway_fixo: n(fd.get('gateway_fixo')),
    imposto_pct: n(fd.get('imposto_pct')),
    valido_de: String(fd.get('a_partir_de') || new Date().toISOString().slice(0, 10)),
  });
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Loja criada com a configuração de custos vigente.' };
}

export async function atualizarConfigLoja(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();

  // Toda a lógica de encerrar/substituir vive no banco, porque precisa tratar
  // data retroativa: se a vigência aberta começa DEPOIS da data escolhida, ela
  // é substituída em vez de fechada de trás para frente.
  const { error } = await sb.rpc('definir_config_loja', {
    p_loja: String(fd.get('loja_id')),
    p_frete: n(fd.get('frete')),
    p_gateway_pct: n(fd.get('gateway_pct')),
    p_gateway_fixo: n(fd.get('gateway_fixo')),
    p_imposto_pct: n(fd.get('imposto_pct')),
    p_a_partir_de: String(fd.get('a_partir_de')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return {
    ok: true,
    msg: 'Vigência gravada. Os dias fora dela mantêm as taxas que já tinham.',
  };
}

export async function criarConta(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.from('conta_anuncio').insert({
    nome: String(fd.get('nome')),
    plataforma: String(fd.get('plataforma') || 'meta'),
    conta_externa_id: s(fd.get('conta_externa_id')),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Conta de anúncio cadastrada.' };
}

export async function arquivarConta(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const { error } = await sb.rpc('arquivar_conta', {
    p_conta: String(fd.get('conta_id')),
    p_motivo: String(fd.get('motivo') || 'arquivada manualmente'),
  });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Conta arquivada. Todo o gasto histórico dela continua no sistema.' };
}

/* ---------------- resolver gasto não atribuído ---------------- */

export async function resolverNaoAtribuido(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const id = String(fd.get('id'));
  const loja_id = String(fd.get('loja_id'));

  const { data: g, error: e0 } = await sb.from('gasto_nao_atribuido')
    .select('*').eq('id', id).single();
  if (e0 || !g) return { ok: false, msg: 'Registro não encontrado.' };

  const { data: atual } = await sb.from('fato_gasto_dia')
    .select('gasto').eq('dia', g.dia).eq('loja_id', loja_id)
    .eq('conta_id', g.conta_id).maybeSingle();

  const { error: e1 } = await sb.from('fato_gasto_dia').upsert({
    dia: g.dia, loja_id, conta_id: g.conta_id,
    gasto: Number(atual?.gasto ?? 0) + Number(g.gasto),
    origem: 'meta_api', atualizado_em: new Date().toISOString(),
  }, { onConflict: 'dia,loja_id,conta_id' });
  if (e1) return { ok: false, msg: traduzir(e1.message) };

  await sb.from('gasto_nao_atribuido')
    .update({ resolvido_loja_id: loja_id, resolvido_em: new Date().toISOString() })
    .eq('id', id);

  revalidatePath('/', 'layout');
  return { ok: true, msg: 'Gasto atribuído à loja.' };
}

/* ---------------- fechamento manual ---------------- */

export async function fecharDia(_prev: Resultado | null, fd: FormData): Promise<Resultado> {
  const sb = await supabaseServer();
  const dia = String(fd.get('dia'));
  const { data: linhas } = await sb.from('v_resultado_dia').select('*').eq('dia', dia);
  const { error } = await sb.from('fechamento_dia')
    .upsert({ dia, snapshot: linhas ?? [] }, { onConflict: 'dia' });
  if (error) return { ok: false, msg: traduzir(error.message) };
  revalidatePath('/', 'layout');
  return { ok: true, msg: `Dia ${dia} fechado. A partir de agora só entra ajuste auditado.` };
}

/* ---------------- mensagens do banco em português ---------------- */

function traduzir(msg: string) {
  if (msg.includes('já está fechado'))
    return msg; // já vem em português do trigger
  if (msg.includes('vinculo_sem_sobreposicao'))
    return 'Já existe um vínculo com esse padrão nessa conta no mesmo período. Encerre o anterior antes.';
  if (msg.includes('custo_sem_sobreposicao'))
    return 'Já existe um custo vigente para esse produto nesse período.';
  if (msg.includes('config_sem_sobreposicao'))
    return 'Já existe uma configuração de custos vigente para essa loja nesse período.';
  if (msg.includes('violates foreign key') && msg.includes('conta_anuncio'))
    return 'Essa conta tem histórico de gasto e não pode ser excluída. Use "arquivar".';
  if (msg.includes('loja_nome_unico'))
    return 'Já existe uma loja com esse nome.';
  if (msg.includes('row-level security'))
    return 'Sem permissão. Confira se você entrou com o email do dono.';
  return msg;
}

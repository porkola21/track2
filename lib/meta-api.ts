/**
 * Cliente da Meta Marketing API.
 * Tudo que fala com a Meta passa por aqui — leitura e escrita.
 */

const V = () => process.env.META_API_VERSION ?? 'v21.0';
const TOKEN = () => process.env.META_ACCESS_TOKEN ?? '';

export class ErroMeta extends Error {
  constructor(msg: string, public codigo?: number, public subcodigo?: number) {
    super(msg);
  }
}

async function chamar(caminho: string, init?: RequestInit) {
  const url = caminho.startsWith('http')
    ? caminho
    : `https://graph.facebook.com/${V()}/${caminho}`;

  const r = await fetch(url, { cache: 'no-store', ...init });
  const j = await r.json().catch(() => null);

  if (j?.error) {
    throw new ErroMeta(
      j.error.error_user_msg || j.error.message || 'erro na Meta',
      j.error.code,
      j.error.error_subcode
    );
  }
  if (!r.ok) throw new ErroMeta(`HTTP ${r.status}`);
  return j;
}

export async function get(caminho: string, params: Record<string, string> = {}) {
  const q = new URLSearchParams({ ...params, access_token: TOKEN() });
  return chamar(`${caminho}?${q}`);
}

export async function post(caminho: string, corpo: Record<string, any>) {
  const body = new URLSearchParams();
  for (const [k, v] of Object.entries(corpo)) {
    body.set(k, typeof v === 'object' ? JSON.stringify(v) : String(v));
  }
  body.set('access_token', TOKEN());
  return chamar(caminho, { method: 'POST', body });
}

/** percorre todas as páginas de um endpoint com paginação por cursor */
export async function getTudo(
  caminho: string, params: Record<string, string> = {}, maxPaginas = 20
) {
  const itens: any[] = [];
  let resposta = await get(caminho, { limit: '200', ...params });
  let paginas = 0;

  while (resposta && paginas < maxPaginas) {
    itens.push(...(resposta.data ?? []));
    const proxima = resposta.paging?.next;
    if (!proxima) break;
    resposta = await chamar(proxima);
    paginas++;
  }
  return itens;
}

/* =====================================================================
   LEITURA — estrutura
   ===================================================================== */

export async function lerCampanhas(contaExterna: string) {
  return getTudo(`${contaExterna}/campaigns`, {
    fields: [
      'id', 'name', 'objective', 'status', 'effective_status',
      'daily_budget', 'lifetime_budget', 'bid_strategy', 'created_time',
    ].join(','),
    // ARCHIVED não vem por padrão e não precisamos
    effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES']),
  });
}

export async function lerConjuntos(contaExterna: string) {
  return getTudo(`${contaExterna}/adsets`, {
    fields: [
      'id', 'name', 'campaign_id', 'status', 'effective_status',
      'daily_budget', 'lifetime_budget', 'optimization_goal',
    ].join(','),
    effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES']),
  });
}

export async function lerAnuncios(contaExterna: string) {
  return getTudo(`${contaExterna}/ads`, {
    fields: [
      'id', 'name', 'adset_id', 'status', 'effective_status',
      'creative{id,object_story_id,effective_object_story_id}',
    ].join(','),
    effective_status: JSON.stringify(['ACTIVE', 'PAUSED', 'IN_PROCESS', 'WITH_ISSUES']),
  });
}

/* =====================================================================
   LEITURA — métricas
   ===================================================================== */

export type Nivel = 'campaign' | 'adset' | 'ad';

/**
 * Insights de um PERÍODO, quebrados por dia pela própria Meta.
 * Uma chamada cobre vários dias — muito mais barato que uma por dia.
 */
export async function lerInsightsPeriodo(
  contaExterna: string, nivel: Nivel, de: string, ate: string
) {
  const linhas = await getTudo(`${contaExterna}/insights`, {
    level: nivel,
    fields: 'campaign_id,adset_id,ad_id,spend,impressions,clicks,reach,actions,action_values',
    time_range: JSON.stringify({ since: de, until: ate }),
    time_increment: '1',   // a Meta devolve date_start por dia
  });

  return linhas.map((r: any) => ({
    dia: (r.date_start as string) ?? null,
    campanha_externa: r.campaign_id as string | undefined,
    conjunto_externo: r.adset_id as string | undefined,
    anuncio_externo: r.ad_id as string | undefined,
    gasto: parseFloat(r.spend ?? '0'),
    impressoes: parseInt(r.impressions ?? '0', 10),
    cliques: parseInt(r.clicks ?? '0', 10),
    alcance: r.reach ? parseInt(r.reach, 10) : null,
    compras: somaAcao(r.actions, 'purchase'),
    valor_compras: somaAcao(r.action_values, 'purchase'),
  }));
}

/** compatibilidade: insights de um único dia */
export async function lerInsights(contaExterna: string, nivel: Nivel, dia: string) {
  return lerInsightsPeriodo(contaExterna, nivel, dia, dia);
}

/** a Meta devolve várias variações de "purchase"; somamos as relevantes */
function somaAcao(lista: any[] | undefined, tipo: string) {
  if (!Array.isArray(lista)) return 0;
  const alvos = [tipo, `offsite_conversion.fb_pixel_${tipo}`, `omni_${tipo}`];
  // prefere a métrica de pixel; se não houver, cai para a genérica
  for (const alvo of [alvos[1], alvos[2], alvos[0]]) {
    const achado = lista.find((a) => a.action_type === alvo);
    if (achado) return parseFloat(achado.value ?? '0');
  }
  return 0;
}

/* =====================================================================
   ESCRITA
   ===================================================================== */

export async function mudarStatus(
  externaId: string, status: 'ACTIVE' | 'PAUSED'
) {
  return post(externaId, { status });
}

/** orçamento é em centavos na Meta */
export async function mudarOrcamentoDiario(externaId: string, valor: number) {
  return post(externaId, { daily_budget: Math.round(valor * 100) });
}

/** cópia nativa, só funciona dentro da mesma conta */
export async function copiarNaMesmaConta(
  externaId: string,
  opcoes: { profundo?: boolean; sufixo?: string; ativar?: boolean } = {}
) {
  const corpo: Record<string, any> = {
    deep_copy: opcoes.profundo ?? true,
    status_option: opcoes.ativar ? 'INHERITED_FROM_SOURCE' : 'PAUSED',
  };
  if (opcoes.sufixo) {
    corpo.rename_options = { rename_suffix: opcoes.sufixo };
  }
  return post(`${externaId}/copies`, corpo);
}

/* ---- criação, usada na duplicação entre contas ---- */

export async function criarCampanha(contaExterna: string, dados: Record<string, any>) {
  return post(`${contaExterna}/campaigns`, dados);
}
export async function criarConjunto(contaExterna: string, dados: Record<string, any>) {
  return post(`${contaExterna}/adsets`, dados);
}
export async function criarAnuncio(contaExterna: string, dados: Record<string, any>) {
  return post(`${contaExterna}/ads`, dados);
}
export async function criarCriativo(contaExterna: string, dados: Record<string, any>) {
  return post(`${contaExterna}/adcreatives`, dados);
}

/** lê a configuração completa de um objeto, para conseguir recriá-lo */
export async function lerDetalhe(externaId: string, campos: string[]) {
  return get(externaId, { fields: campos.join(',') });
}

/** mensagens da Meta traduzidas para algo acionável */
export function traduzErro(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  const codigo = e instanceof ErroMeta ? e.codigo : undefined;

  if (codigo === 190) return 'Token expirado ou inválido. Gere um novo de longa duração.';
  if (codigo === 200 || /permission/i.test(m))
    return 'O token não tem ads_management. Regere o token com essa permissão.';
  if (codigo === 17 || codigo === 4 || /rate limit|too many/i.test(m))
    return 'Limite de chamadas da Meta atingido. Espere alguns minutos e tente de novo.';
  if (codigo === 100 && /budget/i.test(m))
    return 'A Meta recusou esse orçamento. Confira o mínimo permitido para a conta.';
  if (/deep_copy|copies/i.test(m))
    return 'A Meta recusou a cópia dessa campanha. Alguns tipos não podem ser duplicados.';
  return m;
}

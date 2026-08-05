/* =====================================================================
   Moeda
   ---------------------------------------------------------------------
   O banco entrega TUDO em USD (a view converte cada parcela pela taxa
   congelada do dia). Aqui só convertemos de USD para a moeda que você
   escolheu ver na tela, usando a cotação mais recente.
   ===================================================================== */

export const MOEDAS = ['USD', 'BRL', 'EUR', 'GBP', 'MXN', 'ARS', 'CLP', 'COP', 'CAD', 'AUD'];

export const SIMBOLO: Record<string, string> = {
  USD: 'US$', BRL: 'R$', EUR: '€', GBP: '£', MXN: 'MX$',
  ARS: 'AR$', CLP: 'CL$', COP: 'CO$', CAD: 'CA$', AUD: 'AU$',
};

const LOCALE: Record<string, string> = {
  USD: 'en-US', BRL: 'pt-BR', EUR: 'de-DE', GBP: 'en-GB', MXN: 'es-MX',
  ARS: 'es-AR', CLP: 'es-CL', COP: 'es-CO', CAD: 'en-CA', AUD: 'en-AU',
};

/* moeda e taxa de exibição, definidas uma vez por render */
let MOEDA_TELA = 'USD';
let TAXA_TELA = 1;          // quantas unidades da moeda valem 1 USD

/** cotações de hoje: quantas unidades de cada moeda valem 1 USD */
let TAXAS: Record<string, number> = {};

export function definirMoeda(
  m?: string | null, taxa?: number | null, taxas?: Record<string, number> | null
) {
  MOEDA_TELA = m && MOEDAS.includes(m) ? m : 'USD';
  TAXA_TELA = MOEDA_TELA === 'USD' ? 1 : (taxa && taxa > 0 ? taxa : 1);
  TAXAS = taxas ?? {};
}
export const moedaAtual = () => MOEDA_TELA;
export const taxaAtual = () => TAXA_TELA;

const fmt = (n: number, casas: number, moeda: string) =>
  (SIMBOLO[moeda] ?? moeda) + ' ' +
  Number(n).toLocaleString(LOCALE[moeda] ?? 'en-US', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  });

/** valor vem em USD e é convertido para a moeda da tela */
export const brl = (n: number | null | undefined) =>
  fmt(Number(n ?? 0) * TAXA_TELA, 2, MOEDA_TELA);

export const brlCurto = (n: number | null | undefined) =>
  fmt(Number(n ?? 0) * TAXA_TELA, 0, MOEDA_TELA);

/** para telas que mostram o valor na moeda original, sem converter */
export const naMoeda = (n: number | null | undefined, moeda: string, casas = 2) =>
  fmt(Number(n ?? 0), casas, moeda);

export const naMoedaCurto = (n: number | null | undefined, moeda: string) =>
  fmt(Number(n ?? 0), 0, moeda);

/**
 * O valor está em `origem` e vai para a moeda da tela.
 *
 * Usa a cotação de HOJE, então serve para saldos e valores correntes. Para
 * histórico (gasto de ads, faturamento) a conversão é feita no banco, dia a dia,
 * com a taxa congelada daquele dia.
 *
 * Sem cotação da moeda de origem, mostra o valor original em vez de inventar
 * uma conversão — melhor um número honesto na moeda errada do que um número
 * errado na moeda certa.
 */
function paraTela(n: number, origem: string): { v: number; m: string } {
  if (origem === MOEDA_TELA) return { v: n, m: origem };
  const t = origem === 'USD' ? 1 : TAXAS[origem];
  if (!t || t <= 0) return { v: n, m: origem };
  return { v: (n / t) * TAXA_TELA, m: MOEDA_TELA };
}

export const daMoeda = (n: number | null | undefined, origem: string, casas = 2) => {
  const { v, m } = paraTela(Number(n ?? 0), origem);
  return fmt(v, casas, m);
};

export const daMoedaCurto = (n: number | null | undefined, origem: string) => {
  const { v, m } = paraTela(Number(n ?? 0), origem);
  return fmt(v, 0, m);
};

/** true quando não há cotação e o valor ficou na moeda de origem */
export const semCotacao = (origem: string) =>
  origem !== MOEDA_TELA && origem !== 'USD' && !(TAXAS[origem] > 0);

/* ---------------- números ---------------- */

export const pct = (n: number | null | undefined, casas = 1) =>
  Number(n ?? 0).toLocaleString('pt-BR', {
    minimumFractionDigits: casas, maximumFractionDigits: casas,
  }) + '%';

export const num = (n: number | null | undefined, casas = 2) =>
  Number(n ?? 0).toLocaleString('pt-BR', {
    minimumFractionDigits: casas, maximumFractionDigits: casas,
  });

/* ---------------- datas ---------------- */

export const dia = (d: string) => {
  const [, m, x] = d.split('-');
  return `${x}/${m}`;
};

export const diaLongo = (d: string) => {
  const [a, m, x] = d.split('-');
  return `${x}/${m}/${a}`;
};

export const hoje = () =>
  new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(new Date());

export const somaDias = (d: string, n: number) => {
  const dt = new Date(d + 'T12:00:00Z');
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
};

/* ---------------- variação ---------------- */

export const delta = (atual: number, anterior: number) => {
  if (!anterior) return { txt: '—', bom: true };
  const d = ((atual - anterior) / Math.abs(anterior)) * 100;
  return {
    txt: (d >= 0 ? '↗ +' : '↘ ') +
         d.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%',
    bom: d >= 0,
  };
};

/* ---------------- visual ---------------- */

export const CORES = [
  '#6366f1', '#22c55e', '#eab308', '#38bdf8',
  '#f97316', '#ec4899', '#14b8a6', '#a855f7',
];

export const chip = (cor: string) => ({
  background: cor + '25',
  color: cor,
  border: `1px solid ${cor}40`,
});

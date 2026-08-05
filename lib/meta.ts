const V = () => process.env.META_API_VERSION ?? 'v21.0';

/** Lista todas as contas de anúncio às quais o token tem acesso. */
export async function listarContasMeta(token: string) {
  const url =
    `https://graph.facebook.com/${V()}/me/adaccounts` +
    `?fields=account_id,name,currency,account_status,business_name` +
    `&limit=200&access_token=${token}`;

  const r = await fetch(url, { cache: 'no-store' });
  const j = await r.json();

  if (j.error) throw new Error(j.error.message);

  return (j.data ?? []).map((c: any) => ({
    conta_externa_id: `act_${c.account_id}`,
    nome: String(c.name ?? `act_${c.account_id}`),
    moeda: String(c.currency ?? 'BRL'),
    // 1 = ativa; qualquer outro = desativada, encerrada, em revisão etc.
    ativa: Number(c.account_status) === 1,
    empresa: c.business_name ?? null,
  })) as {
    conta_externa_id: string; nome: string; moeda: string;
    ativa: boolean; empresa: string | null;
  }[];
}

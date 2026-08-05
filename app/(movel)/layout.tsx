import { supabaseServer } from '@/lib/supabase/server';
import { getTaxas } from '@/lib/queries';
import { definirMoeda, MOEDAS } from '@/lib/format';
import SemAcesso from '@/components/SemAcesso';
import { cookies } from 'next/headers';

/**
 * Layout do celular: sem menu lateral, sem barra de filtros.
 * A tela do celular é para OLHAR, não para configurar — por isso ela não
 * carrega nada da estrutura do painel de mesa.
 */
export default async function MovelLayout({
  children,
}: { children: React.ReactNode }) {
  const sb = await supabaseServer();

  const [{ data: user }, { data: dono }] = await Promise.all([
    sb.auth.getUser(),
    sb.rpc('eh_dono'),
  ]);
  if (dono !== true) return <SemAcesso email={user?.user?.email} />;

  const taxas = await getTaxas();
  const disponiveis = ['USD', ...Object.keys(taxas).filter((m) => m !== 'USD')]
    .filter((m) => MOEDAS.includes(m));
  const escolhida = (await cookies()).get('tu_moeda')?.value;
  const moeda = escolhida && disponiveis.includes(escolhida) ? escolhida : 'USD';
  definirMoeda(moeda, taxas[moeda], taxas);

  return <div className="movel">{children}</div>;
}

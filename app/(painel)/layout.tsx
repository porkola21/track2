import { Suspense } from 'react';
import { cookies } from 'next/headers';
import Sidebar from '@/components/Sidebar';
import Filtros from '@/components/Filtros';
import Realtime from '@/components/Realtime';
import SyncMeta from '@/components/SyncMeta';
import SemAcesso from '@/components/SemAcesso';
import Instalar from '@/components/Instalar';
import { supabaseServer } from '@/lib/supabase/server';
import { getLojas, getUltimaSyncMeta, getTaxas } from '@/lib/queries';
import { definirMoeda, MOEDAS } from '@/lib/format';

export default async function PainelLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const sb = await supabaseServer();

  // única fonte de verdade: a mesma função que o RLS usa
  const [{ data: user }, { data: dono }] = await Promise.all([
    sb.auth.getUser(),
    sb.rpc('eh_dono'),
  ]);

  if (dono !== true) return <SemAcesso email={user?.user?.email} />;

  const [lojas, ultimaSync, taxas] = await Promise.all([
    getLojas(), getUltimaSyncMeta(), getTaxas(),
  ]);

  // USD é o padrão. As outras opções são as moedas que têm cotação.
  const disponiveis = ['USD', ...Object.keys(taxas).filter((m) => m !== 'USD')]
    .filter((m) => MOEDAS.includes(m));

  // O layout não recebe searchParams no App Router. O middleware copia o ?m=
  // da URL para este cookie justamente para a escolha chegar aqui.
  const escolhida = (await cookies()).get('tu_moeda')?.value;
  const moeda = escolhida && disponiveis.includes(escolhida) ? escolhida : 'USD';
  // a tabela inteira vai junto: telas com valores em moeda de conta ou de loja
  // precisam converter da origem para a moeda escolhida
  definirMoeda(moeda, taxas[moeda], taxas);

  const temMeta = !!process.env.META_ACCESS_TOKEN;

  return (
    <div className="wrap">
      <Suspense fallback={<aside />}><Sidebar /></Suspense>
      <main>
        <header>
          <Suspense fallback={<span className="ctl">carregando…</span>}>
            <Filtros lojas={lojas} moedas={disponiveis} moeda={moeda} />
          </Suspense>
          {temMeta && <SyncMeta ultimaSync={ultimaSync} />}
          <Instalar />
          <Realtime />
        </header>
        <div className="body">{children}</div>
      </main>
    </div>
  );
}

'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';

/**
 * Uma loja por vez no fechamento diário.
 *
 * Com seis lojas, "todas de uma vez" vira seis linhas por dia e não dá para
 * seguir a evolução de nenhuma. Escolhendo uma, a tabela vira dia após dia
 * daquela loja só.
 */
export default function FiltroLoja({
  lojas,
}: { lojas: { id: string; nome: string; cor: string }[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const atual = sp.get('hl') ?? '';

  const ir = (valor: string) => {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set('hl', valor); else p.delete('hl');
    router.push(`${path}?${p.toString()}`);
  };

  return (
    <div className="pnl" style={{ borderBottom: 'none', background: 'transparent', padding: '0 0 10px' }}>
      <span className="dim">Loja:</span>
      <button className={'bmini' + (atual === '' ? ' pri' : '')}
        onClick={() => ir('')}>Todas</button>
      {lojas.map((l) => (
        <button key={l.id}
          className={'bmini' + (atual === l.id ? ' pri' : '')}
          style={atual === l.id ? { borderColor: l.cor, color: l.cor } : undefined}
          onClick={() => ir(l.id)}>
          {l.nome}
        </button>
      ))}
    </div>
  );
}

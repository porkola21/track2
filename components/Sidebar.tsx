'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

const MENU = [
  { sec: 'Análise' },
  { href: '/',            i: '◈', t: 'Visão Geral' },
  { href: '/lojas',       i: '▤', t: 'Lojas' },
  { href: '/contas',      i: '◉', t: 'Contas de Anúncio' },
  { href: '/campanhas',   i: '◎', t: 'Campanhas' },
  { href: '/produtos',    i: '▢', t: 'Produtos' },
  { sec: 'Operação' },
  { href: '/financeiro',  i: '💰', t: 'Financeiro' },
  { href: '/lancar',      i: '✎', t: 'Lançamentos' },
  { href: '/ocorrencias', i: '⚠', t: 'Chargebacks' },
  { sec: 'Registro' },
  { href: '/historico',   i: '🕘', t: 'Histórico' },
  { href: '/relatorios',  i: '▦', t: 'Relatórios' },
  { sec: 'Sistema' },
  { href: '/integracoes', i: '⚡', t: 'Integrações' },
  { href: '/config',      i: '⚙', t: 'Configurações' },
];

export default function Sidebar() {
  const path = usePathname();
  const sp = useSearchParams();

  // os filtros do topo viajam junto ao trocar de pagina
  const q = sp.toString();
  const comFiltros = (href: string) => (q ? `${href}?${q}` : href);

  return (
    <aside>
      <div className="brand">
        <div className="blogo">TU</div>
        <div className="bname">Track Ultimate<small>PAINEL PRIVADO</small></div>
      </div>
      <nav>
        {MENU.map((m, i) =>
          m.sec ? (
            <div className="navsec" key={i}>{m.sec}</div>
          ) : (
            <Link key={i} href={comFiltros(m.href!)} className={path === m.href ? 'on' : ''}>
              <span className="i">{m.i}</span>{m.t}
            </Link>
          )
        )}
      </nav>
    </aside>
  );
}

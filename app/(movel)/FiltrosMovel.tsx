'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Loja } from '@/lib/tipos';
import { SIMBOLO } from '@/lib/format';

const PERIODOS = [
  ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', '7 dias'],
  ['30d', '30 dias'], ['mes', 'Este mês'], ['mes_ant', 'Mês passado'],
];

const MOEDAS_COMUNS = ['USD', 'BRL', 'EUR', 'GBP'];

export default function FiltrosMovel({ lojas }: { lojas: Loja[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();

  const trocar = (chave: string, valor: string) => {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set(chave, valor); else p.delete(chave);
    router.push(`${path}?${p.toString()}`);
  };

  // marcas, não lojas: Cool Flow 1, 2 e 3 aparecem como uma opção só
  const marcas = new Map<string, string>();
  for (const l of lojas) {
    const m = l.marca?.trim();
    if (m && !marcas.has(m)) marcas.set(m, l.id);
  }

  return (
    <div className="mfiltros">
      <select className="mf" value={sp.get('loja') ?? ''}
        onChange={(e) => trocar('loja', e.target.value)}>
        <option value="">Todas as lojas</option>
        {lojas.map((l) => (
          <option key={l.id} value={l.id}>{l.nome}</option>
        ))}
      </select>

      <select className="mf" value={sp.get('p') ?? 'hoje'}
        onChange={(e) => trocar('p', e.target.value)}>
        {PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>

      <select className="mf" value={sp.get('m') ?? 'USD'}
        onChange={(e) => trocar('m', e.target.value)}>
        {MOEDAS_COMUNS.map((m) => (
          <option key={m} value={m}>{SIMBOLO[m] ?? ''} {m}</option>
        ))}
      </select>
    </div>
  );
}

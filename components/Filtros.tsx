'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import type { Loja } from '@/lib/tipos';
import { SIMBOLO } from '@/lib/format';

const PERIODOS = [
  ['hoje', 'Hoje'], ['ontem', 'Ontem'], ['7d', 'Últimos 7 dias'],
  ['30d', 'Últimos 30 dias'], ['mes', 'Este mês'], ['mes_ant', 'Mês passado'],
];

/** faixa especifica viaja no proprio p: "2026-07-18..2026-07-22" */
const FAIXA = /^(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})$/;

const hojeISO = () => new Date().toISOString().slice(0, 10);

export default function Filtros({
  lojas, moedas, moeda,
}: { lojas: Loja[]; moedas: string[]; moeda: string }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();

  const trocar = (chave: string, valor: string) => {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set(chave, valor); else p.delete(chave);
    router.push(`${path}?${p.toString()}`);
  };

  const pAtual = sp.get('p') ?? '7d';
  const faixa = FAIXA.exec(pAtual);
  const especifico = !!faixa;
  const de = faixa?.[1] ?? hojeISO();
  const ate = faixa?.[2] ?? hojeISO();

  /** troca uma ponta da faixa mantendo a outra */
  const mudarData = (qual: 'de' | 'ate', valor: string) => {
    if (!valor) return;
    trocar('p', qual === 'de' ? `${valor}..${ate}` : `${de}..${valor}`);
  };

  return (
    <>
      <select
        className="ctl"
        value={sp.get('loja') ?? ''}
        onChange={(e) => trocar('loja', e.target.value)}
      >
        <option value="">Todas as lojas</option>
        {lojas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.nome}{l.moeda && l.moeda !== 'USD' ? ` · ${l.moeda}` : ''}
          </option>
        ))}
      </select>

      <select
        className="ctl"
        value={especifico ? 'faixa' : pAtual}
        onChange={(e) => {
          const v = e.target.value;
          // ao entrar no modo faixa, comeca com hoje nas duas pontas
          trocar('p', v === 'faixa' ? `${hojeISO()}..${hojeISO()}` : v);
        }}
      >
        {PERIODOS.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
        <option value="faixa">Período específico…</option>
      </select>

      {especifico && (
        <>
          <input
            className="ctl" type="date" value={de} max={ate}
            onChange={(e) => mudarData('de', e.target.value)}
            title="Primeiro dia do período"
          />
          <span className="dim" style={{ fontSize: 11 }}>até</span>
          <input
            className="ctl" type="date" value={ate} min={de} max={hojeISO()}
            onChange={(e) => mudarData('ate', e.target.value)}
            title="Último dia do período. Igual ao primeiro = um dia só"
          />
        </>
      )}

      <select
        className="ctl"
        value={moeda}
        onChange={(e) => trocar('m', e.target.value)}
        title="Converte tudo para esta moeda, usando a cotação de cada dia"
      >
        {moedas.map((m) => (
          <option key={m} value={m}>{SIMBOLO[m] ?? ''} {m}</option>
        ))}
      </select>
    </>
  );
}

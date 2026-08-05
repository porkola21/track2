'use client';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { resolverNaoAtribuido } from '@/lib/actions';
import { brl, diaLongo } from '@/lib/format';
import type { Loja, NaoAtribuido } from '@/lib/tipos';

function Btn() {
  const { pending } = useFormStatus();
  return (
    <button className="ctl" style={{ padding: '4px 10px', fontSize: 10.5 }} disabled={pending}>
      {pending ? '…' : 'Atribuir'}
    </button>
  );
}

export default function ResolverForm({
  item, lojas,
}: { item: NaoAtribuido; lojas: Loja[] }) {
  const [estado, dispatch] = useActionState(resolverNaoAtribuido, null);

  if (estado?.ok) return null;

  return (
    <form action={dispatch} className="brow" style={{ borderTop: 'none', paddingTop: 4 }}>
      <input type="hidden" name="id" value={item.id} />
      <span className="el dim" style={{ flex: 1, minWidth: 0 }}>
        {diaLongo(item.dia).slice(0, 5)} · {item.campanha_nome ?? item.campanha_externa_id ?? 'sem nome'}
      </span>
      <span style={{ whiteSpace: 'nowrap' }}>{brl(item.gasto)}</span>
      <select name="loja_id" className="ctl" required
        style={{ padding: '4px 8px', fontSize: 11 }} defaultValue="">
        <option value="" disabled>Loja…</option>
        {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
      </select>
      <Btn />
      {estado && !estado.ok && (
        <span style={{ color: 'var(--rd)', fontSize: 10.5 }}>{estado.msg}</span>
      )}
    </form>
  );
}

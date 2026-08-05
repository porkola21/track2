'use client';
import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import type { Resultado } from '@/lib/actions';

function Botao({ children, variante }: { children: React.ReactNode; variante?: string }) {
  const { pending } = useFormStatus();
  return (
    <button className={'btn ' + (variante ?? '')} disabled={pending}>
      {pending ? 'Salvando…' : children}
    </button>
  );
}

export function Form({
  action, children, botao = 'Salvar', variante, className,
}: {
  action: (p: Resultado | null, fd: FormData) => Promise<Resultado>;
  children: React.ReactNode;
  botao?: string;
  variante?: string;
  className?: string;
}) {
  const [estado, dispatch] = useActionState(action, null);
  return (
    <form action={dispatch} className={className}>
      {children}
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <Botao variante={variante}>{botao}</Botao>
        {estado && (
          <span
            style={{
              fontSize: 11.5,
              color: estado.ok ? 'var(--gr)' : 'var(--rd)',
              lineHeight: 1.5,
            }}
          >
            {estado.ok ? '✓ ' : '✕ '}{estado.msg}
          </span>
        )}
      </div>
    </form>
  );
}

export function Campo({
  label, children,
}: { label: string; children: React.ReactNode }) {
  return <div><label>{label}</label>{children}</div>;
}

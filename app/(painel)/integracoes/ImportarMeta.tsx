'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { importarContasMeta } from '@/lib/integracoes';

export default function ImportarMeta() {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [res, setRes] = useState<{ ok: boolean; msg: string } | null>(null);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
      <button
        className="btn"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            const r = await importarContasMeta();
            setRes(r);
            if (r.ok) router.refresh();
          })
        }
      >
        {pendente ? 'Importando…' : 'Importar contas da Meta'}
      </button>
      {res && (
        <span style={{ fontSize: 11.5, lineHeight: 1.5, color: res.ok ? 'var(--gr)' : 'var(--rd)' }}>
          {res.ok ? '✓ ' : '✕ '}{res.msg}
        </span>
      )}
    </div>
  );
}

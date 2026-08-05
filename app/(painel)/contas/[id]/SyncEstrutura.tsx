'use client';
import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';

export default function SyncEstrutura({ contaId }: { contaId: string }) {
  const router = useRouter();
  const [pendente, iniciar] = useTransition();
  const [msg, setMsg] = useState('');
  const [erro, setErro] = useState(false);

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
      {msg && (
        <span style={{
          fontSize: 11.5, lineHeight: 1.5,
          color: erro ? 'var(--rd)' : 'var(--gr)', maxWidth: 380,
        }}>
          {erro ? '✕ ' : '✓ '}{msg}
        </span>
      )}
      <button
        className="ctl"
        disabled={pendente}
        onClick={() =>
          iniciar(async () => {
            setMsg(''); setErro(false);
            try {
              const r = await fetch('/api/sync/estrutura', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ conta_id: contaId }),
              });

              // a Vercel pode devolver HTML quando a função estoura o tempo
              const texto = await r.text();
              let j: any = null;
              try { j = JSON.parse(texto); } catch {
                setErro(true);
                setMsg(
                  r.status === 504 || /timeout|FUNCTION_INVOCATION/i.test(texto)
                    ? 'A sincronização demorou demais. Essa conta tem muitas campanhas — tente de novo, o que já foi trazido fica salvo.'
                    : `Resposta inesperada do servidor (HTTP ${r.status}).`
                );
                return;
              }

              if (!r.ok || j.aviso || j.erro) {
                setErro(true);
                setMsg(j.aviso ?? j.erro ?? `falhou (HTTP ${r.status})`);
                return;
              }

              const comErro = (j.relatorio ?? []).find((x: any) => x.erro);
              if (comErro) { setErro(true); setMsg(comErro.erro); return; }

              const t = (j.relatorio ?? []).reduce(
                (a: any, x: any) => ({
                  c: a.c + (x.campanhas ?? 0),
                  j: a.j + (x.conjuntos ?? 0),
                  n: a.n + (x.anuncios ?? 0),
                }), { c: 0, j: 0, n: 0 }
              );

              if (t.c === 0) {
                setMsg('Nenhuma campanha ativa ou pausada nessa conta.');
              } else {
                setMsg(`${t.c} campanhas · ${t.j} conjuntos · ${t.n} anúncios`);
              }
              router.refresh();
            } catch (e: any) {
              setErro(true);
              setMsg(String(e?.message ?? e));
            }
          })
        }
      >
        <span style={{
          display: 'inline-block',
          animation: pendente ? 'girar 1s linear infinite' : undefined,
        }}>⟳</span>
        {pendente ? 'Sincronizando…' : 'Sincronizar estrutura'}
        <style>{`@keyframes girar { to { transform: rotate(360deg) } }`}</style>
      </button>
    </div>
  );
}

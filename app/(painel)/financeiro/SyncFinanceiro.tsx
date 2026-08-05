'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function SyncFinanceiro() {
  const router = useRouter();
  const [estado, setEstado] = useState<'idle' | 'rodando'>('idle');
  const [msg, setMsg] = useState('');
  const [semEscopo, setSemEscopo] = useState(false);

  const puxar = async (dias: number) => {
    setEstado('rodando'); setMsg(''); setSemEscopo(false);
    try {
      const r = await fetch('/api/sync/financeiro', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dias }),
      });
      const texto = await r.text();
      let j: any;
      try { j = JSON.parse(texto); } catch {
        setMsg('demorou demais — tente menos dias');
        setEstado('idle');
        return;
      }

      const falha = j.erro ?? (j.relatorio ?? []).find((x: any) => x.erro)?.erro;
      if (falha) {
        setSemEscopo(!!j.sem_escopo || /escopo|permiss/i.test(String(falha)));
        setMsg(String(falha));
      } else {
        const r0 = (j.relatorio ?? [j])[0] ?? {};
        setMsg(`${r0.repasses ?? 0} repasse(s) e ${r0.movimentos ?? 0} movimento(s).`);
        router.refresh();
      }
    } catch (e: any) {
      setMsg(String(e?.message ?? e).slice(0, 120));
    }
    setEstado('idle');
  };

  return (
    <div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
        <button className="ctl pri" onClick={() => puxar(30)} disabled={estado === 'rodando'}>
          {estado === 'rodando' ? 'Puxando…' : '⟳ Atualizar financeiro'}
        </button>
        <select className="ctl" value="" disabled={estado === 'rodando'}
          onChange={(e) => { if (e.target.value) puxar(Number(e.target.value)); }}>
          <option value="">Puxar histórico…</option>
          <option value="60">60 dias</option>
          <option value="120">120 dias</option>
          <option value="180">180 dias</option>
        </select>
      </div>

      {semEscopo && (
        <div className="note e" style={{ marginTop: 10 }}>
          <b>Falta liberar o Shopify Payments no app.</b> No dev dashboard, em{' '}
          <i>Acesso à API</i>, deixe os escopos assim:
          <div style={{ marginTop: 6 }}>
            <code>read_orders,read_products,read_shopify_payments_payouts,read_shopify_payments_accounts,read_shopify_payments_disputes</code>
          </div>
          <div style={{ marginTop: 6 }}>
            Depois clique em <b>Lançar</b> e reinstale o app na loja. Esses escopos são
            protegidos — se a Shopify recusar, me mande o erro exato.
          </div>
          {msg && (
            <div style={{ marginTop: 8, fontSize: 11, opacity: .75, wordBreak: 'break-word' }}>
              <b>Resposta da Shopify:</b> {msg}
            </div>
          )}
        </div>
      )}

      {msg && !semEscopo && (
        <div className="note" style={{ marginTop: 10 }}>{msg}</div>
      )}
    </div>
  );
}

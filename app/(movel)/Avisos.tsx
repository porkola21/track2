'use client';
import { useEffect, useState } from 'react';

const CHAVE_PUBLICA = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? '';

/** converte a chave VAPID do formato texto para o que o navegador espera */
function paraBytes(base64: string) {
  const pad = '='.repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + pad).replace(/-/g, '+').replace(/_/g, '/');
  const cru = atob(b64);
  return Uint8Array.from([...cru].map((c) => c.charCodeAt(0)));
}

export default function Avisos() {
  const [estado, setEstado] = useState<'carregando' | 'ligado' | 'desligado' | 'negado' | 'sem'>('carregando');
  const [msg, setMsg] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !CHAVE_PUBLICA) {
      setEstado('sem');
      return;
    }
    if (Notification.permission === 'denied') { setEstado('negado'); return; }

    navigator.serviceWorker.register('/sw.js')
      .then((reg) => reg.pushManager.getSubscription())
      .then((s) => setEstado(s ? 'ligado' : 'desligado'))
      .catch(() => setEstado('sem'));
  }, []);

  const ligar = async () => {
    setMsg('');
    try {
      const permissao = await Notification.requestPermission();
      if (permissao !== 'granted') { setEstado('negado'); return; }

      const reg = await navigator.serviceWorker.ready;
      const inscricao = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: paraBytes(CHAVE_PUBLICA),
      });

      const r = await fetch('/api/push/inscrever', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          inscricao: inscricao.toJSON(),
          aparelho: navigator.userAgent,
          testar: true,
        }),
      });
      if (!r.ok) throw new Error((await r.json()).erro ?? 'falhou');
      setEstado('ligado');
    } catch (e: any) {
      setMsg(String(e?.message ?? e).slice(0, 80));
    }
  };

  const desligar = async () => {
    const reg = await navigator.serviceWorker.ready;
    const s = await reg.pushManager.getSubscription();
    if (s) {
      await fetch('/api/push/inscrever', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: s.endpoint }),
      });
      await s.unsubscribe();
    }
    setEstado('desligado');
  };

  if (estado === 'carregando' || estado === 'sem') return null;

  if (estado === 'negado') {
    return (
      <span className="mavisos" title="Você bloqueou as notificações para este site. Libere nas configurações do navegador.">
        🔕
      </span>
    );
  }

  return (
    <>
      <button className="mavisos"
        onClick={estado === 'ligado' ? desligar : ligar}
        title={estado === 'ligado'
          ? 'Avisos ligados. Toque para desligar.'
          : 'Receber aviso a cada venda'}>
        {estado === 'ligado' ? '🔔' : '🔕'}
      </button>
      {msg && <span className="dim" style={{ fontSize: 10 }}>{msg}</span>}
    </>
  );
}

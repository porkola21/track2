'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';

const STALE_MIN = 20; // se a última sync passou disso, sincroniza sozinho ao abrir

export default function SyncMeta({ ultimaSync }: { ultimaSync: string | null }) {
  const router = useRouter();
  const [estado, setEstado] = useState<'idle' | 'rodando' | 'erro'>('idle');
  const [msg, setMsg] = useState('');
  const jaTentou = useRef(false);

  const sincronizar = useCallback(async (dias = 2) => {
    setEstado('rodando');
    setMsg('');
    try {
      const r = await fetch('/api/sync/meta', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dias }),
      });
      const texto = await r.text();
      let j: any;
      try { j = JSON.parse(texto); } catch {
        setEstado('erro');
        setMsg('a sincronização demorou demais — tente menos dias');
        return;
      }

      if (!r.ok || j.aviso) {
        setEstado('erro');
        setMsg(j.aviso ?? j.erro ?? 'falhou');
        return;
      }
      const erros = (j.relatorio ?? []).filter((x: any) => x.erro);
      if (erros.length) {
        setEstado('erro');
        setMsg(erros[0].erro.slice(0, 60));
        return;
      }
      setEstado('idle');
      router.refresh();
    } catch (e: any) {
      setEstado('erro');
      setMsg(String(e?.message ?? e).slice(0, 60));
    }
  }, [router]);

  // sincroniza sozinho ao abrir o painel se os dados estiverem velhos
  useEffect(() => {
    if (jaTentou.current) return;
    jaTentou.current = true;

    const velho =
      !ultimaSync ||
      Date.now() - new Date(ultimaSync).getTime() > STALE_MIN * 60_000;

    if (velho) sincronizar();
  }, [ultimaSync, sincronizar]);

  const quando = ultimaSync
    ? (() => {
        const min = Math.floor((Date.now() - new Date(ultimaSync).getTime()) / 60_000);
        if (min < 1) return 'agora';
        if (min < 60) return `há ${min}min`;
        const h = Math.floor(min / 60);
        return h < 24 ? `há ${h}h` : `há ${Math.floor(h / 24)}d`;
      })()
    : 'nunca';

  return (
    <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
      <button
        className="ctl"
        onClick={() => sincronizar()}
        disabled={estado === 'rodando'}
        title={
          estado === 'erro'
            ? msg
            : `Puxa o gasto de hoje e ontem da Meta. Última sync: ${quando}.`
        }
        style={estado === 'erro' ? { borderColor: '#ef444455', color: '#fca5a5' } : undefined}
      >
        <span
          style={{
            display: 'inline-block',
            animation: estado === 'rodando' ? 'girar 1s linear infinite' : undefined,
          }}
        >
          ⟳
        </span>
        {estado === 'rodando' ? 'Sincronizando…' : estado === 'erro' ? 'Erro na sync' : `Meta · ${quando}`}
        <style>{`@keyframes girar { to { transform: rotate(360deg) } }`}</style>
      </button>

      <select
        className="ctl"
        value=""
        disabled={estado === 'rodando'}
        onChange={(e) => { if (e.target.value) sincronizar(Number(e.target.value)); }}
        title="Puxa o gasto de um período maior. Use quando ligar uma conta nova ou corrigir um vínculo antigo."
      >
        <option value="">Puxar histórico…</option>
        <option value="7">Últimos 7 dias</option>
        <option value="15">Últimos 15 dias</option>
        <option value="30">Últimos 30 dias</option>
        <option value="60">Últimos 60 dias</option>
      </select>
    </span>
  );
}

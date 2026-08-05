'use client';
import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

const TABELAS = [
  'fato_venda_dia', 'fato_gasto_dia', 'fato_cogs_dia',
  'ocorrencia_financeira', 'gasto_nao_atribuido', 'pedido_hora',
];

/** Escuta o Postgres e recarrega os dados sozinho. Também dá o botão de refresh manual. */
export default function Realtime() {
  const router = useRouter();
  const [conectado, setConectado] = useState(false);
  const [seg, setSeg] = useState(0);
  const [pendente, iniciar] = useTransition();
  const ultimo = useRef(Date.now());

  const atualizar = useCallback(() => {
    ultimo.current = Date.now();
    setSeg(0);
    iniciar(() => router.refresh());
  }, [router]);

  useEffect(() => {
    const sb = supabaseBrowser();
    const canal = sb.channel('painel');

    TABELAS.forEach((t) =>
      canal.on('postgres_changes', { event: '*', schema: 'public', table: t }, atualizar)
    );

    canal.subscribe((st) => setConectado(st === 'SUBSCRIBED'));
    return () => { sb.removeChannel(canal); };
  }, [atualizar]);

  useEffect(() => {
    const id = setInterval(
      () => setSeg(Math.floor((Date.now() - ultimo.current) / 1000)),
      1000
    );
    return () => clearInterval(id);
  }, []);

  const quando = seg < 60 ? `há ${seg}s` : `há ${Math.floor(seg / 60)}min`;

  return (
    <span className="live">
      <button
        className="ctl"
        onClick={atualizar}
        disabled={pendente}
        title="Recarregar os dados sem dar F5"
        style={{ padding: '5px 9px', fontSize: 11.5 }}
      >
        <span style={{
          display: 'inline-block',
          animation: pendente ? 'girar 0.8s linear infinite' : undefined,
        }}>⟳</span>
        {pendente ? 'Atualizando…' : 'Atualizar'}
      </button>
      <span className={'dot' + (conectado ? '' : ' off')} />
      {conectado ? `tempo real · ${quando}` : 'reconectando…'}
      <style>{`@keyframes girar { to { transform: rotate(360deg) } }`}</style>
    </span>
  );
}

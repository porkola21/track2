'use client';
import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

/**
 * Toca o som e mostra a venda no topo, em tempo real.
 *
 * Isto só funciona com a tela ABERTA. Com o app fechado ou o celular
 * bloqueado, quem avisa é a notificação do sistema — e aí o som é o padrão do
 * aparelho, porque nem iPhone nem Android deixam um site escolher o som de
 * uma notificação enviada por push.
 *
 * O navegador também bloqueia áudio antes de qualquer toque na tela. Por isso
 * o primeiro toque em qualquer lugar libera o som.
 */
export default function ChaChing() {
  const router = useRouter();
  const audio = useRef<HTMLAudioElement | null>(null);
  const [liberado, setLiberado] = useState(false);
  const [venda, setVenda] = useState<{ loja: string; valor: string } | null>(null);
  const inicio = useRef(Date.now());

  useEffect(() => {
    audio.current = new Audio('/venda.mp3');
    audio.current.preload = 'auto';

    // navegador só toca áudio depois de uma interação; o primeiro toque libera
    const liberar = () => {
      const a = audio.current;
      if (!a) return;
      a.volume = 0;
      a.play().then(() => {
        a.pause(); a.currentTime = 0; a.volume = 1;
        setLiberado(true);
      }).catch(() => { /* tenta de novo no próximo toque */ });
    };
    window.addEventListener('pointerdown', liberar, { once: true });
    return () => window.removeEventListener('pointerdown', liberar);
  }, []);

  useEffect(() => {
    const sb = supabaseBrowser();

    const canal = sb
      .channel('vendas-movel')
      .on('postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'pedido_processado' },
        async (msg: any) => {
          // ignora o que já existia quando a tela abriu
          const quando = msg?.commit_timestamp ? Date.parse(msg.commit_timestamp) : Date.now();
          if (quando < inicio.current - 5000) return;

          audio.current?.play().catch(() => { /* som bloqueado, sem drama */ });
          if ('vibrate' in navigator) navigator.vibrate?.([80, 40, 80]);

          const lojaId = msg?.new?.loja_id;
          const { data } = await sb.from('loja').select('nome').eq('id', lojaId).maybeSingle();
          setVenda({ loja: data?.nome ?? 'Venda', valor: '' });
          setTimeout(() => setVenda(null), 6000);

          router.refresh();
        })
      .subscribe();

    return () => { sb.removeChannel(canal); };
  }, [router]);

  return (
    <>
      {venda && (
        <div className="mvenda" onClick={() => setVenda(null)}>
          🔔 Venda em <b>{venda.loja}</b>
        </div>
      )}
      {!liberado && (
        <div className="msom">
          Toque em qualquer lugar para liberar o som de venda
        </div>
      )}
    </>
  );
}

'use client';
import { useEffect, useState } from 'react';

/**
 * Registra o service worker e mostra o botão de instalar quando o celular
 * oferece. No iPhone o Safari não dispara esse evento, então explico o caminho
 * manual em vez de deixar o usuário sem saber o que fazer.
 */
export default function Instalar() {
  const [evento, setEvento] = useState<any>(null);
  const [instalado, setInstalado] = useState(false);
  const [ajudaIos, setAjudaIos] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => { /* sem drama */ });
    }

    // já está rodando como app instalado
    const jaApp = window.matchMedia('(display-mode: standalone)').matches
      || (window.navigator as any).standalone === true;
    setInstalado(jaApp);

    const aoPoderInstalar = (e: Event) => {
      e.preventDefault();
      setEvento(e);
    };
    window.addEventListener('beforeinstallprompt', aoPoderInstalar);
    window.addEventListener('appinstalled', () => setInstalado(true));

    return () => window.removeEventListener('beforeinstallprompt', aoPoderInstalar);
  }, []);

  if (instalado) return null;

  const ios = typeof navigator !== 'undefined'
    && /iphone|ipad|ipod/i.test(navigator.userAgent);

  // no iPhone não existe prompt: só o caminho manual
  if (ios) {
    return (
      <>
        <button className="ctl" onClick={() => setAjudaIos(!ajudaIos)}
          title="Instalar na tela de início">
          ⬇ Instalar
        </button>
        {ajudaIos && (
          <div className="note" style={{
            position: 'fixed', bottom: 12, left: 12, right: 12, zIndex: 50,
          }}>
            No iPhone: toque em <b>Compartilhar</b> na barra do Safari e escolha{' '}
            <b>Adicionar à Tela de Início</b>. O painel abre como app, em tela cheia.
            <button className="bmini" style={{ marginLeft: 8 }}
              onClick={() => setAjudaIos(false)}>✕</button>
          </div>
        )}
      </>
    );
  }

  if (!evento) return null;

  return (
    <button className="ctl" title="Instalar como app no celular"
      onClick={async () => {
        evento.prompt();
        const r = await evento.userChoice;
        if (r?.outcome === 'accepted') setInstalado(true);
        setEvento(null);
      }}>
      ⬇ Instalar app
    </button>
  );
}

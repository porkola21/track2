'use client';
import { useState, useTransition } from 'react';
import { aplicarNomenclatura } from '@/lib/actions';

/**
 * Relê o {apelido} do título de todas as campanhas.
 *
 * Isto já roda sozinho a cada sincronização. O botão existe para quando você
 * acabou de renomear no Facebook e não quer esperar a próxima rodada.
 */
export default function BotaoNomenclatura() {
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [rodando, comecar] = useTransition();

  return (
    <>
      <button className="ctl" disabled={rodando}
        title="Lê o {apelido} do nome de cada campanha e fixa na loja"
        onClick={() => comecar(async () => {
          const r = await aplicarNomenclatura();
          setMsg({ ok: r.ok, texto: r.msg });
        })}>
        {rodando ? 'Lendo os nomes…' : '⚑ Ler nomenclatura'}
      </button>

      {msg && (
        <div className={'note ' + (msg.ok ? '' : 'w')}
          style={{ width: '100%', marginTop: 8 }}>
          {msg.texto}
        </div>
      )}
    </>
  );
}

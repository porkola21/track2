'use client';
import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { alternarStatus, mudarOrcamento, duplicar } from '@/lib/acoes-meta';
import { brl, brlCurto, daMoeda, num } from '@/lib/format';
import type { LinhaAds } from '@/lib/queries-ads';

type Nivel = 'campanha' | 'conjunto' | 'anuncio';

function Btn({ children, title, variante }: any) {
  const { pending } = useFormStatus();
  return (
    <button className={'bmini ' + (variante ?? '')} disabled={pending} title={title}>
      {pending ? '…' : children}
    </button>
  );
}

export default function LinhaAds({
  item, nivel, indent, contas, contaAtual, moeda, filhos,
}: {
  item: LinhaAds; nivel: Nivel; indent: number;
  contas: { id: string; nome: string }[]; contaAtual: string;
  moeda: string; filhos?: React.ReactNode;
}) {
  const [aberto, setAberto] = useState(nivel === 'campanha');
  const [painel, setPainel] = useState<'' | 'orc' | 'dup'>('');

  const [rStatus, dStatus] = useActionState(alternarStatus, null);
  const [rOrc, dOrc] = useActionState(mudarOrcamento, null);
  const [rDup, dDup] = useActionState(duplicar, null);

  const ativa = item.status === 'ACTIVE';
  const roas = item.gasto > 0 ? item.valor_compras / item.gasto : 0;
  const cpa = item.compras > 0 ? item.gasto / item.compras : 0;
  const resultado = rStatus ?? rOrc ?? rDup;

  const [novoOrc, setNovoOrc] = useState(String(item.orcamento_diario ?? ''));
  const mult =
    item.orcamento_diario && parseFloat(novoOrc.replace(',', '.')) > 0
      ? parseFloat(novoOrc.replace(',', '.')) / item.orcamento_diario
      : 0;

  return (
    <>
      <div className={'linha n' + nivel[0]} style={{ paddingLeft: 12 + indent * 20 }}>
        <div className="nome">
          {filhos ? (
            <button className="exp" onClick={() => setAberto(!aberto)} aria-label="expandir">
              {aberto ? '▾' : '▸'}
            </button>
          ) : <span className="exp" />}
          <span className={'pt ' + (ativa ? 'on' : 'off')} />
          <span className="txt" title={item.nome}>
            {nivel === 'campanha' ? <b>{item.nome}</b> : item.nome}
          </span>
          {item.status_efetivo && item.status_efetivo !== item.status &&
            item.status_efetivo !== 'ACTIVE' && item.status_efetivo !== 'PAUSED' && (
            <span className="badge b-warn" title="status efetivo na Meta">
              {item.status_efetivo.toLowerCase().replace(/_/g, ' ')}
            </span>
          )}
        </div>

        <div className="r">{brlCurto(item.gasto)}</div>
        <div className="r dim">{brlCurto(item.valor_compras)}</div>
        <div className={'r ' + (roas >= 1.8 ? 'up' : roas > 0 ? 'dn' : 'dim')}>
          {roas > 0 ? num(roas) : '—'}
        </div>
        <div className="r dim">{item.compras > 0 ? brl(cpa) : '—'}</div>
        <div className="r dim">
          {item.orcamento_diario
            ? daMoeda(item.orcamento_diario, moeda, 0)
            : nivel === 'anuncio' ? '—' : <span title="orçamento fica na campanha">CBO</span>}
        </div>

        <div className="acts">
          <form action={dStatus}>
            <input type="hidden" name="nivel" value={nivel} />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="status" value={ativa ? 'PAUSED' : 'ACTIVE'} />
            <Btn title={ativa ? 'Pausar' : 'Reativar'}>{ativa ? '⏸' : '▶'}</Btn>
          </form>

          {item.orcamento_diario !== null && (
            <button className="bmini" title="Orçamento"
              onClick={() => setPainel(painel === 'orc' ? '' : 'orc')}>R$</button>
          )}
          <button className="bmini pri" title="Duplicar"
            onClick={() => setPainel(painel === 'dup' ? '' : 'dup')}>⧉</button>
        </div>
      </div>

      {resultado && (
        <div className={'msg ' + (resultado.ok ? 'ok' : 'err')}
             style={{ marginLeft: 12 + indent * 20 }}>
          {resultado.ok ? '✓ ' : '✕ '}{resultado.msg}
        </div>
      )}

      {painel === 'orc' && (
        <form action={dOrc} className="pnl" style={{ marginLeft: 12 + indent * 20 }}>
          <input type="hidden" name="nivel" value={nivel} />
          <input type="hidden" name="id" value={item.id} />
          <span className="dim">Orçamento diário atual: <b>{daMoeda(item.orcamento_diario ?? 0, moeda)}</b></span>
          <input className="inp" name="valor" value={novoOrc}
            onChange={(e) => setNovoOrc(e.target.value)}
            inputMode="decimal" style={{ width: 120 }} />
          {mult >= 2 && (
            <span className="alerta">⚠ isso é {mult.toFixed(1)}x o valor de hoje</span>
          )}
          <Btn>Alterar</Btn>
          <button type="button" className="bmini" onClick={() => setPainel('')}>✕</button>
        </form>
      )}

      {painel === 'dup' && (
        <form action={dDup} className="pnl" style={{ marginLeft: 12 + indent * 20 }}>
          <input type="hidden" name="nivel" value={nivel} />
          <input type="hidden" name="id" value={item.id} />
          <select name="conta_destino" className="inp" defaultValue={contaAtual}>
            <option value={contaAtual}>Mesma conta (cópia nativa)</option>
            {nivel === 'campanha' && contas.filter((c) => c.id !== contaAtual).map((c) => (
              <option key={c.id} value={c.id}>→ {c.nome}</option>
            ))}
          </select>
          <input className="inp" name="sufixo" defaultValue=" (cópia)" style={{ width: 110 }} />
          <select name="ativar" className="inp" defaultValue="nao">
            <option value="nao">Nasce pausada</option>
            <option value="sim">Nasce ativa</option>
          </select>
          <Btn variante="pri">Duplicar</Btn>
          <button type="button" className="bmini" onClick={() => setPainel('')}>✕</button>
        </form>
      )}

      {aberto && filhos}
    </>
  );
}

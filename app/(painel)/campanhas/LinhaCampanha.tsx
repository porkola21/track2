'use client';
import Link from 'next/link';
import { useActionState, useState } from 'react';
import { useFormStatus } from 'react-dom';
import { alternarStatus, mudarOrcamento, duplicar } from '@/lib/acoes-meta';
import { fixarLojaCampanha } from '@/lib/actions';
import { brl, brlCurto, daMoeda, num } from '@/lib/format';
import type { LinhaAds } from '@/lib/queries-ads';
import type { Loja } from '@/lib/tipos';

function Btn({ children, title, variante }: any) {
  const { pending } = useFormStatus();
  return (
    <button className={'bmini ' + (variante ?? '')} disabled={pending} title={title}>
      {pending ? '…' : children}
    </button>
  );
}

export default function LinhaCampanha({
  item, conta, moeda, lojas, contas,
}: {
  item: LinhaAds & {
    conta_id: string;
    /** divisão do gasto por loja no período, dia a dia */
    lojas?: { loja_id: string | null; gasto: number }[];
    /** loja fixada à mão: vale para todo o histórico */
    loja_fixa_id?: string | null;
  };
  conta: string;
  moeda: string;
  lojas: Record<string, Loja>;
  contas: { id: string; nome: string }[];
}) {
  const [painel, setPainel] = useState<'' | 'orc' | 'dup' | 'fix'>('');
  const [rStatus, dStatus] = useActionState(alternarStatus, null);
  const [rOrc, dOrc] = useActionState(mudarOrcamento, null);
  const [rDup, dDup] = useActionState(duplicar, null);
  const [rFix, dFix] = useActionState(fixarLojaCampanha, null);

  const ativa = item.status === 'ACTIVE';
  const roas = item.gasto > 0 ? item.valor_compras / item.gasto : 0;
  const cpa = item.compras > 0 ? item.gasto / item.compras : 0;
  const resultado = rStatus ?? rOrc ?? rDup ?? rFix;

  const [novoOrc, setNovoOrc] = useState(String(item.orcamento_diario ?? ''));
  const mult =
    item.orcamento_diario && parseFloat(novoOrc.replace(',', '.')) > 0
      ? parseFloat(novoOrc.replace(',', '.')) / item.orcamento_diario
      : 0;

  const cols = '1fr 130px 90px 90px 70px 90px 90px 110px';

  return (
    <>
      <div className="linha nc" style={{ gridTemplateColumns: cols, paddingLeft: 12 }}>
        <div className="nome">
          <span className="exp" />
          <span className={'pt ' + (ativa ? 'on' : 'off')} />
          <span className="txt" title={item.nome}><b>{item.nome}</b></span>
        </div>

        <div className="l dim" style={{ fontSize: 11 }}>
          <Link href={`/contas/${item.conta_id}`}>{conta}</Link>
        </div>

        <div className="l" style={{ display: 'flex', flexWrap: 'wrap', gap: 3 }}>
          {(item.lojas ?? []).length === 0 ? (
            <span className="badge b-warn" title="o gasto desta campanha não entra em nenhuma loja">
              sem loja
            </span>
          ) : (
            (item.lojas ?? []).map((x, i) => {
              const l = x.loja_id ? lojas[x.loja_id] : null;
              const varias = (item.lojas ?? []).length > 1;
              return l ? (
                <span key={i} className="badge"
                  style={{ borderColor: l.cor, color: l.cor }}
                  title={varias
                    ? `${l.nome}: ${brl(x.gasto)} deste período`
                    : l.nome}>
                  {l.nome}{varias && ` ${brl(x.gasto)}`}
                </span>
              ) : (
                <span key={i} className="badge b-warn"
                  title={`${brl(x.gasto)} sem loja identificada`}>
                  sem loja{varias && ` ${brl(x.gasto)}`}
                </span>
              );
            })
          )}
        </div>

        <div className="r">{brlCurto(item.gasto)}</div>
        <div className={'r ' + (roas >= 1.8 ? 'up' : roas > 0 ? 'dn' : 'dim')}>
          {roas > 0 ? num(roas) : '—'}
        </div>
        <div className="r dim">{item.compras > 0 ? brl(cpa) : '—'}</div>
        <div className="r dim">
          {item.orcamento_diario
            ? daMoeda(item.orcamento_diario, moeda, 0)
            : <span title="orçamento fica no conjunto">ABO</span>}
        </div>

        <div className="acts">
          <form action={dStatus}>
            <input type="hidden" name="nivel" value="campanha" />
            <input type="hidden" name="id" value={item.id} />
            <input type="hidden" name="status" value={ativa ? 'PAUSED' : 'ACTIVE'} />
            <Btn title={ativa ? 'Pausar' : 'Reativar'}>{ativa ? '⏸' : '▶'}</Btn>
          </form>
          {item.orcamento_diario !== null && (
            <button className="bmini" title="Orçamento"
              onClick={() => setPainel(painel === 'orc' ? '' : 'orc')}>$</button>
          )}
          <button className="bmini pri" title="Duplicar"
            onClick={() => setPainel(painel === 'dup' ? '' : 'dup')}>⧉</button>
          <button className={'bmini ' + (item.loja_fixa_id ? 'pri' : '')}
            title={item.loja_fixa_id
              ? 'Campanha fixada numa loja. Clique para trocar ou soltar.'
              : 'Fixar esta campanha numa loja, valendo para todo o histórico'}
            onClick={() => setPainel(painel === 'fix' ? '' : 'fix')}>
            {item.loja_fixa_id ? '📌' : '⚲'}
          </button>
        </div>
      </div>

      {painel === 'fix' && (
        <form action={dFix} className="pnl" style={{ marginLeft: 12 }}>
          <input type="hidden" name="campanha_id" value={item.id} />
          <span className="dim">Todo o gasto desta campanha vai para:</span>
          <select name="loja_id" className="inp" defaultValue={item.loja_fixa_id ?? ''}>
            <option value="">— soltar, seguir a nomenclatura —</option>
            {Object.values(lojas).map((l) => (
              <option key={l.id} value={l.id}>{l.nome}</option>
            ))}
          </select>
          <Btn variante="pri">Aplicar</Btn>
          <button type="button" className="bmini" onClick={() => setPainel('')}>✕</button>
          <span className="dim" style={{ fontSize: 10 }}>
            vale para os dias passados também
          </span>
        </form>
      )}

      {resultado && (
        <div className={'msg ' + (resultado.ok ? 'ok' : 'err')} style={{ marginLeft: 12 }}>
          {resultado.ok ? '✓ ' : '✕ '}{resultado.msg}
        </div>
      )}

      {painel === 'orc' && (
        <form action={dOrc} className="pnl" style={{ marginLeft: 12 }}>
          <input type="hidden" name="nivel" value="campanha" />
          <input type="hidden" name="id" value={item.id} />
          <span className="dim">
            Orçamento atual: <b>{daMoeda(item.orcamento_diario ?? 0, moeda)}</b>
          </span>
          <input className="inp" name="valor" value={novoOrc}
            onChange={(e) => setNovoOrc(e.target.value)}
            inputMode="decimal" style={{ width: 120 }} />
          {mult >= 2 && <span className="alerta">⚠ isso é {mult.toFixed(1)}x o valor de hoje</span>}
          <Btn>Alterar</Btn>
          <button type="button" className="bmini" onClick={() => setPainel('')}>✕</button>
        </form>
      )}

      {painel === 'dup' && (
        <form action={dDup} className="pnl" style={{ marginLeft: 12 }}>
          <input type="hidden" name="nivel" value="campanha" />
          <input type="hidden" name="id" value={item.id} />
          <select name="conta_destino" className="inp" defaultValue={item.conta_id}>
            <option value={item.conta_id}>Mesma conta (cópia nativa)</option>
            {contas.filter((c) => c.id !== item.conta_id).map((c) => (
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
    </>
  );
}

import Link from 'next/link';
import {
  resolverPeriodo, getResultado, getLojas, getGastoPorConta,
  getContas, getVinculos, getNaoAtribuidos,
} from '@/lib/queries';
import { brl, brlCurto, num, pct, diaLongo } from '@/lib/format';
import { Kpi, Chip, Vazio } from '@/components/Ui';
import ResolverForm from './ResolverForm';

export const dynamic = 'force-dynamic';

export default async function Contas({
  searchParams,
}: { searchParams: Promise<{ p?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const [gastos, contas, lojas, vinculos, naoAtrib, resultado] = await Promise.all([
    getGastoPorConta(p), getContas(), getLojas(), getVinculos(),
    getNaoAtribuidos(), getResultado(p, undefined, sp.m),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const totalGasto = gastos.reduce((a, g) => a + g.gasto, 0);
  const ativas = contas.filter((c) => !c.arquivado_em);
  const naoAtribTotal = naoAtrib.reduce((a, x) => a + x.gasto, 0);

  // faturamento por loja, para calcular ROAS por conta×loja
  const fatLoja = new Map<string, number>();
  for (const r of resultado) {
    fatLoja.set(r.loja_id, (fatLoja.get(r.loja_id) ?? 0) + r.faturamento_bruto);
  }

  const porConta = contas.map((c) => {
    const meus = gastos.filter((g) => g.conta_id === c.id);
    const total = meus.reduce((a, g) => a + g.gasto, 0);
    const porLoja = [...new Set(meus.map((g) => g.loja_id))].map((lid) => {
      const gasto = meus.filter((g) => g.loja_id === lid).reduce((a, g) => a + g.gasto, 0);
      const vinc = vinculos.find((v) => v.loja_id === lid && v.conta_id === c.id);
      return {
        loja: mapaLoja.get(lid), gasto,
        pctg: total ? (gasto / total) * 100 : 0,
        padrao: vinc?.padrao_nome ?? null,
        roas: gasto ? (fatLoja.get(lid) ?? 0) / gasto : 0,
      };
    }).sort((a, b) => b.gasto - a.gasto);
    const pendentes = naoAtrib.filter((x) => x.conta_id === c.id);
    return { conta: c, total, porLoja, pendentes };
  })
    .filter((x) => x.total > 0 || !x.conta.arquivado_em)
    .sort((a, b) => b.total - a.total);

  if (contas.length === 0) {
    return <Vazio>Nenhuma conta de anúncio cadastrada. Vá em <b>Configurações</b> para criar a primeira.</Vazio>;
  }

  return (
    <>
      <div className="grid c4" style={{ marginBottom: 14 }}>
        <Kpi label="Contas ativas" valor={String(ativas.length)}
          detalhe={`+${contas.length - ativas.length} arquivada(s)`} />
        <Kpi label="Gasto total" valor={brlCurto(totalGasto)} detalhe={p.rotulo.toLowerCase()} />
        <Kpi label="Lojas vinculadas" valor={String(new Set(gastos.map((g) => g.loja_id)).size)} />
        <Kpi label="Não identificado" valor={brlCurto(naoAtribTotal)}
          cor={naoAtribTotal ? 'dn' : 'up'}
          detalhe={naoAtribTotal ? `${naoAtrib.length} campanha(s) a resolver` : 'tudo atribuído'} />
      </div>

      {porConta.map(({ conta: c, total, porLoja, pendentes }) => (
        <div className="acc" key={c.id} style={c.arquivado_em ? { opacity: 0.72 } : undefined}>
          <div className="accH">
            <div className="fb" style={c.arquivado_em ? { background: '#3a3f4a' } : undefined}>
              {c.plataforma === 'meta' ? 'f' : c.plataforma[0].toUpperCase()}
            </div>
            <div>
              <b>{c.nome}</b>{' '}
              {c.arquivado_em && <span className="badge b-dead">arquivada</span>}
              <div className="dim" style={{ fontSize: 11 }}>
                {c.conta_externa_id ?? 'sem ID externo'} · {porLoja.length} loja(s)
                {c.arquivado_em && (
                  <span style={{ color: 'var(--rd)' }}>
                    {' · '}{c.motivo_arquivo ?? 'arquivada'} em {diaLongo(c.arquivado_em.slice(0, 10))}
                    {' · gasto histórico preservado'}
                  </span>
                )}
              </div>
            </div>
            <div style={{ marginLeft: 'auto', textAlign: 'right' }}>
              <div style={{ fontSize: 18, fontWeight: 700 }}>{brlCurto(total)}</div>
              <div className="dim" style={{ fontSize: 11 }}>gasto no período</div>
            </div>
            {c.conta_externa_id && (
              <Link href={`/contas/${c.id}`} className="ctl acc" style={{ marginLeft: 8 }}>
                Ver campanhas →
              </Link>
            )}
          </div>

          {total > 0 && (
            <div className="split">
              {porLoja.map((x, i) => (
                <div key={i} style={{ width: `${x.pctg}%`, background: x.loja?.cor ?? '#3a3f4a' }} />
              ))}
            </div>
          )}

          {porLoja.map((x, i) => (
            <div className="brow" key={i}>
              <span>
                <Chip loja={x.loja} />{' '}
                {x.padrao && <code>{x.padrao}</code>}
              </span>
              <span>{brl(x.gasto)} · ROAS {num(x.roas)} · {pct(x.pctg, 0)}</span>
            </div>
          ))}

          {pendentes.length > 0 && (
            <div style={{ marginTop: 10, borderTop: '1px solid #1c212a', paddingTop: 10 }}>
              <div style={{ color: 'var(--yl)', fontSize: 11.5, marginBottom: 8 }}>
                ⚠ {pendentes.length} campanha(s) sem loja identificada ·{' '}
                {brl(pendentes.reduce((a, x) => a + x.gasto, 0))}
              </div>
              {pendentes.slice(0, 6).map((x) => (
                <ResolverForm key={x.id} item={x} lojas={lojas} />
              ))}
            </div>
          )}
        </div>
      ))}

      <div className="note">
        <b>Atribuição por nomenclatura.</b> Cada vínculo tem um padrão de nome.
        Ex.: <code>[LOJA1]%</code> casa com <code>[LOJA1] BR - ABO - Criativo 03</code> e
        joga o gasto na Loja 1. O que não casar cai aqui como &quot;não identificado&quot; e
        fica visível até você resolver — nunca some silenciosamente inflando o lucro.
      </div>
    </>
  );
}

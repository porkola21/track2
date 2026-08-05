import Link from 'next/link';
import { resolverPeriodo, periodoAnterior, getResultado, getLojas } from '@/lib/queries';
import { somar } from '@/lib/tipos';
import { brl, brlCurto, pct, num, dia as fmtDia, delta } from '@/lib/format';
import FiltrosMovel from '../FiltrosMovel';
import Abas from '../Abas';
import Avisos from '../Avisos';
import ChaChing from '../ChaChing';

export const dynamic = 'force-dynamic';

export default async function VisaoGeralMovel({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const lojaId = sp.loja || undefined;

  const [linhas, linhasAnt, lojas] = await Promise.all([
    getResultado(p, lojaId, sp.m),
    getResultado(periodoAnterior(p), lojaId, sp.m),
    getLojas(),
  ]);

  const t = somar(linhas);
  const tA = somar(linhasAnt);
  const dLucro = delta(t.lucro, tA.lucro);

  // agrupa por marca, igual à Visão Geral de mesa
  const usadas = lojas.filter((l) => linhas.some((r) => r.loja_id === l.id));
  const grupos = new Map<string, { nome: string; cor: string; ids: Set<string> }>();
  for (const l of usadas) {
    const m = l.marca?.trim() || l.nome;
    const g = grupos.get(m) ?? { nome: m, cor: l.cor, ids: new Set<string>() };
    g.ids.add(l.id);
    grupos.set(m, g);
  }
  const porMarca = [...grupos.values()]
    .map((g) => ({ ...g, ...somar(linhas.filter((r) => g.ids.has(r.loja_id))) }))
    .sort((a, b) => b.lucro - a.lucro);

  // últimos dias, do mais recente para o mais antigo
  const dias = [...new Set(linhas.map((r) => r.dia))].sort().reverse().slice(0, 14);

  return (
    <>
      <ChaChing />
      <header className="mtopo">
        <div className="mtit">Track Ultimate</div>
        <Avisos />
      </header>

      <FiltrosMovel lojas={lojas} />
      <Abas atual="geral" />

      <div className={'mdestaque ' + (t.lucro >= 0 ? 'ok' : 'ruim')}>
        <div className="mlabel">Lucro · {p.rotulo.toLowerCase()}</div>
        <div className="mnum">{brlCurto(t.lucro)}</div>
        <div className="msub">
          margem {pct(t.margem)}
          {tA.lucro !== 0 && <> · {dLucro.txt} vs. período anterior</>}
        </div>
      </div>

      <div className="mgrid">
        <div className="mcard">
          <span>Faturamento</span><b>{brlCurto(t.faturamento)}</b>
        </div>
        <div className="mcard">
          <span>Gasto com ads</span><b>{brlCurto(t.ads)}</b>
        </div>
        <div className="mcard">
          <span>Custo de produto</span><b>{brlCurto(t.custo_produto)}</b>
        </div>
        <div className="mcard">
          <span>Frete + gateway</span><b>{brlCurto(t.frete + t.gateway)}</b>
        </div>
        <div className="mcard">
          <span>Pedidos</span><b>{t.pedidos}</b>
        </div>
        <div className="mcard">
          <span>ROAS</span>
          <b className={t.roas >= 1.8 ? 'up' : t.roas > 0 ? 'dn' : ''}>{num(t.roas)}</b>
        </div>
        <div className="mcard">
          <span>Ticket médio</span><b>{brl(t.ticket)}</b>
        </div>
        <div className="mcard">
          <span>CPA</span><b>{brl(t.cpa)}</b>
        </div>
      </div>

      <div className="msec">Por loja</div>
      {porMarca.length === 0 ? (
        <div className="mvazio">Nenhum movimento em {p.rotulo.toLowerCase()}.</div>
      ) : (
        porMarca.map((x) => (
          <div className="mloja" key={x.nome}>
            <div className="mlojatopo">
              <span className="mchip" style={{ borderColor: x.cor, color: x.cor }}>
                {x.nome}
              </span>
              <b className={x.lucro >= 0 ? 'up' : 'dn'}>{brlCurto(x.lucro)}</b>
            </div>
            <div className="mlojalin">
              <span>fat {brlCurto(x.faturamento)}</span>
              <span>ads {brlCurto(x.ads)}</span>
              <span>{x.pedidos} ped</span>
              <span>margem {pct(x.margem)}</span>
            </div>
          </div>
        ))
      )}

      {dias.length > 1 && (
        <>
          <div className="msec">Dia a dia</div>
          <div className="mtabela">
            {dias.map((d) => {
              const s = somar(linhas.filter((r) => r.dia === d));
              return (
                <div className="mlinha" key={d}>
                  <span className="mdata">{fmtDia(d)}</span>
                  <span className="dim">{brlCurto(s.faturamento)}</span>
                  <span className="dim">−{brlCurto(s.ads)}</span>
                  <b className={s.lucro >= 0 ? 'up' : 'dn'}>{brlCurto(s.lucro)}</b>
                </div>
              );
            })}
          </div>
        </>
      )}

      <div className="mrodape">
        <Link href="/">Abrir o painel completo →</Link>
      </div>
    </>
  );
}

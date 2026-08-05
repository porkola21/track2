import { resolverPeriodo, getLojas } from '@/lib/queries';
import { getCampanhasFiltradas } from '@/lib/queries-ads';
import { brl, brlCurto, num } from '@/lib/format';
import FiltrosMovel from '../../FiltrosMovel';
import Abas from '../../Abas';
import Avisos from '../../Avisos';
import ChaChing from '../../ChaChing';

export const dynamic = 'force-dynamic';

export default async function CampanhasMovel({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const lojaId = sp.loja || undefined;

  const [lojas, todas] = await Promise.all([
    getLojas(),
    // só ativas: no celular você quer ver o que está rodando agora
    getCampanhasFiltradas(p, { status: 'ACTIVE', loja: lojaId }),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const gasto = todas.reduce((a, c) => a + c.gasto, 0);
  const valor = todas.reduce((a, c) => a + c.valor_compras, 0);
  const compras = todas.reduce((a, c) => a + c.compras, 0);

  return (
    <>
      <ChaChing />
      <header className="mtopo">
        <div className="mtit">Track Ultimate</div>
        <Avisos />
      </header>

      <FiltrosMovel lojas={lojas} />
      <Abas atual="campanhas" />

      <div className="mgrid">
        <div className="mcard"><span>Campanhas ativas</span><b>{todas.length}</b></div>
        <div className="mcard"><span>Gasto</span><b>{brlCurto(gasto)}</b></div>
        <div className="mcard"><span>Valor (Meta)</span><b>{brlCurto(valor)}</b></div>
        <div className="mcard">
          <span>ROAS (Meta)</span>
          <b className={gasto > 0 && valor / gasto >= 1.8 ? 'up' : 'dn'}>
            {gasto > 0 ? num(valor / gasto) : '—'}
          </b>
        </div>
      </div>

      <div className="msec">
        Ativas · {p.rotulo.toLowerCase()}
        {compras > 0 && <span className="dim"> · {compras} compras</span>}
      </div>

      {todas.length === 0 ? (
        <div className="mvazio">Nenhuma campanha ativa com esses filtros.</div>
      ) : (
        todas.map((c) => {
          const roas = c.gasto > 0 ? c.valor_compras / c.gasto : 0;
          const cpa = c.compras > 0 ? c.gasto / c.compras : 0;
          return (
            <div className="mcamp" key={c.id}>
              <div className="mcampnome">{c.nome}</div>
              <div className="mcamplojas">
                {(c.lojas ?? []).length === 0 ? (
                  <span className="mchip alerta">sem loja</span>
                ) : (
                  (c.lojas ?? []).map((x, i) => {
                    const l = x.loja_id ? mapaLoja.get(x.loja_id) : null;
                    const varias = (c.lojas ?? []).length > 1;
                    return l ? (
                      <span key={i} className="mchip"
                        style={{ borderColor: l.cor, color: l.cor }}>
                        {l.nome}{varias && ` ${brlCurto(x.gasto)}`}
                      </span>
                    ) : (
                      <span key={i} className="mchip alerta">
                        sem loja{varias && ` ${brlCurto(x.gasto)}`}
                      </span>
                    );
                  })
                )}
                <span className="dim mconta">{c.conta}</span>
              </div>
              <div className="mcamplin">
                <span>gasto <b>{brlCurto(c.gasto)}</b></span>
                <span>valor <b>{brlCurto(c.valor_compras)}</b></span>
                <span className={roas >= 1.8 ? 'up' : roas > 0 ? 'dn' : 'dim'}>
                  roas <b>{roas > 0 ? num(roas) : '—'}</b>
                </span>
                <span className="dim">cpa {c.compras > 0 ? brl(cpa) : '—'}</span>
              </div>
            </div>
          );
        })
      )}

      <div className="mrodape">
        Estas métricas são da <b>Meta</b>. O faturamento que fecha o lucro é o do Shopify,
        na Visão Geral.
      </div>
    </>
  );
}

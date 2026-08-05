import { chip, brlCurto } from '@/lib/format';
import type { Loja } from '@/lib/tipos';

export function Chip({ loja }: { loja?: Loja | null }) {
  if (!loja) return <span className="dim">—</span>;
  return <span className="tag" style={chip(loja.cor)}>{loja.nome}</span>;
}

export function Kpi({
  label, valor, detalhe, cor, hero, negativo,
}: {
  label: string; valor: string; detalhe?: string;
  cor?: 'up' | 'dn'; hero?: boolean; negativo?: boolean;
}) {
  return (
    <div className={'k' + (hero ? ' hero' : '') + (hero && negativo ? ' neg' : '')}>
      <div className="lb">{label}</div>
      <div className="vl">{valor}</div>
      {detalhe && <div className={'dt ' + (cor ?? '')}>{detalhe}</div>}
    </div>
  );
}

export function Vazio({ children }: { children: React.ReactNode }) {
  return <div className="vazio">{children}</div>;
}

/** gráfico de barras empilhadas, sem dependência externa */
export function Barras({
  colunas, series, altura = 180, eixo,
}: {
  colunas: { rotulo: string; valores: number[]; titulo?: string }[];
  series: { nome: string; cor: string }[];
  altura?: number;
  eixo?: string[];
}) {
  const max = Math.max(1, ...colunas.map((c) => c.valores.reduce((a, b) => a + b, 0)));
  return (
    <>
      <div className="lgd">
        {series.map((s) => (
          <span key={s.nome}><i style={{ borderColor: s.cor }} />{s.nome}</span>
        ))}
      </div>
      <div className="plot" style={{ height: altura }}>
        <div className="ax">
          {(eixo ?? [4, 3, 2, 1, 0].map((i) =>
            // o eixo segue o seletor de moeda, igual ao resto do painel
            brlCurto((max * i) / 4)
          )).map((t, i) => <span key={i}>{t}</span>)}
        </div>
        <div className="bars">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="gl" style={{ bottom: `${i * 25}%` }} />
          ))}
          {colunas.map((c, i) => {
            const total = c.valores.reduce((a, b) => a + b, 0);
            return (
              <div className="col" key={i} title={c.titulo ?? c.rotulo}>
                <div className="stk" style={{ height: `${Math.max((total / max) * 100, 1)}%` }}>
                  {total === 0 ? (
                    <div style={{ height: '100%', background: '#2a3140' }} />
                  ) : (
                    c.valores.map((v, j) =>
                      v > 0 ? (
                        <div key={j} style={{ height: `${(v / total) * 100}%`, background: series[j].cor }} />
                      ) : null
                    )
                  )}
                </div>
                <div className="hl">{c.rotulo}</div>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

/**
 * Barras agrupadas: uma barra por loja DENTRO de cada dia, lado a lado.
 *
 * O empilhado escondia o que importa. Com quatro lojas na mesma coluna você vê
 * o total do dia, mas não consegue comparar loja com loja nem ver quem está no
 * vermelho — e prejuízo empilhado simplesmente não existe.
 *
 * Aqui cada loja tem a sua barra, o eixo passa pelo zero quando alguém perde
 * dinheiro, e período longo rola para o lado em vez de espremer tudo.
 */
export function BarrasAgrupadas({
  colunas, series, altura = 200, larguraMinimaDoDia = 46,
}: {
  colunas: { rotulo: string; valores: number[]; titulo?: string }[];
  series: { nome: string; cor: string }[];
  altura?: number;
  larguraMinimaDoDia?: number;
}) {
  const todos = colunas.flatMap((c) => c.valores);
  const maxPos = Math.max(0, ...todos);
  const minNeg = Math.min(0, ...todos);
  const amplitude = Math.max(1, maxPos - minNeg);

  // fração da altura que fica acima do zero
  const acima = maxPos / amplitude;
  const temNegativo = minNeg < 0;

  const larguraDoDia = Math.max(
    larguraMinimaDoDia,
    series.length * 13 + 10
  );

  return (
    <>
      <div className="lgd">
        {series.map((s) => (
          <span key={s.nome}><i style={{ borderColor: s.cor }} />{s.nome}</span>
        ))}
      </div>

      <div className="plot" style={{ height: altura }}>
        <div className="ax">
          {[1, 0.75, 0.5, 0.25, 0].map((f, i) => (
            <span key={i}>{brlCurto(minNeg + amplitude * f)}</span>
          ))}
        </div>

        <div className="rolagem">
          <div className="bars ag"
            style={{ minWidth: colunas.length * larguraDoDia }}>
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="gl" style={{ bottom: `${i * 25}%` }} />
            ))}
            {temNegativo && (
              <div className="zero" style={{ bottom: `${acima * 100}%` }} />
            )}

            {colunas.map((c, i) => (
              <div className="dia" key={i} title={c.titulo ?? c.rotulo}
                style={{ minWidth: larguraDoDia }}>
                <div className="grupo">
                  {c.valores.map((v, j) => {
                    const h = (Math.abs(v) / amplitude) * 100;
                    return (
                      <div key={j} className="bcol">
                        <div
                          className={'b' + (v < 0 ? ' neg' : '')}
                          style={{
                            background: series[j].cor,
                            height: `${Math.max(h, v === 0 ? 0 : 1.2)}%`,
                            bottom: v < 0 ? undefined : `${acima * 100}%`,
                            top: v < 0 ? `${(1 - acima) * 100}%` : undefined,
                          }}
                          title={`${series[j].nome} · ${c.rotulo} · ${brlCurto(v)}`}
                        />
                      </div>
                    );
                  })}
                </div>
                <div className="hl">{c.rotulo}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {colunas.length * larguraDoDia > 560 && (
        <div className="dim" style={{ fontSize: 10.5, marginTop: 6 }}>
          Arraste para o lado para ver o resto do período.
        </div>
      )}
    </>
  );
}

/** rosca de distribuição de custos */
export function Rosca({
  fatias, centro,
}: {
  fatias: { nome: string; valor: number; cor: string }[];
  centro: { titulo: string; valor: string; rodape: string };
}) {
  const total = fatias.reduce((a, f) => a + f.valor, 0) || 1;
  const C = 2 * Math.PI * 70;
  let acumulado = 0;
  return (
    <svg width={176} height={176} viewBox="0 0 180 180" role="img" aria-label={centro.titulo}>
      <g transform="rotate(-90 90 90)" fill="none" strokeWidth={25}>
        <circle cx={90} cy={90} r={70} stroke="#1b2029" />
        {fatias.map((f, i) => {
          const len = (f.valor / total) * C;
          const off = -acumulado;
          acumulado += len;
          return (
            <circle key={i} cx={90} cy={90} r={70} stroke={f.cor}
              strokeDasharray={`${len} ${C - len}`} strokeDashoffset={off} />
          );
        })}
      </g>
      <text x={90} y={82} textAnchor="middle" fill="#868f9e" fontSize={11.5}>{centro.titulo}</text>
      <text x={90} y={99} textAnchor="middle" fill="#e8eaed" fontSize={14} fontWeight={700}>{centro.valor}</text>
      <text x={90} y={116} textAnchor="middle" fill="#22c55e" fontSize={11.5}>{centro.rodape}</text>
    </svg>
  );
}

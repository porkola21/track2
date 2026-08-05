import {
  resolverPeriodo, periodoAnterior, getResultado, getLojas,
  getGastoPorConta, getCogsPorProduto, getProdutos, getNaoAtribuidos,
  getFaturamentoPorHora,
} from '@/lib/queries';
import { somar } from '@/lib/tipos';
import { brl, brlCurto, pct, num, delta, dia } from '@/lib/format';
import { Kpi, Barras, BarrasAgrupadas, Rosca, Chip, Vazio } from '@/components/Ui';

export const dynamic = 'force-dynamic';

export default async function VisaoGeral({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const pAnt = periodoAnterior(p);
  const lojaId = sp.loja || undefined;

  const [linhas, linhasAnt, lojas, gastoConta, cogs, produtos, naoAtrib, horas] =
    await Promise.all([
      getResultado(p, lojaId, sp.m),
      getResultado(pAnt, lojaId, sp.m),
      getLojas(),
      getGastoPorConta(p),
      getCogsPorProduto(p, lojaId),
      getProdutos(),
      getNaoAtribuidos(),
      getFaturamentoPorHora(new Date().toISOString().slice(0, 10), lojaId),
    ]);

  const t = somar(linhas);
  const tA = somar(linhasAnt);
  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));

  if (linhas.length === 0) {
    return (
      <Vazio>
        Nenhum dado em <b>{p.rotulo.toLowerCase()}</b>.<br />
        Vá em <b>Lançamentos</b> para registrar o primeiro dia, ou conecte a Meta e o
        Shopify em <b>Configurações</b>.
      </Vazio>
    );
  }

  const dias = [...new Set(linhas.map((r) => r.dia))].sort();
  const lojasComDado = lojas.filter((l) => linhas.some((r) => r.loja_id === l.id));

  /* ---- agrupa por marca ----
     Cool Flow 1, 2 e 3 são lojas separadas, com Shopify e custos próprios, mas
     são o mesmo negócio. Aqui somam numa linha só. Loja sem marca fica sozinha. */
  const marcaDe = (l: typeof lojas[number]) => l.marca?.trim() || l.nome;

  const grupos = new Map<string, { nome: string; cor: string; ids: Set<string>; partes: string[] }>();
  for (const l of lojasComDado) {
    const m = marcaDe(l);
    const g = grupos.get(m) ?? { nome: m, cor: l.cor, ids: new Set<string>(), partes: [] };
    g.ids.add(l.id);
    g.partes.push(l.nome);
    grupos.set(m, g);
  }
  const marcas = [...grupos.values()];

  /* ---- lucro por dia, uma barra por loja dentro de cada dia ----
     Antes era empilhado, e com quatro lojas na mesma coluna não dava para
     comparar loja com loja. Aqui o valor vai como está: prejuízo desce abaixo
     do zero em vez de ser cortado em Math.max(0, …) e sumir do gráfico. */
  const colunasDia = dias.map((d) => {
    const doDia = linhas.filter((r) => r.dia === d);
    const total = doDia.reduce((a, r) => a + r.lucro, 0);
    const valores = marcas.map((g) =>
      doDia.filter((r) => g.ids.has(r.loja_id)).reduce((a, r) => a + r.lucro, 0)
    );
    const detalhe = marcas
      .map((g, i) => `${g.nome} ${brl(valores[i])}`)
      .join(' · ');
    return {
      rotulo: dia(d),
      titulo: `${dia(d)} · total ${brl(total)}\n${detalhe}`,
      valores,
    };
  });

  /* ---- gráfico por hora ---- */
  const temHora = horas.some((h) => h.faturamento > 0);

  /* ---- rosca ---- */
  const fatias = [
    { nome: 'Marketing', valor: t.ads, cor: '#6366f1' },
    { nome: 'Produto', valor: t.custo_produto, cor: '#eab308' },
    { nome: 'Frete', valor: t.frete, cor: '#38bdf8' },
    { nome: 'Taxas gateway', valor: t.gateway, cor: '#c2703a' },
    { nome: 'Impostos', valor: t.imposto, cor: '#0ea5e9' },
    { nome: 'Reembolso', valor: t.reembolso, cor: '#db2777' },
    { nome: 'Chargeback', valor: t.chargeback, cor: '#ef4444' },
    { nome: 'Operacional', valor: t.operacional, cor: '#84cc16' },
    { nome: 'Lucro', valor: Math.max(0, t.lucro), cor: '#22c55e' },
  ];

  /* ---- ranking de produtos ---- */
  const mapaProd = new Map(produtos.map((x) => [x.id, x]));
  const ranking = [...cogs.entries()]
    .map(([id, v]) => ({
      nome: mapaProd.get(id)?.nome ?? 'Produto removido',
      loja: mapaLoja.get(v.loja_id),
      unidades: v.unidades, custo: v.custo,
    }))
    .sort((a, b) => b.unidades - a.unidades)
    .slice(0, 6);

  /* ---- lucro por marca ---- */
  const porLoja = marcas.map((g) => {
    const s = somar(linhas.filter((r) => g.ids.has(r.loja_id)));
    return {
      chave: g.nome, nome: g.nome, cor: g.cor,
      versoes: g.partes.length,      // quantas versões somaram nesta linha
      partes: g.partes.join(' + '),
      ...s,
    };
  }).sort((a, b) => b.lucro - a.lucro);

  const maxLucro = Math.max(1, ...porLoja.map((x) => Math.abs(x.lucro)));

  /* ---- gasto por conta ---- */
  const contas = new Map<string, { nome: string; gasto: number; arq: boolean; lojas: Set<string> }>();
  for (const g of gastoConta) {
    const c = contas.get(g.conta_id) ?? { nome: g.conta, gasto: 0, arq: !!g.arquivado_em, lojas: new Set<string>() };
    c.gasto += g.gasto; c.lojas.add(g.loja_id);
    contas.set(g.conta_id, c);
  }
  const naoAtribTotal = naoAtrib.reduce((a, x) => a + x.gasto, 0);

  const dLucro = delta(t.lucro, tA.lucro);
  const dFat = delta(t.faturamento, tA.faturamento);
  const dAds = delta(t.ads, tA.ads);
  const dCogs = delta(t.custo_produto, tA.custo_produto);
  const dMargem = t.margem - tA.margem;

  return (
    <>
      <div className="grid c5">
        <Kpi hero negativo={t.lucro < 0} label="LUCRO LÍQUIDO" valor={brlCurto(t.lucro)}
          detalhe={`${dLucro.txt} vs. período anterior`} />
        <Kpi label="Faturamento" valor={brlCurto(t.faturamento)} detalhe={dFat.txt} cor={dFat.bom ? 'up' : 'dn'} />
        <Kpi label="Gasto com Ads" valor={brlCurto(t.ads)} detalhe={dAds.txt} cor={dAds.bom ? 'dn' : 'up'} />
        <Kpi label="Custo de Produto" valor={brlCurto(t.custo_produto)} detalhe={dCogs.txt} cor={dCogs.bom ? 'dn' : 'up'} />
        <Kpi label="Margem" valor={pct(t.margem)} cor={dMargem >= 0 ? 'up' : 'dn'}
          detalhe={`${dMargem >= 0 ? '↗ +' : '↘ '}${num(dMargem, 1)}pp`} />
      </div>

      <div className="grid c5" style={{ marginTop: 10 }}>
        <Kpi label="ROAS" valor={num(t.roas)} detalhe={`meta: acima de 1,8`} />
        <Kpi label="Pedidos" valor={t.pedidos.toLocaleString('pt-BR')} detalhe={delta(t.pedidos, tA.pedidos).txt}
          cor={t.pedidos >= tA.pedidos ? 'up' : 'dn'} />
        <Kpi label="Ticket Médio" valor={brl(t.ticket)} />
        <Kpi label="CPA" valor={brl(t.cpa)} />
        <Kpi label="Frete + Gateway" valor={brlCurto(t.frete + t.gateway)}
          detalhe={`${pct(t.faturamento ? ((t.frete + t.gateway) / t.faturamento) * 100 : 0)} do faturamento`} />
      </div>

      <div className="two" style={{ marginTop: 12 }}>
        <div>
          {temHora && (
            <div className="card">
              <h3>Faturamento por hora</h3>
              <div className="sub">Hoje, em tempo real</div>
              <Barras
                series={[{ nome: 'Faturamento', cor: '#38bdf8' }]}
                colunas={horas.map((h) => ({
                  rotulo: `${h.hora}h`,
                  titulo: `${h.hora}h · ${brl(h.faturamento)} · ${h.pedidos} pedidos`,
                  valores: [h.faturamento],
                }))}
              />
            </div>
          )}

          <div className="card" style={{ marginTop: temHora ? 12 : 0 }}>
            <h3>Lucro por dia</h3>
            <div className="sub">
              Uma barra por {marcas.some((g) => g.partes.length > 1) ? 'marca' : 'loja'} em
              cada dia · {p.rotulo.toLowerCase()}
            </div>
            <BarrasAgrupadas
              series={marcas.map((g) => ({ nome: g.nome, cor: g.cor }))}
              colunas={colunasDia}
            />
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <h3 style={{ marginBottom: 14 }}>Distribuição de custos</h3>
            <div style={{ display: 'flex', alignItems: 'center', gap: 24, flexWrap: 'wrap' }}>
              <Rosca
                fatias={fatias}
                centro={{
                  titulo: 'Faturamento',
                  valor: brlCurto(t.faturamento),
                  rodape: `${pct(t.margem)} lucro`,
                }}
              />
              <div style={{
                display: 'grid', gridTemplateColumns: 'repeat(3,1fr)',
                gap: '13px 18px', flex: 1, minWidth: 250,
              }}>
                {fatias.map((f) => (
                  <div key={f.nome} style={{ display: 'flex', gap: 9 }}>
                    <span style={{
                      width: 13, height: 13, borderRadius: '50%',
                      border: `2.5px solid ${f.cor}`, marginTop: 2, flex: '0 0 auto',
                    }} />
                    <div>
                      <div style={{ fontSize: 12.5 }}>{f.nome}</div>
                      <div className="dim" style={{ fontSize: 11 }}>
                        {brlCurto(f.valor)} · {pct(t.faturamento ? (f.valor / t.faturamento) * 100 : 0)}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>

        <div>
          <div className="card">
            <h3 style={{ marginBottom: 6 }}>🏆 Ranking de produtos</h3>
            {ranking.length === 0 ? (
              <div className="dim" style={{ fontSize: 12, padding: '14px 0' }}>
                Sem venda registrada por produto no período.
              </div>
            ) : ranking.map((r, i) => (
              <div className="pr" key={i}>
                <div className="th2">{i + 1}</div>
                <div style={{ minWidth: 0 }}>
                  <div className="el" style={{ fontSize: 12 }}>{r.nome}</div>
                  <div style={{ fontSize: 11, marginTop: 2 }}>
                    <Chip loja={r.loja} /> <span className="dim">{r.unidades} vendidos</span>
                  </div>
                </div>
                <div className="pv">{brlCurto(r.custo)}<div className="dim" style={{ fontSize: 10 }}>de custo</div></div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <h3 style={{ marginBottom: 12 }}>Lucro por loja</h3>
            {porLoja.map((x, i) => (
              <div key={x.chave} style={{ marginTop: i ? 12 : 0 }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, gap: 8 }}>
                  <span>
                    <Chip loja={{ nome: x.nome, cor: x.cor } as any} />{' '}
                    <b className={x.lucro >= 0 ? 'up' : 'dn'}>{brlCurto(x.lucro)}</b>
                    {x.versoes > 1 && (
                      <span className="dim" style={{ fontSize: 10, marginLeft: 6 }}
                        title={x.partes}>
                        {x.versoes} versões
                      </span>
                    )}
                  </span>
                  <span className="dim">margem {pct(x.margem)}</span>
                </div>
                <div className="bar2">
                  <div style={{
                    width: `${(Math.abs(x.lucro) / maxLucro) * 100}%`, height: '100%',
                    background: x.lucro >= 0 ? x.cor : 'var(--rd)',
                  }} />
                </div>
              </div>
            ))}
          </div>

          <div className="card" style={{ marginTop: 12 }}>
            <h3 style={{ marginBottom: 8 }}>Gasto por conta</h3>
            {[...contas.entries()].sort((a, b) => b[1].gasto - a[1].gasto).map(([id, c]) => (
              <div className="mini" key={id}>
                <span className="el">
                  {c.nome} <span className="dim">· {c.lojas.size} loja(s)</span>{' '}
                  {c.arq && <span className="badge b-dead">arquivada</span>}
                </span>
                <b>{brlCurto(c.gasto)}</b>
              </div>
            ))}
            {naoAtribTotal > 0 && (
              <div className="mini" style={{ color: 'var(--yl)' }}>
                <span>⚠ Não identificado ({naoAtrib.length})</span>
                <b>{brlCurto(naoAtribTotal)}</b>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}

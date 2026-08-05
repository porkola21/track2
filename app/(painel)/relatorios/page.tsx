import { resolverPeriodo, periodoAnterior, getResultado, getLojas } from '@/lib/queries';
import { somar, type Totais } from '@/lib/tipos';
import { brl, brlCurto, pct, num, delta, dia } from '@/lib/format';
import { Barras, Vazio } from '@/components/Ui';

export const dynamic = 'force-dynamic';

function mesesAtras(n: number) {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - n);
  return d;
}

export default async function Relatorios({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const pAnt = periodoAnterior(p);
  const lojaId = sp.loja || undefined;

  // últimos 6 meses para o gráfico
  const de6 = mesesAtras(5).toISOString().slice(0, 10);
  const hojeISO = new Date().toISOString().slice(0, 10);

  const [linhas, linhasAnt, tudo, lojas] = await Promise.all([
    getResultado(p, lojaId, sp.m),
    getResultado(pAnt, lojaId, sp.m),
    getResultado({ de: de6, ate: hojeISO, rotulo: '6 meses' }, lojaId, sp.m),
    getLojas(),
  ]);

  if (tudo.length === 0) return <Vazio>Sem dados para comparar ainda.</Vazio>;

  const t = somar(linhas);
  const tA = somar(linhasAnt);

  /* ---- agrupa por mês ---- */
  const porMes = new Map<string, typeof linhas>();
  for (const r of tudo) {
    const m = r.dia.slice(0, 7);
    porMes.set(m, [...(porMes.get(m) ?? []), r]);
  }
  const meses = [...porMes.keys()].sort();
  const NOME_MES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

  const linhasComp: [string, keyof Totais, boolean, (v: number) => string][] = [
    ['Faturamento', 'faturamento', true, brlCurto],
    ['Gasto com ads', 'ads', false, brlCurto],
    ['Custo de produto', 'custo_produto', false, brlCurto],
    ['Frete', 'frete', false, brlCurto],
    ['Taxas de gateway', 'gateway', false, brlCurto],
    ['Chargeback + reembolso', 'chargeback', false, brlCurto],
    ['Lucro líquido', 'lucro', true, brlCurto],
    ['Pedidos', 'pedidos', true, (v) => v.toLocaleString('pt-BR')],
    ['Ticket médio', 'ticket', true, brl],
    ['CPA', 'cpa', false, brl],
    ['Margem', 'margem', true, (v) => pct(v)],
    ['ROAS', 'roas', true, (v) => num(v)],
  ];

  return (
    <>
      <div className="card scroll">
        <h3>Comparativo de períodos</h3>
        <div className="sub">{p.rotulo} contra o período imediatamente anterior, do mesmo tamanho</div>
        <table>
          <thead>
            <tr><th>Métrica</th><th>{p.rotulo}</th><th>Período anterior</th><th>Δ</th></tr>
          </thead>
          <tbody>
            {linhasComp.map(([rot, chave, maiorEhBom, fmt]) => {
              const a = Number(t[chave]);
              const b = Number(tA[chave]);
              const d = delta(a, b);
              const bom = maiorEhBom ? d.bom : !d.bom;
              return (
                <tr key={rot}>
                  <td className="l">{rot}</td>
                  <td>{fmt(a)}</td>
                  <td>{fmt(b)}</td>
                  <td className={b === 0 ? 'dim' : bom ? 'up' : 'dn'}>{d.txt}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card" style={{ marginTop: 12 }}>
        <h3>Lucro mês a mês</h3>
        <div className="sub">Últimos {meses.length} meses com movimento</div>
        <Barras
          altura={150}
          series={[{ nome: 'Lucro', cor: '#22c55e' }]}
          colunas={meses.map((m) => {
            const s = somar(porMes.get(m)!);
            return {
              rotulo: NOME_MES[Number(m.slice(5, 7)) - 1],
              titulo: `${m} · lucro ${brl(s.lucro)} · fat ${brl(s.faturamento)}`,
              valores: [Math.max(0, s.lucro)],
            };
          })}
        />
      </div>

      <div className="card scroll" style={{ marginTop: 12 }}>
        <h3>Resumo por mês</h3>
        <div className="sub">Todos os valores já com frete, gateway e ocorrências descontados</div>
        <table>
          <thead>
            <tr>
              <th>Mês</th><th>Faturamento</th><th>Ads</th><th>Custo prod.</th>
              <th>Frete+Gateway</th><th>Ocorrências</th><th>Lucro</th><th>Margem</th><th>ROAS</th>
            </tr>
          </thead>
          <tbody>
            {[...meses].reverse().map((m) => {
              const s = somar(porMes.get(m)!);
              return (
                <tr key={m}>
                  <td className="l">{NOME_MES[Number(m.slice(5, 7)) - 1]}/{m.slice(2, 4)}</td>
                  <td>{brlCurto(s.faturamento)}</td>
                  <td>{brlCurto(s.ads)}</td>
                  <td>{brlCurto(s.custo_produto)}</td>
                  <td>{brlCurto(s.frete + s.gateway)}</td>
                  <td className={s.chargeback + s.reembolso ? 'dn' : 'dim'}>
                    {brlCurto(s.chargeback + s.reembolso + s.operacional)}
                  </td>
                  <td className={s.lucro >= 0 ? 'up' : 'dn'}><b>{brlCurto(s.lucro)}</b></td>
                  <td>{pct(s.margem)}</td>
                  <td>{num(s.roas)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="card scroll" style={{ marginTop: 12 }}>
        <h3>Detalhe diário do período</h3>
        <div className="sub">Copie e cole direto numa planilha, se precisar</div>
        <table>
          <thead>
            <tr>
              <th>Dia</th><th className="l">Loja</th><th>Faturamento</th><th>Pedidos</th>
              <th>Ads</th><th>Custo prod.</th><th>Frete</th><th>Gateway</th>
              <th>Chargeback</th><th>Reembolso</th><th>Lucro</th>
            </tr>
          </thead>
          <tbody>
            {[...linhas].reverse().map((r) => (
              <tr key={r.dia + r.loja_id}>
                <td>{dia(r.dia)}</td>
                <td className="l">{lojas.find((l) => l.id === r.loja_id)?.nome ?? '—'}</td>
                <td>{brl(r.faturamento_bruto)}</td>
                <td>{r.pedidos}</td>
                <td>{brl(r.ads)}</td>
                <td>{brl(r.custo_produto)}</td>
                <td>{brl(r.frete)}</td>
                <td>{brl(r.taxa_gateway)}</td>
                <td>{brl(r.chargeback)}</td>
                <td>{brl(r.reembolso)}</td>
                <td className={r.lucro >= 0 ? 'up' : 'dn'}><b>{brl(r.lucro)}</b></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}

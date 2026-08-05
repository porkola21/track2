import {
  resolverPeriodo, getCaixa, getLancamentosCaixa, getResultado, getLojas,
} from '@/lib/queries';
import { somar } from '@/lib/tipos';
import { brl, brlCurto, daMoeda, pct, diaLongo, hoje } from '@/lib/format';
import { Kpi, Chip, Vazio } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { lancarCaixa } from '@/lib/actions';

export const dynamic = 'force-dynamic';

export default async function Financeiro({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const lojaId = sp.loja || undefined;

  const [caixa, linhas, lojas, historico] = await Promise.all([
    getCaixa(p), getResultado(p, lojaId, sp.m), getLojas(), getLancamentosCaixa(),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const filtrado = lojaId ? caixa.filter((c: any) => c.loja_id === lojaId) : caixa;

  // resultado da operação por loja, no período — tudo automático
  const porLoja = filtrado.map((c: any) => {
    const t = somar(linhas.filter((r) => r.loja_id === c.loja_id));
    return { ...c, ...t };
  }).sort((a: any, b: any) => b.lucro - a.lucro);

  const t = somar(linhas);
  const sacado = filtrado.reduce((a: number, c: any) => a + c.sacado_usd, 0);
  const retido = filtrado.reduce((a: number, c: any) => a + c.retido_usd, 0);

  return (
    <>
      <div style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 16, fontWeight: 650 }}>Financeiro</div>
        <div className="dim" style={{ fontSize: 11 }}>
          Resultado da operação e o dinheiro que realmente entrou · {p.rotulo.toLowerCase()}
        </div>
      </div>

      <div className="grid c5" style={{ marginBottom: 14 }}>
        <Kpi label="Faturado" valor={brlCurto(t.faturamento)} detalhe={p.rotulo.toLowerCase()} />
        <Kpi label="Gasto com ads" valor={brlCurto(t.ads)} />
        <Kpi label="Lucro" valor={brlCurto(t.lucro)} cor={t.lucro >= 0 ? 'up' : 'dn'}
          detalhe={`margem ${pct(t.margem)}`} />
        <Kpi label="Sacado" valor={brlCurto(sacado)} detalhe="caiu na conta no período" />
        <Kpi label="Retido" valor={brlCurto(retido)} cor={retido > 0 ? 'dn' : undefined}
          detalhe={retido > 0 ? 'preso na payments' : 'nada preso'} />
      </div>

      <div className="note">
        <b>Faturado, ads, custo e lucro são calculados</b> — saem do Shopify e da Meta, você
        não digita nada. <b>Sacado</b> e <b>retido</b> são seus: só você sabe quanto caiu na
        conta e quanto a payments segurou.
      </div>

      {/* ---------- por loja ---------- */}
      <div className="sect">Por loja</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Loja</th><th>Faturado</th><th>Ads</th><th>Custo prod.</th>
              <th>Frete+Gateway</th><th>Lucro</th><th>Margem</th>
              <th>Sacado</th><th>Retido</th><th className="l">Últ. lançamento</th>
            </tr>
          </thead>
          <tbody>
            {porLoja.map((c: any) => (
              <tr key={c.loja_id}>
                <td className="l">
                  <Chip loja={mapaLoja.get(c.loja_id)} />{' '}
                  {c.travado && <span className="badge b-warn">🔒</span>}
                </td>
                <td>{brlCurto(c.faturamento)}</td>
                <td>{brlCurto(c.ads)}</td>
                <td>{brlCurto(c.custo_produto)}</td>
                <td>{brlCurto(c.frete + c.gateway)}</td>
                <td className={c.lucro >= 0 ? 'up' : 'dn'}><b>{brlCurto(c.lucro)}</b></td>
                <td>{pct(c.margem)}</td>
                <td className={c.sacado ? 'up' : 'dim'}>{daMoeda(c.sacado, c.moeda)}</td>
                <td className={c.retido ? 'dn' : 'dim'}>{daMoeda(c.retido, c.moeda)}</td>
                <td className="l dim">
                  {c.ultimo_lancamento ? diaLongo(c.ultimo_lancamento) : 'nunca'}
                </td>
              </tr>
            ))}
            {porLoja.length === 0 && (
              <tr><td colSpan={10} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                Nenhuma loja cadastrada.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="note">
        <b>Sacado</b> é movimento: soma o que caiu dentro do período escolhido.{' '}
        <b>Retido</b> é estado: mostra o último valor que você lançou, independente do
        período, mais o saldo das lojas travadas em <b>Lojas</b>.
      </div>

      {/* ---------- lançar ---------- */}
      <div className="sect">Lançar</div>
      <div className="card">
        <div className="sub">
          Registre o que caiu na conta no dia. Se a loja caiu segurando saldo, informe
          quanto ficou preso.
        </div>
        <Form action={lancarCaixa} botao="Lançar">
          <div className="fr">
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => (
                  <option key={l.id} value={l.id}>{l.nome} · {l.moeda}</option>
                ))}
              </select>
            </Campo>
            <Campo label="Data">
              <input className="inp" name="dia" type="date" defaultValue={hoje()} required />
            </Campo>
            <Campo label="Sacado — caiu na conta">
              <input className="inp" name="sacado" inputMode="decimal" placeholder="0,00" />
            </Campo>
            <Campo label="Retido — preso na payments">
              <input className="inp" name="retido" inputMode="decimal" placeholder="0,00" />
            </Campo>
            <Campo label="Observação">
              <input className="inp" name="observacao" placeholder="opcional" />
            </Campo>
          </div>
        </Form>
        <div className="note">
          Preencha <b>na moeda da loja</b>. Lançar de novo no mesmo dia substitui aquele dia;
          em outro dia cria um lançamento novo e o anterior vira histórico.
        </div>
      </div>

      {/* ---------- histórico ---------- */}
      <div className="sect">Histórico de lançamentos</div>
      <div className="card scroll">
        {historico.length === 0 ? (
          <Vazio>Nenhum lançamento ainda.</Vazio>
        ) : (
          <table>
            <thead>
              <tr>
                <th className="l">Data</th><th className="l">Loja</th>
                <th>Sacado</th><th>Retido</th><th className="l">Observação</th>
              </tr>
            </thead>
            <tbody>
              {historico.map((h: any) => {
                const l = mapaLoja.get(h.loja_id);
                const m = l?.moeda ?? 'USD';
                return (
                  <tr key={h.id}>
                    <td className="l">{diaLongo(h.dia)}</td>
                    <td className="l"><Chip loja={l} /></td>
                    <td className={h.sacado ? 'up' : 'dim'}>{daMoeda(h.sacado, m)}</td>
                    <td className={h.retido ? 'dn' : 'dim'}>{daMoeda(h.retido, m)}</td>
                    <td className="l dim">{h.observacao ?? '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <div className="note">
        Nada é apagado. Cada lançamento fica com a sua data, então dá para olhar para trás e
        ver quanto a operação devolveu em dinheiro mês a mês, ao lado do lucro contábil.
      </div>
    </>
  );
}

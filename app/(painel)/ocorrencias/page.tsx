import { resolverPeriodo, getOcorrencias, getLojas, getResultado } from '@/lib/queries';
import { somar } from '@/lib/tipos';
import { brl, brlCurto, pct, diaLongo, hoje } from '@/lib/format';
import { Kpi, Chip } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { lancarOcorrencia } from '@/lib/actions';

export const dynamic = 'force-dynamic';

const ROTULO: Record<string, string> = {
  chargeback: 'Chargeback', reembolso: 'Reembolso',
  custo_operacional: 'Custo operacional', imposto: 'Imposto',
  ajuste_ads: 'Ajuste de ads', outro: 'Outro',
};

export default async function Ocorrencias({
  searchParams,
}: { searchParams: Promise<{ p?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const [ocor, lojas, linhas] = await Promise.all([
    getOcorrencias(p), getLojas(), getResultado(p, undefined, sp.m),
  ]);
  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const t = somar(linhas);

  const soma = (tipo: string) =>
    ocor.filter((o) => o.tipo === tipo).reduce((a, o) => a + o.valor, 0);
  const cb = soma('chargeback');
  const rb = soma('reembolso');
  const op = soma('custo_operacional');

  return (
    <>
      <div className="grid c4" style={{ marginBottom: 14 }}>
        <Kpi label="Chargebacks" valor={brlCurto(cb)}
          detalhe={`${ocor.filter((o) => o.tipo === 'chargeback').length} ocorrência(s)`} />
        <Kpi label="Reembolsos" valor={brlCurto(rb)}
          detalhe={`${ocor.filter((o) => o.tipo === 'reembolso').length} ocorrência(s)`} />
        <Kpi label="% do faturamento" valor={pct(t.faturamento ? ((cb + rb) / t.faturamento) * 100 : 0, 2)}
          cor={t.faturamento && (cb + rb) / t.faturamento < 0.01 ? 'up' : 'dn'}
          detalhe={t.faturamento && (cb + rb) / t.faturamento < 0.01 ? 'abaixo de 1%' : 'atenção'} />
        <Kpi label="Custos operacionais" valor={brlCurto(op)} detalhe={p.rotulo.toLowerCase()} />
      </div>

      <div className="card">
        <h3>Registrar ocorrência</h3>
        <div className="sub">
          Chargeback e reembolso entram <b>no dia em que caem</b>, não no dia da venda. O
          pedido original fica linkado só para rastreabilidade — o resultado daquele dia
          não é reescrito.
        </div>
        <Form action={lancarOcorrencia} botao="Lançar">
          <div className="fr">
            <Campo label="Tipo">
              <select className="inp" name="tipo" required defaultValue="chargeback">
                {Object.entries(ROTULO).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
              </select>
            </Campo>
            <Campo label="Data (dia em que caiu)">
              <input className="inp" name="dia" type="date" defaultValue={hoje()} required />
            </Campo>
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Valor">
              <input className="inp" name="valor" placeholder="197,00" required inputMode="decimal" />
            </Campo>
            <Campo label="Pedido original (opcional)">
              <input className="inp" name="pedido_ref" placeholder="#10432" />
            </Campo>
            <Campo label="Data da venda original (opcional)">
              <input className="inp" name="dia_pedido_original" type="date" />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Ocorrências no período</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Lançado em</th><th className="l">Tipo</th><th className="l">Loja</th>
              <th>Valor</th><th className="l">Pedido</th><th className="l">Venda original</th>
              <th className="l">Efeito</th>
            </tr>
          </thead>
          <tbody>
            {ocor.map((o) => (
              <tr key={o.id}>
                <td>{diaLongo(o.dia)}</td>
                <td className="l">{ROTULO[o.tipo] ?? o.tipo}</td>
                <td className="l"><Chip loja={mapaLoja.get(o.loja_id)} /></td>
                <td className="dn">{brl(o.valor)}</td>
                <td className="l dim">{o.pedido_ref ?? '—'}</td>
                <td className="l dim">{o.dia_pedido_original ? diaLongo(o.dia_pedido_original) : '—'}</td>
                <td className="l dim">abate o lucro de {diaLongo(o.dia)}</td>
              </tr>
            ))}
            {ocor.length === 0 && (
              <tr><td colSpan={7} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                Nenhuma ocorrência no período. Bom sinal.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

import {
  resolverPeriodo, getLojas, getContas, getResultado,
  getGastoPorConta, getVinculos, getDiasFechados,
} from '@/lib/queries';
import { brl, diaLongo, hoje } from '@/lib/format';
import { Chip } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { lancarDia, vincular, lancarGasto, encerrarVinculo } from '@/lib/actions';

export const dynamic = 'force-dynamic';

export default async function Lancar({
  searchParams,
}: { searchParams: Promise<{ p?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const [lojas, contas, linhas, gastos, vinculos, fechados] = await Promise.all([
    getLojas(), getContas(false), getResultado(p, undefined, sp.m), getGastoPorConta(p),
    getVinculos(), getDiasFechados(p),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const mapaConta = new Map(contas.map((c) => [c.id, c]));
  const vigentes = vinculos.filter((v) => !v.valido_ate);

  return (
    <>
      <div className="sect">Vincular loja a conta de anúncio</div>
      <div className="card">
        <div className="sub">
          É o seu <i>&quot;Loja 1 rodou na CA 3&quot;</i>. Uma loja pode ficar vinculada a
          várias contas ao mesmo tempo — vincular a uma nova <b>não encerra</b> as outras.
          Só o vínculo desta mesma loja com esta mesma conta é substituído. Para tirar uma
          loja de uma conta, use <b>Encerrar</b> na lista abaixo.
        </div>
        <Form action={vincular} botao="Vincular">
          <div className="fr">
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Conta de anúncio">
              <select className="inp" name="conta_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Padrão de nomenclatura">
              <input className="inp" name="padrao" placeholder="[LOJA1]%" />
            </Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} required />
            </Campo>
          </div>
        </Form>

        {vigentes.length > 0 && (
          <div style={{ marginTop: 16, borderTop: '1px solid var(--bd)', paddingTop: 12 }}>
            <div className="dim" style={{ fontSize: 10.5, textTransform: 'uppercase', letterSpacing: .8, marginBottom: 8, fontWeight: 700 }}>
              Vínculos vigentes
            </div>
            {vigentes.map((v) => (
              <div className="mini" key={v.id}>
                <span>
                  <Chip loja={mapaLoja.get(v.loja_id)} /> →{' '}
                  {mapaConta.get(v.conta_id)?.nome ?? '(conta arquivada)'}{' '}
                  {v.padrao_nome && <code>{v.padrao_nome}</code>}
                </span>
                <span className="dim" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  desde {diaLongo(v.valido_de)}
                  <Form action={encerrarVinculo} botao="Encerrar" variante="gh">
                    <input type="hidden" name="vinculo_id" value={v.id} />
                    <input className="inp" name="ate" type="date" defaultValue={hoje()}
                      style={{ width: 140, display: 'inline-block', marginRight: 6 }} />
                  </Form>
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="sect">Lançamento diário</div>
      <div className="card">
        <div className="sub">
          Custo de produto, frete e taxa de gateway <b>não são digitados aqui</b> — saem do
          cadastro do produto e da configuração da loja, na vigência do dia lançado.
        </div>
        <Form action={lancarDia} botao="Salvar lançamento">
          <div className="fr">
            <Campo label="Data">
              <input className="inp" name="dia" type="date" defaultValue={hoje()} required />
            </Campo>
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Faturamento">
              <input className="inp" name="faturamento" placeholder="4.120,00" required inputMode="decimal" />
            </Campo>
            <Campo label="Pedidos">
              <input className="inp" name="pedidos" placeholder="34" inputMode="numeric" />
            </Campo>
            <Campo label="Unidades">
              <input className="inp" name="unidades" placeholder="41" inputMode="numeric" />
            </Campo>
          </div>
          <div className="fr">
            <Campo label="Conta de anúncio">
              <select className="inp" name="conta_id" defaultValue="">
                <option value="">Não lançar gasto agora</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Gasto de ads dessa loja">
              <input className="inp" name="gasto" placeholder="2.240,00" inputMode="decimal" />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Gasto extra em outra conta</div>
      <div className="card">
        <div className="sub">
          Quando a mesma loja roda em mais de uma conta no mesmo dia, lance cada uma aqui.
        </div>
        <Form action={lancarGasto} botao="Lançar gasto">
          <div className="fr">
            <Campo label="Data">
              <input className="inp" name="dia" type="date" defaultValue={hoje()} required />
            </Campo>
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Conta de anúncio">
              <select className="inp" name="conta_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {contas.map((c) => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Gasto">
              <input className="inp" name="gasto" placeholder="1.740,00" required inputMode="decimal" />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Últimos lançamentos</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Data</th><th className="l">Loja</th><th className="l">Contas do dia</th>
              <th>Faturamento</th><th>Ads</th><th>Custo prod.</th><th>Lucro</th><th className="l">Estado</th>
            </tr>
          </thead>
          <tbody>
            {[...linhas].reverse().slice(0, 40).map((r) => {
              const cs = gastos.filter((g) => g.dia === r.dia && g.loja_id === r.loja_id);
              return (
                <tr key={r.dia + r.loja_id}>
                  <td>{diaLongo(r.dia)}</td>
                  <td className="l"><Chip loja={mapaLoja.get(r.loja_id)} /></td>
                  <td className="l dim">{cs.map((g) => g.conta).join(', ') || '—'}</td>
                  <td>{brl(r.faturamento_bruto)}</td>
                  <td>{brl(r.ads)}</td>
                  <td>{brl(r.custo_produto)}</td>
                  <td className={r.lucro >= 0 ? 'up' : 'dn'}><b>{brl(r.lucro)}</b></td>
                  <td className="l">
                    <span className={'badge ' + (fechados.has(r.dia) ? 'b-old' : 'b-ok')}>
                      {fechados.has(r.dia) ? '🔒 fechado' : '● aberto'}
                    </span>
                  </td>
                </tr>
              );
            })}
            {linhas.length === 0 && (
              <tr><td colSpan={8} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                Nenhum lançamento no período.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

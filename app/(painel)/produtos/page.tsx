import {
  resolverPeriodo, getCustosProduto, getCogsPorProduto, getLojas, getProdutos,
} from '@/lib/queries';
import { brl, brlCurto, diaLongo, hoje } from '@/lib/format';
import { Chip, Vazio } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { atualizarCusto, criarProduto, definirFaixas } from '@/lib/actions';

export const dynamic = 'force-dynamic';

export default async function Produtos({
  searchParams,
}: { searchParams: Promise<{ p?: string; m?: string; loja?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const lojaId = sp.loja || undefined;
  const [custos, cogs, lojas, produtos] = await Promise.all([
    getCustosProduto(), getCogsPorProduto(p, lojaId), getLojas(), getProdutos(),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const comCusto = new Set(custos.map((c) => c.produto_id));
  const semCusto = produtos.filter((x) => !comCusto.has(x.id));

  return (
    <>
      <div className="card scroll">
        <h3>Custo de produto — versionado por data</h3>
        <div className="sub">
          O casamento é pelo nome/SKU que vem do pedido. Atualizar o custo hoje abre uma nova
          vigência: o custo de ontem continua aplicado aos pedidos de ontem, para sempre.
        </div>
        {custos.length === 0 ? (
          <Vazio>Nenhum produto com custo cadastrado ainda.</Vazio>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Produto</th><th className="l">Loja</th><th className="l">Vigência</th>
                <th className="l">Faixa</th><th>Custo</th><th className="l">Cobrança</th>
                <th>Un. no período</th><th>Custo aplicado</th><th className="l">Status</th>
              </tr>
            </thead>
            <tbody>
              {custos.map((c) => {
                const vigente = !c.valido_ate;
                const uso = vigente ? cogs.get(c.produto_id) : undefined;
                return (
                  <tr key={c.id}>
                    <td className="l">{c.produto?.nome ?? '—'}</td>
                    <td className="l"><Chip loja={c.produto?.loja_id ? mapaLoja.get(c.produto.loja_id) : null} /></td>
                    <td className="l dim">
                      {diaLongo(c.valido_de)} → {c.valido_ate ? diaLongo(c.valido_ate) : 'em aberto'}
                    </td>
                    <td className="l dim">
                      {c.qtd_min ?? 1}{c.qtd_max ? ` a ${c.qtd_max}` : '+'} un
                    </td>
                    <td>{brl(c.custo_unitario)}</td>
                    <td className="l dim">
                      {c.por_unidade ? 'por unidade' : 'total da faixa'}
                    </td>
                    <td>{uso ? uso.unidades : <span className="dim">—</span>}</td>
                    <td>{uso ? brl(uso.custo) : <span className="dim">—</span>}</td>
                    <td className="l">
                      <span className={'badge ' + (vigente ? 'b-ok' : 'b-old')}>
                        {vigente ? '● vigente' : '🔒 congelado'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>

      {semCusto.length > 0 && (
        <div className="note w">
          ⚠ <b>{semCusto.length} produto(s) sem custo cadastrado:</b>{' '}
          {semCusto.slice(0, 6).map((x) =>
            `${x.loja_id ? mapaLoja.get(x.loja_id)?.nome ?? '?' : 'sem loja'} · ${x.nome}`
          ).join(' | ')}
          {semCusto.length > 6 && ` e mais ${semCusto.length - 6}`}.
          Enquanto não tiverem custo, o lucro dos dias em que venderem fica otimista.
          <br />
          <b>O mesmo produto em duas lojas são dois cadastros diferentes</b>, cada um com
          seu custo — por isso a loja aparece antes do nome nas listas acima.
        </div>
      )}

      <div className="sect">Faixas de custo por quantidade</div>
      <div className="card">
        <div className="sub">
          O custo pode não acompanhar a quantidade. Aqui você diz quanto custa cada faixa,
          e isso vale a partir da data escolhida — os dias anteriores mantêm as faixas antigas.
        </div>

        <div className="note">
          <b>Custo fixo em qualquer quantidade:</b> uma faixa só, de 1 até <i>em branco</i>,
          marcada como <i>total da faixa</i>.<br />
          <b>1 unidade = 8 e 2 ou mais = 14:</b> faixa 1 a 1 com 8, faixa 2 até
          <i> em branco</i> com 14, as duas como <i>total da faixa</i>.<br />
          <b>Custo por unidade:</b> uma faixa de 1 até <i>em branco</i>, marcada
          como <i>por unidade</i>.
        </div>

        <Form action={definirFaixas} botao="Abrir vigência com estas faixas">
          <div className="fr">
            <Campo label="Produto">
              <select className="inp" name="produto_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {produtos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.loja_id ? `[${mapaLoja.get(x.loja_id)?.nome ?? '?'}] ` : '[sem loja] '}
                    {x.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} required />
            </Campo>
          </div>

          {[1, 2, 3].map((i) => (
            <div className="fr" key={i}>
              <Campo label={`Faixa ${i} · de`}>
                <input className="inp" name={`min${i}`} inputMode="numeric"
                  defaultValue={i === 1 ? '1' : ''} placeholder={i === 2 ? '2' : ''} />
              </Campo>
              <Campo label="até (vazio = sem teto)">
                <input className="inp" name={`max${i}`} inputMode="numeric" placeholder="em branco" />
              </Campo>
              <Campo label="Custo">
                <input className="inp" name={`custo${i}`} inputMode="decimal"
                  placeholder={i === 1 ? '8,00' : 'deixe vazio se não usar'} />
              </Campo>
              <Campo label="Cobrança">
                <select className="inp" name={`modo${i}`} defaultValue="total">
                  <option value="total">Total da faixa</option>
                  <option value="unidade">Por unidade</option>
                </select>
              </Campo>
            </div>
          ))}
        </Form>

        <div className="note w">
          A <b>última faixa preenchida precisa ficar sem teto</b> (campo "até" em branco).
          Sem isso, um pedido com quantidade acima do teto ficaria sem custo nenhum e o
          lucro sairia inflado — por isso o sistema recusa.
        </div>
      </div>

      <div className="sect">Atualizar custo — caso simples</div>
      <div className="card">
        <div className="sub">
          Isto não edita nada. Encerra a vigência atual no dia anterior e abre uma nova a
          partir da data escolhida.
        </div>
        <Form action={atualizarCusto} botao="Abrir nova vigência">
          <div className="fr">
            <Campo label="Produto">
              <select className="inp" name="produto_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {produtos.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.loja_id ? `[${mapaLoja.get(x.loja_id)?.nome ?? '?'}] ` : '[sem loja] '}
                    {x.nome}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Novo custo unitário">
              <input className="inp" name="custo" placeholder="41,00" required inputMode="decimal" />
            </Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} required />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Cadastrar produto</div>
      <div className="card">
        <div className="sub">
          O nome precisa bater com o que vem do pedido no Shopify. O SKU, se preenchido, tem
          prioridade no casamento.
        </div>
        <Form action={criarProduto} botao="Cadastrar">
          <div className="fr">
            <Campo label="Nome do produto">
              <input className="inp" name="nome" required placeholder="Massageador Neck Pro" />
            </Campo>
            <Campo label="SKU (opcional)">
              <input className="inp" name="sku" placeholder="NECK-PRO-01" />
            </Campo>
            <Campo label="Loja">
              <select className="inp" name="loja_id" defaultValue="">
                <option value="">Sem loja fixa</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Custo inicial">
              <input className="inp" name="custo" placeholder="38,00" inputMode="decimal" />
            </Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} />
            </Campo>
          </div>
        </Form>
      </div>
    </>
  );
}

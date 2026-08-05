import {
  resolverPeriodo, getResultado, getLojas, getGastoPorConta, getVinculos, getContas,
  getRetencoes,
} from '@/lib/queries';
import { somar } from '@/lib/tipos';
import { brl, brlCurto, pct, num, diaLongo, hoje, naMoeda } from '@/lib/format';
import { Chip, Vazio } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { travarLoja, liberarRetencao, definirMarca, renomearLoja } from '@/lib/actions';

export const dynamic = 'force-dynamic';

export default async function Lojas({
  searchParams,
}: { searchParams: Promise<{ p?: string; loja?: string; m?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const [linhas, lojas, gastoConta, vinculos, contas, retencoes] = await Promise.all([
    getResultado(p, sp.loja || undefined, sp.m),
    getLojas(),
    getGastoPorConta(p),
    getVinculos(),
    getContas(),
    getRetencoes(),
  ]);

  const mapaConta = new Map(contas.map((c) => [c.id, c]));
  const usadas = lojas.filter((l) => linhas.some((r) => r.loja_id === l.id));

  const linhasLoja = usadas.map((l) => {
    const t = somar(linhas.filter((r) => r.loja_id === l.id));
    // contas em que essa loja rodou no período, com as datas do vínculo
    const cs = vinculos
      .filter((v) => v.loja_id === l.id && v.valido_de <= p.ate && (!v.valido_ate || v.valido_ate >= p.de))
      .map((v) => {
        const c = mapaConta.get(v.conta_id);
        const fim = v.valido_ate ? diaLongo(v.valido_ate).slice(0, 5) : 'hoje';
        return `${c?.nome ?? '—'} (${diaLongo(v.valido_de).slice(0, 5)}–${fim})${c?.arquivado_em ? ' ⚑' : ''}`;
      });
    return { loja: l, t, contas: cs };
  }).sort((a, b) => b.t.lucro - a.t.lucro);

  const tot = somar(linhas);

  return (
    <>
      {linhas.length === 0 && (
        <Vazio>
          Nenhum resultado em {p.rotulo.toLowerCase()}. As seções de saldo preso e
          agrupamento continuam disponíveis abaixo.
        </Vazio>
      )}

      <div className="card scroll">
        <h3>Resultado por loja</h3>
        <div className="sub">{p.rotulo} · {diaLongo(p.de)} a {diaLongo(p.ate)}</div>
        <table>
          <thead>
            <tr>
              <th>Loja</th><th>Faturamento</th><th>Ads</th><th>Custo prod.</th>
              <th>Frete</th><th>Gateway</th><th>Chargeback</th><th>Lucro</th>
              <th>Margem</th><th>ROAS</th><th className="l">Contas no período</th>
            </tr>
          </thead>
          <tbody>
            {linhasLoja.map(({ loja, t, contas: cs }) => (
              <tr key={loja.id}>
                <td className="l"><Chip loja={loja} /></td>
                <td>{brlCurto(t.faturamento)}</td>
                <td>{brlCurto(t.ads)}</td>
                <td>{brlCurto(t.custo_produto)}</td>
                <td>{brlCurto(t.frete)}</td>
                <td>{brlCurto(t.gateway)}</td>
                <td className={t.chargeback ? 'dn' : 'dim'}>{brlCurto(t.chargeback)}</td>
                <td className={t.lucro >= 0 ? 'up' : 'dn'}><b>{brlCurto(t.lucro)}</b></td>
                <td>{pct(t.margem)}</td>
                <td>{num(t.roas)}</td>
                <td className="l dim" style={{ whiteSpace: 'normal', maxWidth: 260 }}>
                  {cs.length ? cs.join(', ') : '—'}
                </td>
              </tr>
            ))}
            <tr className="tot">
              <td className="l">Total</td>
              <td>{brlCurto(tot.faturamento)}</td>
              <td>{brlCurto(tot.ads)}</td>
              <td>{brlCurto(tot.custo_produto)}</td>
              <td>{brlCurto(tot.frete)}</td>
              <td>{brlCurto(tot.gateway)}</td>
              <td className="dn">{brlCurto(tot.chargeback)}</td>
              <td className={tot.lucro >= 0 ? 'up' : 'dn'}>{brlCurto(tot.lucro)}</td>
              <td>{pct(tot.margem)}</td>
              <td>{num(tot.roas)}</td>
              <td className="l dim">{new Set(gastoConta.map((g) => g.conta_id)).size} contas</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="sect">Evolução diária</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Dia</th><th className="l">Loja</th><th>Faturamento</th><th>Ads</th>
              <th>Custo prod.</th><th>Frete</th><th>Gateway</th><th>Ocorrências</th><th>Lucro</th><th>Margem</th>
            </tr>
          </thead>
          <tbody>
            {[...linhas].reverse().map((r) => {
              const ocor = r.chargeback + r.reembolso + r.custo_operacional;
              const margem = r.faturamento_bruto ? (r.lucro / r.faturamento_bruto) * 100 : 0;
              return (
                <tr key={r.dia + r.loja_id}>
                  <td>{diaLongo(r.dia).slice(0, 5)}</td>
                  <td className="l"><Chip loja={lojas.find((l) => l.id === r.loja_id)} /></td>
                  <td>{brl(r.faturamento_bruto)}</td>
                  <td>{brl(r.ads)}</td>
                  <td>{brl(r.custo_produto)}</td>
                  <td>{brl(r.frete)}</td>
                  <td>{brl(r.taxa_gateway)}</td>
                  <td className={ocor ? 'dn' : 'dim'}>{ocor ? brl(ocor) : '—'}</td>
                  <td className={r.lucro >= 0 ? 'up' : 'dn'}><b>{brl(r.lucro)}</b></td>
                  <td>{pct(margem)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="note">
        Frete e gateway saem da configuração que estava vigente <b>em cada dia</b>. Alterar a
        taxa hoje não altera os dias passados. O <b>⚑</b> ao lado de uma conta indica que ela
        foi arquivada — o gasto dela continua computado nos dias em que rodou.
      </div>

      {/* ============ SALDO PRESO ============ */}
      <div className="sect">Saldo preso na payments</div>
      <div className="card scroll">
        <div className="sub">
          Isto é <b>tesouraria, não operação</b>. O faturamento desses dias já foi contado no
          lucro quando a venda aconteceu. Aqui você acompanha o dinheiro que ficou retido e
          quanto os chargebacks já comeram dele — nada disto entra na Visão Geral.
        </div>
        {retencoes.length === 0 ? (
          <Vazio>Nenhuma loja travada.</Vazio>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Loja</th><th className="l">Travou em</th><th className="l">Destrava em</th>
                <th>Saldo retido</th><th>Chargebacks</th><th>Saldo atual</th>
                <th className="l">Situação</th>
              </tr>
            </thead>
            <tbody>
              {retencoes.map((r: any) => (
                <tr key={r.id}>
                  <td className="l">{r.loja}</td>
                  <td className="l dim">{diaLongo(r.travada_em)}</td>
                  <td className="l dim">{r.destrava_em ? diaLongo(r.destrava_em) : '—'}</td>
                  <td>{naMoeda(r.saldo_retido, r.moeda)}</td>
                  <td className={r.consumido ? 'dn' : 'dim'}>
                    {r.consumido ? '−' + naMoeda(r.consumido, r.moeda) : '—'}
                  </td>
                  <td><b>{naMoeda(r.saldo_atual, r.moeda)}</b></td>
                  <td className="l">
                    {r.travada ? (
                      <span className="badge b-warn">
                        🔒 travada
                        {r.dias_para_destravar !== null && r.dias_para_destravar > 0
                          ? ` · faltam ${r.dias_para_destravar}d`
                          : r.dias_para_destravar !== null ? ' · prazo vencido' : ''}
                      </span>
                    ) : (
                      <span className="badge b-ok">
                        ● liberada {r.valor_liberado !== null ? naMoeda(r.valor_liberado, r.moeda) : ''}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {retencoes.some((r: any) => r.travada) && (
        <div className="note w">
          Os chargebacks que caírem enquanto a loja está travada <b>não aparecem no seu
          lucro</b>. Eles são prejuízo real, mas você escolheu tratá-los como assunto de
          tesouraria — este é o lugar de olhar para eles.
        </div>
      )}

      <div className="sect">Travar uma loja</div>
      <div className="card">
        <div className="sub">A payments caiu segurando saldo. Informe quanto ficou retido e quando destrava.</div>
        <Form action={travarLoja} botao="Travar loja">
          <div className="fr">
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
              </select>
            </Campo>
            <Campo label="Travou em">
              <input className="inp" name="travada_em" type="date" defaultValue={hoje()} required />
            </Campo>
            <Campo label="Destrava em (previsão)">
              <input className="inp" name="destrava_em" type="date" />
            </Campo>
            <Campo label="Saldo retido">
              <input className="inp" name="saldo_retido" inputMode="decimal" placeholder="3.000,00" />
            </Campo>
            <Campo label="Observação">
              <input className="inp" name="observacao" placeholder="payments X, 120 dias" />
            </Campo>
          </div>
        </Form>
      </div>

      {retencoes.some((r: any) => r.travada) && (
        <>
          <div className="sect">O dinheiro caiu</div>
          <div className="card">
            <div className="sub">Encerra a retenção. O período travado continua fora do consolidado.</div>
            <Form action={liberarRetencao} botao="Encerrar retenção">
              <div className="fr">
                <Campo label="Retenção">
                  <select className="inp" name="retencao_id" required defaultValue="">
                    <option value="" disabled>Escolha…</option>
                    {retencoes.filter((r: any) => r.travada).map((r: any) => (
                      <option key={r.id} value={r.id}>
                        {r.loja} · travou {diaLongo(r.travada_em)}
                      </option>
                    ))}
                  </select>
                </Campo>
                <Campo label="Caiu em">
                  <input className="inp" name="liberada_em" type="date" defaultValue={hoje()} required />
                </Campo>
                <Campo label="Quanto caiu de verdade">
                  <input className="inp" name="valor_liberado" inputMode="decimal" placeholder="2.400,00" />
                </Campo>
              </div>
            </Form>
          </div>
        </>
      )}

      {/* ============ IDENTIDADE ============ */}
      <div className="sect">Quem é quem</div>
      <div className="card scroll">
        <div className="sub">
          O sistema identifica cada loja pelo <b>domínio .myshopify.com</b>, que a Shopify
          garante único. O nome é só rótulo de tela e pode repetir — se você conectar duas
          Shopify com o mesmo nome, a segunda entra numerada e você renomeia aqui.
        </div>
        <table>
          <thead>
            <tr>
              <th>Loja</th><th className="l">Domínio (identidade)</th>
              <th className="l">Moeda</th><th className="l">Marca</th><th className="l">Renomear</th>
            </tr>
          </thead>
          <tbody>
            {lojas.map((l) => (
              <tr key={l.id}>
                <td className="l"><Chip loja={l} /></td>
                <td className="l dim">{l.shopify_dominio ?? 'sem Shopify'}</td>
                <td className="l dim">{l.moeda}</td>
                <td className="l dim">{l.marca ?? '—'}</td>
                <td className="l">
                  <Form action={renomearLoja} botao="Salvar" variante="gh">
                    <input type="hidden" name="loja_id" value={l.id} />
                    <input className="inp" name="nome" defaultValue={l.nome}
                      style={{ width: 180, display: 'inline-block', marginRight: 6 }} />
                  </Form>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* ============ MARCA ============ */}
      <div className="sect">Agrupar lojas da mesma operação</div>
      <div className="card">
        <div className="sub">
          Cool Flow 1, 2 e 3 são lojas separadas, com Shopify, produtos e custos próprios.
          Dando a mesma marca às três, elas somam como <b>uma linha</b> na Visão Geral e
          continuam separadas aqui.
        </div>
        <Form action={definirMarca} botao="Aplicar marca">
          <div className="fr">
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.nome}{l.marca ? ` · hoje em "${l.marca}"` : ''}
                  </option>
                ))}
              </select>
            </Campo>
            <Campo label="Marca (vazio remove o agrupamento)">
              <input className="inp" name="marca" placeholder="Cool Flow" />
            </Campo>
          </div>
        </Form>
      </div>
    </>
  );
}

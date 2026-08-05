import {
  resolverPeriodo, getVinculos, getLojas, getContas,
  getResultado, getGastoPorConta, getDiasFechados,
} from '@/lib/queries';
import { brl, pct, diaLongo } from '@/lib/format';
import { somar } from '@/lib/tipos';
import { Chip, Vazio } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { fecharDia } from '@/lib/actions';
import FiltroLoja from './FiltroLoja';

export const dynamic = 'force-dynamic';

export default async function Historico({
  searchParams,
}: { searchParams: Promise<{ p?: string; m?: string; hl?: string }> }) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);
  const [vinculos, lojas, contas, linhas, gastos, fechados] = await Promise.all([
    getVinculos(), getLojas(), getContas(), getResultado(p, undefined, sp.m),
    getGastoPorConta(p), getDiasFechados(p),
  ]);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const mapaConta = new Map(contas.map((c) => [c.id, c]));

  // uma loja por vez: com seis lojas, "todas" viram seis linhas por dia e não
  // dá para acompanhar a evolução de nenhuma
  const lojaEscolhida = sp.hl ? mapaLoja.get(sp.hl) : undefined;
  const umaLoja = !!lojaEscolhida;
  const visiveis = umaLoja ? linhas.filter((r) => r.loja_id === sp.hl) : linhas;
  const t = somar(visiveis);

  /* ---- linha do tempo dentro do período ---- */
  const inicio = new Date(p.de + 'T12:00:00Z').getTime();
  const fim = new Date(p.ate + 'T12:00:00Z').getTime();
  const span = Math.max(1, (fim - inicio) / 86400000 + 1);
  const posicao = (d: string) =>
    ((new Date(d + 'T12:00:00Z').getTime() - inicio) / 86400000 / span) * 100;

  const noPeriodo = vinculos.filter(
    (v) => v.valido_de <= p.ate && (!v.valido_ate || v.valido_ate >= p.de)
  );
  const lojasComVinculo = lojas.filter((l) => noPeriodo.some((v) => v.loja_id === l.id));

  return (
    <>
      <div className="card">
        <h3>Linha do tempo dos vínculos</h3>
        <div className="sub">
          {diaLongo(p.de)} a {diaLongo(p.ate)} · cada faixa é um vínculo com data de início e
          fim. O gasto de cada dia consulta o vínculo que estava valendo naquele dia.
        </div>

        {lojasComVinculo.length === 0 ? (
          <Vazio>Nenhum vínculo no período.</Vazio>
        ) : (
          <div className="tl">
            {lojasComVinculo.map((l) => (
              <div key={l.id} style={{ display: 'contents' }}>
                <div style={{ textAlign: 'right' }}><Chip loja={l} /></div>
                <div className="track">
                  {noPeriodo.filter((v) => v.loja_id === l.id).map((v) => {
                    const c = mapaConta.get(v.conta_id);
                    const de = v.valido_de < p.de ? p.de : v.valido_de;
                    const ate = !v.valido_ate || v.valido_ate > p.ate ? p.ate : v.valido_ate;
                    const morta = !!c?.arquivado_em;
                    return (
                      <div
                        key={v.id}
                        className={'seg' + (morta ? ' dead' : '')}
                        style={{
                          left: `${posicao(de)}%`,
                          width: `${Math.max(((new Date(ate + 'T12:00:00Z').getTime() - new Date(de + 'T12:00:00Z').getTime()) / 86400000 + 1) / span * 100, 4)}%`,
                          background: morta ? undefined : l.cor,
                        }}
                        title={`${c?.nome} · ${diaLongo(v.valido_de)} → ${v.valido_ate ? diaLongo(v.valido_ate) : 'hoje'}`}
                      >
                        {c?.nome ?? '—'}{morta ? ' ⚑' : ''}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
            <div />
            <div className="scale">
              {[0, 0.25, 0.5, 0.75, 1].map((f, i) => {
                const d = new Date(inicio + f * (span - 1) * 86400000);
                return (
                  <span key={i} style={{ left: `${f * 100}%` }}>
                    {diaLongo(d.toISOString().slice(0, 10)).slice(0, 5)}
                  </span>
                );
              })}
            </div>
          </div>
        )}

        <div className="note w">
          ⚑ marca conta arquivada. Ela sai de &quot;contas ativas&quot;, mas todo o gasto que
          fez continua no lucro dos dias em que rodou, para sempre. O banco bloqueia a
          exclusão física enquanto existir histórico apontando para ela.
        </div>
      </div>

      <div className="sect">Fechamento diário — cada dia é uma linha imutável</div>

      <FiltroLoja lojas={lojas.map((l) => ({ id: l.id, nome: l.nome, cor: l.cor }))} />

      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Dia</th>
              {!umaLoja && <th className="l">Loja</th>}
              <th className="l">Contas vigentes</th>
              <th>Faturamento</th><th>Ads</th><th>Custo prod.</th>
              <th title="Frete por pedido + taxa da Shopify Payments, pela configuração vigente naquele dia">
                Frete + gateway
              </th>
              <th title="Compra contestada pelo cliente no cartão. O dinheiro é retirado da sua conta e ainda leva multa da adquirente. Entra no dia em que a notificação chega.">
                Chargeback
              </th>
              <th title="Você devolveu o dinheiro por vontade própria: cliente pediu, produto extraviou. Sem multa e sem disputa.">
                Reembolso
              </th>
              <th title="O que você lançou à mão em Ocorrências: ferramenta, criativo, funcionário, imposto.">
                Outros custos
              </th>
              <th>Lucro</th><th className="l">Estado</th>
            </tr>
          </thead>
          <tbody>
            {/* total em cima: é o que você quer ver de cara, não depois de rolar */}
            {visiveis.length > 1 && (
              <tr className="totalfixo">
                <td><b>Total</b></td>
                {!umaLoja && <td />}
                <td className="l dim">
                  {diaLongo(p.de)} a {diaLongo(p.ate)} · {visiveis.length} linhas
                </td>
                <td><b>{brl(t.faturamento)}</b></td>
                <td><b>{brl(t.ads)}</b></td>
                <td><b>{brl(t.custo_produto)}</b></td>
                <td><b>{brl(t.frete + t.gateway)}</b></td>
                <td className={t.chargeback ? 'dn' : 'dim'}>
                  <b>{t.chargeback ? brl(t.chargeback) : '—'}</b>
                </td>
                <td className={t.reembolso ? 'dn' : 'dim'}>
                  <b>{t.reembolso ? brl(t.reembolso) : '—'}</b>
                </td>
                <td className={t.operacional ? 'dn' : 'dim'}>
                  <b>{t.operacional ? brl(t.operacional) : '—'}</b>
                </td>
                <td className={t.lucro >= 0 ? 'up' : 'dn'}><b>{brl(t.lucro)}</b></td>
                <td className="l dim">margem {pct(t.margem)}</td>
              </tr>
            )}

            {[...visiveis].reverse().map((r) => {
              const cs = gastos.filter((g) => g.dia === r.dia && g.loja_id === r.loja_id);
              const taxas = r.frete + r.taxa_gateway;
              const trancado = fechados.has(r.dia);
              return (
                <tr key={r.dia + r.loja_id}>
                  <td>{diaLongo(r.dia)}</td>
                  {!umaLoja && <td className="l"><Chip loja={mapaLoja.get(r.loja_id)} /></td>}
                  <td className="l dim">
                    {cs.map((g) => g.conta + (g.arquivado_em ? ' ⚑' : '')).join(', ') || '—'}
                  </td>
                  <td>{brl(r.faturamento_bruto)}</td>
                  <td>{brl(r.ads)}</td>
                  <td>{brl(r.custo_produto)}</td>
                  <td className={taxas ? '' : 'dim'}>{taxas ? brl(taxas) : '—'}</td>
                  <td className={r.chargeback ? 'dn' : 'dim'}>
                    {r.chargeback ? brl(r.chargeback) : '—'}
                  </td>
                  <td className={r.reembolso ? 'dn' : 'dim'}>
                    {r.reembolso ? brl(r.reembolso) : '—'}
                  </td>
                  <td className={r.custo_operacional ? 'dn' : 'dim'}>
                    {r.custo_operacional ? brl(r.custo_operacional) : '—'}
                  </td>
                  <td className={r.lucro >= 0 ? 'up' : 'dn'}><b>{brl(r.lucro)}</b></td>
                  <td className="l">
                    <span className={'badge ' + (trancado ? 'b-old' : 'b-ok')}>
                      {trancado ? '🔒 fechado' : '● dia aberto'}
                    </span>
                  </td>
                </tr>
              );
            })}

            {visiveis.length === 0 && (
              <tr><td colSpan={12} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                {lojaEscolhida
                  ? `Nenhum movimento de ${lojaEscolhida.nome} no período.`
                  : 'Nenhum dia no período.'}
              </td></tr>
            )}
          </tbody>
        </table>
      </div>

      <div className="note">
        <b>Chargeback</b> é o cliente contestando a compra no cartão: o banco puxa o dinheiro
        de volta à força, você ainda leva multa da adquirente e o saldo pode travar. Entra no
        dia em que a notificação chega, nunca no dia da venda original — é aí que o dinheiro
        sai da sua conta.
        <br />
        <b>Reembolso</b> é você devolvendo por vontade própria: cliente pediu, produto
        extraviou, atendimento resolveu. Mesmo efeito no caixa, causa diferente — e é por isso
        que ficam separados: chargeback alto é problema de operação, reembolso alto é problema
        de produto ou de entrega.
        <br />
        <b>Outros custos</b> é o que você lança à mão em Ocorrências: ferramenta, criativo,
        funcionário, imposto.
        <br />
        <b>Frete + gateway</b> vem da configuração da loja vigente naquele dia. Mudar a taxa
        hoje não reescreve ontem.
      </div>

      <div className="sect">Fechar um dia manualmente</div>
      <div className="card">
        <div className="sub">
          Depois de fechado, o dia rejeita alteração direta — só entra correção auditada.
          O fechamento automático roda às 3h10 da manhã para o dia anterior.
        </div>
        <Form action={fecharDia} botao="Fechar dia" variante="gh">
          <div className="fr" style={{ maxWidth: 260 }}>
            <Campo label="Dia">
              <input className="inp" name="dia" type="date" required />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="note">
        Se a Meta reprocessar um gasto retroativo, o sistema grava uma <b>linha de ajuste
        datada</b> em <code>log_ajuste</code> com motivo e valor — o número original continua
        visível. Você nunca perde a rastreabilidade de por que um dia mudou.
      </div>
    </>
  );
}

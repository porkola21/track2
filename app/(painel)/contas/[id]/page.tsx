import Link from 'next/link';
import { notFound } from 'next/navigation';
import { resolverPeriodo, getContas, getLojas } from '@/lib/queries';
import {
  getCampanhas, getConjuntos, getAnuncios, getConferencia,
} from '@/lib/queries-ads';
import { brl, brlCurto, daMoeda, daMoedaCurto, num, pct, SIMBOLO } from '@/lib/format';
import { Kpi, Chip, Vazio } from '@/components/Ui';
import LinhaAds from './LinhaAds';
import SyncEstrutura from './SyncEstrutura';

export const dynamic = 'force-dynamic';

export default async function ContaDetalhe({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ p?: string; m?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);

  const [contas, lojas] = await Promise.all([getContas(), getLojas()]);
  const conta = contas.find((c) => c.id === id);
  if (!conta) notFound();

  // As métricas já vêm convertidas dia a dia pela taxa congelada daquele dia,
  // então esta tela segue o seletor de moeda do topo, igual ao resto do painel.
  // O orçamento, que é um valor de hoje, é convertido pela cotação de hoje.
  const moeda = conta.moeda ?? 'USD';

  const campanhas = await getCampanhas(id, p);
  const conjuntos = await getConjuntos(campanhas.map((c) => c.id), p);
  const anuncios = await getAnuncios(conjuntos.map((c) => c.id), p);
  const conferencia = await getConferencia(id, p);

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const outrasContas = contas
    .filter((c) => !c.arquivado_em && c.conta_externa_id)
    .map((c) => ({ id: c.id, nome: c.nome }));

  const gasto = campanhas.reduce((a, c) => a + c.gasto, 0);
  const valorMeta = campanhas.reduce((a, c) => a + c.valor_compras, 0);
  const compras = campanhas.reduce((a, c) => a + c.compras, 0);
  const ativas = campanhas.filter((c) => c.status === 'ACTIVE').length;
  const orcTotal = campanhas
    .filter((c) => c.status === 'ACTIVE')
    .reduce((a, c) => a + (c.orcamento_diario ?? 0), 0);

  const semToken = !process.env.META_ACCESS_TOKEN;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 14, flexWrap: 'wrap' }}>
        <Link href="/contas" className="ctl">← Contas</Link>
        <div>
          <div style={{ fontSize: 16, fontWeight: 650 }}>{conta.nome}</div>
          <div className="dim" style={{ fontSize: 11 }}>
            {conta.conta_externa_id ?? 'sem ID externo'} · {moeda} · {p.rotulo.toLowerCase()}
          </div>
        </div>
        <div style={{ marginLeft: 'auto' }}><SyncEstrutura contaId={id} /></div>
      </div>

      {semToken && (
        <div className="note e">
          <b>Sem token da Meta.</b> Adicione <code>META_ACCESS_TOKEN</code> com a permissão{' '}
          <code>ads_management</code> nas variáveis da Vercel para ver e controlar campanhas.
        </div>
      )}

      <div className="grid c5" style={{ marginBottom: 14 }}>
        <Kpi label="Gasto" valor={brlCurto(gasto)} detalhe={p.rotulo.toLowerCase()} />
        <Kpi label="Valor de compra (Meta)" valor={brlCurto(valorMeta)}
          detalhe="atribuição do pixel" />
        <Kpi label="ROAS (Meta)" valor={gasto > 0 ? num(valorMeta / gasto) : '—'}
          cor={gasto > 0 && valorMeta / gasto >= 1.8 ? 'up' : 'dn'} />
        <Kpi label="Compras" valor={String(compras)}
          detalhe={compras > 0 ? `CPA ${brl(gasto / compras)}` : undefined} />
        <Kpi label="Campanhas ativas" valor={`${ativas} / ${campanhas.length}`}
          detalhe={orcTotal > 0 ? `orçamento ${brlCurto(orcTotal)}/dia` : undefined} />
      </div>

      <div className="note w">
        <b>Este ROAS é o da Meta</b>, com a janela de atribuição dela. Ele serve para decidir
        qual campanha escalar. O faturamento que fecha seu lucro é o do Shopify, na Visão
        Geral — os dois vão divergir, e está certo assim.
      </div>

      {Math.abs(conferencia.diferenca) > 0.5 && (
        <div className="note e">
          <b>As somas não fecham.</b> As campanhas somam {brl(conferencia.campanhas)} e o
          atribuído a lojas é {brl(conferencia.atribuido)} — diferença de{' '}
          <b>{brl(Math.abs(conferencia.diferenca))}</b>.{' '}
          {conferencia.diferenca > 0 ? (
            <>
              Sobrou gasto <b>sem loja</b>: provavelmente tem campanha fora do padrão de
              nomenclatura. Confira o vínculo em Lançamentos.
            </>
          ) : (
            <>
              O atribuído está <b>maior</b> que o das campanhas. Quase sempre isso quer dizer
              que a <b>estrutura está desatualizada</b>: o gasto por loja já foi puxado, mas
              a métrica por campanha ainda não. Clique em <b>Sincronizar estrutura</b> acima.
              Se persistir, pode ser gasto de campanha apagada na Meta — o histórico dela
              permanece, mas ela não aparece mais na lista.
            </>
          )}
        </div>
      )}

      <div className="sect">Campanhas · conjuntos · anúncios</div>

      {campanhas.length === 0 ? (
        <Vazio>
          Nenhuma campanha sincronizada.<br />
          Clique em <b>Sincronizar estrutura</b> acima para trazer da Meta.
        </Vazio>
      ) : (
        <div className="arvore">
          <div className="cab">
            <div>Nome</div>
            <div className="r">Gasto</div>
            <div className="r">Valor (Meta)</div>
            <div className="r">ROAS</div>
            <div className="r">CPA</div>
            <div className="r">Orçam.</div>
            <div className="r">Ações</div>
          </div>

          {campanhas.map((c) => {
            const cjs = conjuntos.filter((x) => x.pai_id === c.id);
            return (
              <LinhaAds
                key={c.id} item={c} nivel="campanha" indent={0}
                contas={outrasContas} contaAtual={id} moeda={moeda}
                filhos={cjs.length ? (
                  <>
                    {cjs.map((cj) => {
                      const ans = anuncios.filter((x) => x.pai_id === cj.id);
                      return (
                        <LinhaAds
                          key={cj.id} item={cj} nivel="conjunto" indent={1}
                          contas={outrasContas} contaAtual={id} moeda={moeda}
                          filhos={ans.length ? (
                            <>
                              {ans.map((an) => (
                                <LinhaAds
                                  key={an.id} item={an} nivel="anuncio" indent={2}
                                  contas={outrasContas} contaAtual={id} moeda={moeda}
                                />
                              ))}
                            </>
                          ) : undefined}
                        />
                      );
                    })}
                  </>
                ) : undefined}
              />
            );
          })}
        </div>
      )}

      {campanhas.some((c) => !c.loja_id) && (
        <div className="note w">
          <b>Campanhas sem loja identificada.</b> O gasto delas não entra no lucro de
          nenhuma loja até você resolver. Vá em <b>Lançamentos → Vincular loja a conta</b> e
          confira o padrão de nomenclatura.{' '}
          {campanhas.filter((c) => !c.loja_id).map((c) => c.nome).slice(0, 3).join(' · ')}
          <br />
          Mais rápido: vá em <b>Campanhas</b> no menu, filtre por{' '}
          <b>Sem loja identificada</b> e use o botão <b>⚲</b> em cada uma.
        </div>
      )}

      <div className="note">
        Métrica de <b>anúncio</b> fica guardada por 30 dias. Campanha e conjunto ficam para
        sempre. Objeto apagado na Meta some da lista mas o gasto histórico dele permanece.
      </div>
    </>
  );
}

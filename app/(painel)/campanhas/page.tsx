import Link from 'next/link';
import { resolverPeriodo, getContas, getLojas } from '@/lib/queries';
import { getCampanhasFiltradas } from '@/lib/queries-ads';
import { brl, brlCurto, num } from '@/lib/format';
import { Kpi, Chip, Vazio } from '@/components/Ui';
import FiltrosCampanha from './FiltrosCampanha';
import LinhaCampanha from './LinhaCampanha';
import BotaoNomenclatura from './BotaoNomenclatura';

export const dynamic = 'force-dynamic';

export default async function Campanhas({
  searchParams,
}: {
  searchParams: Promise<{
    p?: string; m?: string; q?: string; st?: string; l?: string; contas?: string;
  }>;
}) {
  const sp = await searchParams;
  const p = resolverPeriodo(sp.p);

  const [contas, lojas] = await Promise.all([getContas(false), getLojas()]);

  const nenhumaConta = sp.contas === 'nenhuma';
  const campanhas = nenhumaConta ? [] : await getCampanhasFiltradas(p, {
    contas: (sp.contas ?? '').split(',').filter(Boolean),
    status: sp.st,
    nome: sp.q,
    loja: sp.l === 'sem' ? undefined : sp.l,
    semLoja: sp.l === 'sem',
  });

  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));
  const contasSimples = contas
    .filter((c) => c.conta_externa_id)
    .map((c) => ({ id: c.id, nome: c.nome }));

  const ativas = campanhas.filter((c) => c.status === 'ACTIVE');
  const gastoUsd = campanhas.reduce((a, c) => a + c.gasto, 0);
  const compras = campanhas.reduce((a, c) => a + c.compras, 0);
  const valor = campanhas.reduce((a, c) => a + c.valor_compras, 0);
  const orcAtivas = ativas.reduce((a, c) => a + (c.orcamento_diario ?? 0), 0);
  const semLoja = campanhas.filter((c) => !c.loja_id).length;

  // gasto e valor já vêm em USD, convertidos pela taxa de cada dia, então
  // somar contas de moedas diferentes é seguro
  const fmt = brlCurto;

  return (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14, flexWrap: 'wrap' }}>
        <div>
          <div style={{ fontSize: 16, fontWeight: 650 }}>Campanhas</div>
          <div className="dim" style={{ fontSize: 11 }}>
            Todas as contas · {p.rotulo.toLowerCase()}
          </div>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <BotaoNomenclatura />
          <Link href="/contas" className="ctl">Ver por conta →</Link>
        </div>
      </div>

      <FiltrosCampanha contas={contas.filter((c) => c.conta_externa_id).map((c) => ({
        id: c.id, nome: c.nome, moeda: c.moeda,
      }))} lojas={lojas.map((l) => ({ id: l.id, nome: l.nome }))} />

      <div className="grid c5" style={{ marginBottom: 14 }}>
        <Kpi label="Campanhas" valor={`${ativas.length} / ${campanhas.length}`}
          detalhe="ativas / no filtro" />
        <Kpi label="Gasto" valor={fmt(gastoUsd)} detalhe={p.rotulo.toLowerCase()} />
        <Kpi label="Valor (Meta)" valor={fmt(valor)} detalhe="atribuição do pixel" />
        <Kpi label="ROAS (Meta)" valor={gastoUsd > 0 ? num(valor / gastoUsd) : '—'}
          cor={gastoUsd > 0 && valor / gastoUsd >= 1.8 ? 'up' : 'dn'}
          detalhe={compras > 0 ? `${compras} compras` : undefined} />
        <Kpi label="Orçamento ativo" valor={fmt(orcAtivas)} detalhe="por dia" />
      </div>

      {semLoja > 0 && (
        <div className="note w">
          <b>{semLoja} campanha(s) sem loja identificada.</b> O gasto delas não entra no
          lucro de nenhuma loja.
          <br />
          Use o botão <b>⚲</b> na linha da campanha: escolhe a loja e pronto. Vale para{' '}
          <b>todo o histórico</b> dela, passado e futuro — não é dia a dia.
        </div>
      )}

      {semLoja > 0 && (
        <div className="note">
          Ou deixe o nome resolver: escreva <b>{'{'}Icewisp{'}'}</b> em qualquer ponto do
          título no Facebook e a campanha entra sozinha na loja, já fixada, com o gasto
          inteiro dela — passado e futuro.
          <br />
          Pode ter outras chaves no nome ({'{'}Cbo 1-1-10{'}'}, {'{'}30/07{'}'}): o sistema
          lê todas e fica com a que casa com uma loja. Se duas lojas diferentes aparecerem
          no mesmo título, ele não escolhe — prefere deixar em branco a chutar.
          <br />
          O <b>⚲</b> continua mandando: campanha que você fixa à mão nunca é mexida pelo nome.
        </div>
      )}

      {campanhas.length === 0 ? (
        <Vazio>
          Nenhuma campanha com esses filtros.<br />
          Se acabou de conectar a conta, rode <b>Sincronizar estrutura</b> na página dela.
        </Vazio>
      ) : (
        <div className="arvore">
          <div className="cab" style={{ gridTemplateColumns: '1fr 130px 90px 90px 70px 90px 90px 110px' }}>
            <div>Campanha</div>
            <div className="l">Conta</div>
            <div className="l">Loja</div>
            <div className="r">Gasto</div>
            <div className="r">ROAS</div>
            <div className="r">CPA</div>
            <div className="r">Orçam.</div>
            <div className="r">Ações</div>
          </div>

          {campanhas.map((c) => (
            <LinhaCampanha
              key={c.id}
              item={c}
              conta={c.conta}
              moeda={c.moeda}
              lojas={Object.fromEntries(lojas.map((l) => [l.id, l]))}
              contas={contasSimples}
            />
          ))}
        </div>
      )}

      <div className="note">
        Estas métricas são da <b>Meta</b>, com a janela de atribuição dela — servem para
        decidir o que escalar. O faturamento que fecha seu lucro é o do Shopify, na Visão
        Geral. Os dois divergem, e está certo assim.
      </div>
    </>
  );
}

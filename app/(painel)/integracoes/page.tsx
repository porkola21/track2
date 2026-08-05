import { getLojas, getContas } from '@/lib/queries';
import { SIMBOLO } from '@/lib/format';
import { Chip, Vazio } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import { conectarShopify, reimportarShopify } from '@/lib/integracoes';
import ImportarMeta from './ImportarMeta';

export const dynamic = 'force-dynamic';

export default async function Integracoes() {
  const [lojas, contas] = await Promise.all([getLojas(), getContas()]);
  const conectadas = lojas.filter((l) => l.shopify_dominio);
  const temMetaToken = !!process.env.META_ACCESS_TOKEN;
  const contasMeta = contas.filter((c) => c.plataforma === 'meta' && !c.arquivado_em);

  return (
    <>
      {/* ============ SHOPIFY ============ */}
      <div className="sect">Shopify — pedidos em tempo real</div>

      <div className="card">
        <h3>Conectar uma loja</h3>
        <div className="sub">
          Cole o domínio e as credenciais do app. Eu descubro o nome, a moeda e o fuso
          da loja, crio o cadastro, registro os webhooks e importo o histórico — tudo
          de uma vez.
        </div>

        <Form action={conectarShopify} botao="Conectar loja">
          <div className="fr">
            <Campo label="Domínio .myshopify.com">
              <input className="inp" name="dominio" required placeholder="sualoja.myshopify.com" />
            </Campo>
            <Campo label="Client ID">
              <input className="inp" name="client_id" required
                placeholder="6a02efb3d5ef498006bd02575a755aeb" />
            </Campo>
            <Campo label="Chave secreta">
              <input className="inp" name="client_secret" required type="password"
                placeholder="cole aqui, não aparece na tela" />
            </Campo>
            <Campo label="Importar quantos dias">
              <select className="inp" name="dias" defaultValue="30">
                <option value="0">Nenhum, só daqui pra frente</option>
                <option value="7">7 dias</option>
                <option value="30">30 dias</option>
                <option value="60">60 dias</option>
              </select>
            </Campo>
          </div>
          <div className="fr">
            <Campo label="Frete por pedido">
              <input className="inp" name="frete" placeholder="12,00" inputMode="decimal" />
            </Campo>
            <Campo label="Gateway %">
              <input className="inp" name="gateway_pct" placeholder="4,99" inputMode="decimal" />
            </Campo>
            <Campo label="Gateway fixo">
              <input className="inp" name="gateway_fixo" placeholder="0,49" inputMode="decimal" />
            </Campo>
          </div>
        </Form>

        <div className="note">
          <b>Onde pegar as credenciais.</b> Em <i>dev.shopify.com/dashboard</i>: crie um app,
          em <i>Acesso à API</i> use os escopos <code>read_orders,read_products</code>,
          clique em <b>Lançar</b> e depois instale o app na loja. As credenciais ficam em{' '}
          <b>Configurações → Credenciais</b>: <b>ID do cliente</b> e <b>Chave secreta</b>.
        </div>
        <div className="note">
          A Shopify não entrega mais token permanente. Guardo suas credenciais e troco
          por um token de 24 horas, renovado sozinho antes de vencer — você não precisa
          fazer nada.
        </div>
        <div className="note w">
          Pedidos com mais de 60 dias exigem o escopo <code>read_all_orders</code>, que se
          pede ao suporte do Shopify. Por isso o limite de importação é 60 dias.
        </div>
      </div>

      <div className="sect">Lojas conectadas</div>
      <div className="card scroll">
        {conectadas.length === 0 ? (
          <Vazio>Nenhuma loja conectada ainda.</Vazio>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Loja</th><th className="l">Domínio</th><th className="l">Moeda</th>
                <th className="l">Fuso</th><th className="l">Webhooks</th><th className="l">Reimportar</th>
              </tr>
            </thead>
            <tbody>
              {conectadas.map((l) => (
                <tr key={l.id}>
                  <td className="l"><Chip loja={l} /></td>
                  <td className="l dim">{l.shopify_dominio}</td>
                  <td className="l">{SIMBOLO[l.moeda] ?? ''} {l.moeda}</td>
                  <td className="l dim">{l.fuso}</td>
                  <td className="l"><span className="badge b-ok">● ativos</span></td>
                  <td className="l">
                    <Form action={reimportarShopify} botao="Reimportar" variante="gh">
                      <input type="hidden" name="loja_id" value={l.id} />
                      <select name="dias" className="inp"
                        defaultValue="7"
                        style={{ width: 110, display: 'inline-block', marginRight: 8 }}>
                        <option value="1">1 dia</option>
                        <option value="7">7 dias</option>
                        <option value="30">30 dias</option>
                      </select>
                    </Form>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {conectadas.length > 0 && (
        <div className="note">
          Reimportar apaga e refaz os dias abertos da janela escolhida — serve para corrigir
          um dia que veio errado. <b>Dias já fechados são pulados</b>, o histórico congelado
          não é tocado.
        </div>
      )}

      {/* ============ META ============ */}
      <div className="sect">Meta — gasto das contas de anúncio</div>

      <div className="card">
        <h3>Importar contas de anúncio</h3>
        <div className="sub">
          Lê todas as contas que o seu token enxerga e cadastra as que ainda não existem.
        </div>

        {temMetaToken ? (
          <ImportarMeta />
        ) : (
          <div className="note e">
            <b>Falta o token da Meta.</b> Adicione <code>META_ACCESS_TOKEN</code> nas
            variáveis de ambiente da Vercel e faça o redeploy. Não precisa de App Review —
            o Standard Access cobre contas onde você é administrador.
          </div>
        )}

        <div className="note" style={{ marginTop: 12 }}>
          <b>Como gerar o token.</b> Em <i>developers.facebook.com</i>: crie um app do tipo
          Empresa, adicione o produto <b>Marketing API</b>, vá em <i>Marketing API →
          Ferramentas</i>, marque <code>ads_read</code> e <code>read_insights</code> e gere
          o token. Depois troque por um de longa duração no endpoint{' '}
          <code>oauth/access_token</code> com <code>grant_type=fb_exchange_token</code>.
        </div>
      </div>

      <div className="sect">Contas cadastradas</div>
      <div className="card scroll">
        {contasMeta.length === 0 ? (
          <Vazio>Nenhuma conta da Meta cadastrada.</Vazio>
        ) : (
          <table>
            <thead>
              <tr><th>Conta</th><th className="l">ID</th><th className="l">Moeda</th><th className="l">Status</th></tr>
            </thead>
            <tbody>
              {contasMeta.map((c) => (
                <tr key={c.id}>
                  <td className="l">{c.nome}</td>
                  <td className="l dim">{c.conta_externa_id ?? '—'}</td>
                  <td className="l">{SIMBOLO[c.moeda] ?? ''} {c.moeda}</td>
                  <td className="l">
                    {c.conta_externa_id
                      ? <span className="badge b-ok">● pronta para sincronizar</span>
                      : <span className="badge b-warn">sem ID, não sincroniza</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      <div className="note w">
        <b>Falta um passo depois de importar.</b> Vá em <b>Lançamentos → Vincular loja a
        conta</b> e diga quem roda onde. Sem vínculo, o gasto entra como
        &quot;não identificado&quot; — de propósito, para nunca ser atribuído à loja errada.
        Se a conta roda uma loja só, deixe o padrão de nomenclatura em branco.
      </div>
    </>
  );
}

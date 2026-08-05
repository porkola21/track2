import { getLojas, getContas } from '@/lib/queries';
import { supabaseServer } from '@/lib/supabase/server';
import { brl, pct, diaLongo, hoje, CORES } from '@/lib/format';
import { Chip } from '@/components/Ui';
import { Form, Campo } from '@/components/Form';
import {
  criarLoja, criarConta, arquivarConta, atualizarConfigLoja,
} from '@/lib/actions';
import Sair from './Sair';

export const dynamic = 'force-dynamic';

export default async function Config() {
  const sb = await supabaseServer();
  const [lojas, contas, cfgRes, user] = await Promise.all([
    getLojas(true), getContas(),
    sb.from('config_custo_loja').select('*').order('valido_de', { ascending: false }),
    sb.auth.getUser(),
  ]);
  const cfgs = (cfgRes.data ?? []) as any[];
  const mapaLoja = new Map(lojas.map((l) => [l.id, l]));

  return (
    <>
      <div className="sect">Lojas e custos vigentes</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr>
              <th>Loja</th><th className="l">Domínio Shopify</th><th>Frete/pedido</th>
              <th>Gateway %</th><th>Gateway fixo</th><th>Imposto %</th>
              <th className="l">Vigência</th><th className="l">Status</th>
            </tr>
          </thead>
          <tbody>
            {cfgs.map((c) => {
              const l = mapaLoja.get(c.loja_id);
              const vigente = !c.valido_ate;
              return (
                <tr key={c.id}>
                  <td className="l">{vigente ? <Chip loja={l} /> : <span className="dim">{l?.nome}</span>}</td>
                  <td className="l dim">{l?.shopify_dominio ?? '—'}</td>
                  <td className={vigente ? '' : 'dim'}>{brl(c.frete_por_pedido)}</td>
                  <td className={vigente ? '' : 'dim'}>{pct(c.gateway_pct, 2)}</td>
                  <td className={vigente ? '' : 'dim'}>{brl(c.gateway_fixo)}</td>
                  <td className={vigente ? '' : 'dim'}>{pct(c.imposto_pct, 2)}</td>
                  <td className="l dim">
                    {diaLongo(c.valido_de)} → {c.valido_ate ? diaLongo(c.valido_ate) : 'em aberto'}
                  </td>
                  <td className="l">
                    <span className={'badge ' + (vigente ? 'b-ok' : 'b-old')}>
                      {vigente ? '● vigente' : '🔒 encerrada'}
                    </span>
                  </td>
                </tr>
              );
            })}
            {cfgs.length === 0 && (
              <tr><td colSpan={8} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                Nenhuma loja cadastrada ainda.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="note">
        Alterar frete ou taxa <b>não edita a linha</b> — encerra a vigência atual e cria uma
        nova. As linhas cinzas continuam sendo aplicadas aos dias em que estavam valendo.
      </div>

      <div className="sect">Nova loja</div>
      <div className="card">
        <Form action={criarLoja} botao="Criar loja">
          <div className="fr">
            <Campo label="Nome"><input className="inp" name="nome" required placeholder="Loja 4" /></Campo>
            <Campo label="Cor">
              <select className="inp" name="cor" defaultValue={CORES[0]}>
                {CORES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
            </Campo>
            <Campo label="Domínio Shopify (opcional)">
              <input className="inp" name="shopify_dominio" placeholder="loja4.myshopify.com" />
            </Campo>
          </div>
          <div className="fr">
            <Campo label="Frete por pedido"><input className="inp" name="frete" placeholder="12,00" inputMode="decimal" /></Campo>
            <Campo label="Gateway %"><input className="inp" name="gateway_pct" placeholder="4,99" inputMode="decimal" /></Campo>
            <Campo label="Gateway fixo"><input className="inp" name="gateway_fixo" placeholder="0,49" inputMode="decimal" /></Campo>
            <Campo label="Imposto %"><input className="inp" name="imposto_pct" placeholder="0" inputMode="decimal" /></Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Atualizar custos de uma loja</div>
      <div className="card">
        <div className="sub">Abre uma nova vigência. Os dias passados mantêm as taxas antigas.</div>
        <Form action={atualizarConfigLoja} botao="Abrir nova vigência">
          <div className="fr">
            <Campo label="Loja">
              <select className="inp" name="loja_id" required defaultValue="">
                <option value="" disabled>Escolha…</option>
                {lojas.filter((l) => !l.arquivado_em).map((l) => (
                  <option key={l.id} value={l.id}>{l.nome}</option>
                ))}
              </select>
            </Campo>
            <Campo label="Frete por pedido"><input className="inp" name="frete" placeholder="12,00" inputMode="decimal" /></Campo>
            <Campo label="Gateway %"><input className="inp" name="gateway_pct" placeholder="4,99" inputMode="decimal" /></Campo>
            <Campo label="Gateway fixo"><input className="inp" name="gateway_fixo" placeholder="0,49" inputMode="decimal" /></Campo>
            <Campo label="Imposto %"><input className="inp" name="imposto_pct" placeholder="0" inputMode="decimal" /></Campo>
            <Campo label="Válido a partir de">
              <input className="inp" name="a_partir_de" type="date" defaultValue={hoje()} required />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Contas de anúncio</div>
      <div className="card scroll">
        <table>
          <thead>
            <tr><th>Conta</th><th className="l">Plataforma</th><th className="l">ID externo</th><th className="l">Status</th><th></th></tr>
          </thead>
          <tbody>
            {contas.map((c) => (
              <tr key={c.id}>
                <td className="l">{c.nome}</td>
                <td className="l dim">{c.plataforma}</td>
                <td className="l dim">{c.conta_externa_id ?? '—'}</td>
                <td className="l">
                  {c.arquivado_em
                    ? <span className="badge b-dead">arquivada · {c.motivo_arquivo ?? ''}</span>
                    : <span className="badge b-ok">● ativa</span>}
                </td>
                <td className="l">
                  {!c.arquivado_em && (
                    <Form action={arquivarConta} botao="Arquivar" variante="dg">
                      <input type="hidden" name="conta_id" value={c.id} />
                      <input type="hidden" name="motivo" value="arquivada manualmente" />
                    </Form>
                  )}
                </td>
              </tr>
            ))}
            {contas.length === 0 && (
              <tr><td colSpan={5} className="l dim" style={{ textAlign: 'center', padding: 22 }}>
                Nenhuma conta cadastrada.
              </td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="note">
        Arquivar não apaga nada. A conta some das telas de contas ativas e os vínculos
        vigentes dela são encerrados hoje, mas todo o gasto histórico continua no lucro dos
        dias em que ela rodou.
      </div>

      <div className="sect">Nova conta de anúncio</div>
      <div className="card">
        <Form action={criarConta} botao="Cadastrar conta">
          <div className="fr">
            <Campo label="Nome"><input className="inp" name="nome" required placeholder="CA 4 — Escala" /></Campo>
            <Campo label="Plataforma">
              <select className="inp" name="plataforma" defaultValue="meta">
                <option value="meta">Meta</option>
                <option value="google">Google</option>
                <option value="tiktok">TikTok</option>
                <option value="outro">Outro</option>
              </select>
            </Campo>
            <Campo label="ID da conta (act_...)">
              <input className="inp" name="conta_externa_id" placeholder="act_8829104" />
            </Campo>
          </div>
        </Form>
      </div>

      <div className="sect">Integrações</div>
      <div className="grid c3">
        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
            <div className="fb">f</div>
            <div><b>Meta Marketing API</b>
              <div className="dim" style={{ fontSize: 11 }}>Standard Access · sem App Review</div></div>
          </div>
          <div className="mini"><span>Token configurado</span>
            <b className={process.env.META_ACCESS_TOKEN ? 'up' : 'dn'}>
              {process.env.META_ACCESS_TOKEN ? '● sim' : '○ não'}
            </b></div>
          <div className="mini"><span>Contas Meta</span>
            <b>{contas.filter((c) => c.plataforma === 'meta' && c.conta_externa_id).length}</b></div>
          <div className="mini"><span>Sincronização</span><b>a cada 30 min</b></div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
            <div className="fb" style={{ background: '#95bf47' }}>S</div>
            <div><b>Shopify Admin API</b>
              <div className="dim" style={{ fontSize: 11 }}>App customizado por loja</div></div>
          </div>
          <div className="mini"><span>Lojas com domínio</span>
            <b>{lojas.filter((l) => l.shopify_dominio).length}</b></div>
          <div className="mini"><span>Webhook</span><b>orders/paid</b></div>
          <div className="mini"><span>Latência</span><b className="up">instantâneo</b></div>
        </div>

        <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 10 }}>
            <div className="fb" style={{ background: '#3ecf8e' }}>P</div>
            <div><b>Supabase</b>
              <div className="dim" style={{ fontSize: 11 }}>Postgres + Realtime</div></div>
          </div>
          <div className="mini"><span>Entrou como</span>
            <b className="el" style={{ maxWidth: 150 }}>{user.data.user?.email ?? '—'}</b></div>
          <div className="mini"><span>Acesso</span><b>só o dono (RLS)</b></div>
          <div className="mini"><span>Realtime</span><b className="up">● ativo</b></div>
          <div style={{ marginTop: 12 }}><Sair /></div>
        </div>
      </div>
    </>
  );
}

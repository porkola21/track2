'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

function Caixa() {
  const router = useRouter();
  const sp = useSearchParams();
  const erroUrl = sp.get('erro');

  const [modo, setModo] = useState<'senha' | 'link'>('senha');
  const [email, setEmail] = useState('');
  const [senha, setSenha] = useState('');
  const [estado, setEstado] = useState<'idle' | 'enviando' | 'enviado' | 'erro'>('idle');
  const [msg, setMsg] = useState('');

  async function entrarComSenha(e: React.FormEvent) {
    e.preventDefault();
    setEstado('enviando'); setMsg('');
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signInWithPassword({ email, password: senha });
    if (error) {
      setEstado('erro');
      setMsg(
        error.message.toLowerCase().includes('invalid login')
          ? 'Email ou senha incorretos.'
          : error.message
      );
      return;
    }
    router.push('/');
    router.refresh();
  }

  async function enviarLink(e: React.FormEvent) {
    e.preventDefault();
    setEstado('enviando'); setMsg('');
    const sb = supabaseBrowser();
    const { error } = await sb.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: `${location.origin}/auth/callback` },
    });
    if (error) {
      setEstado('erro');
      setMsg(
        error.message.toLowerCase().includes('rate limit')
          ? 'Limite de emails atingido (o Supabase permite 2 por hora). Use a senha.'
          : error.message
      );
      return;
    }
    setEstado('enviado');
  }

  const aba = (v: 'senha' | 'link', t: string) => (
    <button
      type="button"
      onClick={() => { setModo(v); setEstado('idle'); setMsg(''); }}
      style={{
        flex: 1, padding: '8px 0', fontSize: 12, fontWeight: 600, cursor: 'pointer',
        background: 'transparent', border: 'none', fontFamily: 'inherit',
        color: modo === v ? 'var(--tx)' : 'var(--mu)',
        borderBottom: `2px solid ${modo === v ? 'var(--ac)' : 'transparent'}`,
      }}
    >
      {t}
    </button>
  );

  return (
    <div className="loginBox">
      <div className="brand" style={{ borderBottom: 'none', paddingBottom: 4, marginBottom: 14 }}>
        <div className="blogo">TU</div>
        <div className="bname">Track Ultimate<small>PAINEL PRIVADO</small></div>
      </div>

      {erroUrl && estado === 'idle' && (
        <div className="note e" style={{ marginTop: 0, marginBottom: 14 }}>
          <b>O link não funcionou.</b><br />
          {erroUrl === '1'
            ? 'Peça um novo e abra no mesmo navegador. Cada link vale uma vez só.'
            : erroUrl}
        </div>
      )}

      <div style={{ display: 'flex', borderBottom: '1px solid var(--bd)', marginBottom: 16 }}>
        {aba('senha', 'Senha')}
        {aba('link', 'Link por email')}
      </div>

      {modo === 'senha' ? (
        <form onSubmit={entrarComSenha}>
          <label>Email</label>
          <input
            className="inp" type="email" required autoFocus autoComplete="username"
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com" style={{ marginBottom: 12 }}
          />
          <label>Senha</label>
          <input
            className="inp" type="password" required autoComplete="current-password"
            value={senha} onChange={(e) => setSenha(e.target.value)}
            placeholder="••••••••" style={{ marginBottom: 14 }}
          />
          <button className="btn" style={{ width: '100%' }} disabled={estado === 'enviando'}>
            {estado === 'enviando' ? 'Entrando…' : 'Entrar'}
          </button>
        </form>
      ) : estado === 'enviado' ? (
        <>
          <h3 style={{ marginBottom: 8 }}>Link enviado</h3>
          <p className="dim" style={{ fontSize: 12.5, lineHeight: 1.7 }}>
            Abra o email em <b style={{ color: 'var(--tx)' }}>{email}</b> e clique no link.
            Vale por 1 hora e só pode ser usado uma vez, no mesmo navegador.
          </p>
        </>
      ) : (
        <form onSubmit={enviarLink}>
          <p className="dim" style={{ fontSize: 11.5, lineHeight: 1.6, marginBottom: 14 }}>
            O Supabase envia no máximo 2 emails por hora. Para o dia a dia, use a senha.
          </p>
          <label>Email</label>
          <input
            className="inp" type="email" required
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="voce@email.com" style={{ marginBottom: 14 }}
          />
          <button className="btn" style={{ width: '100%' }} disabled={estado === 'enviando'}>
            {estado === 'enviando' ? 'Enviando…' : 'Receber link de acesso'}
          </button>
        </form>
      )}

      {estado === 'erro' && (
        <p style={{ color: 'var(--rd)', fontSize: 11.5, marginTop: 12, lineHeight: 1.6 }}>
          {msg}
        </p>
      )}

      <p className="dim" style={{ fontSize: 11, lineHeight: 1.6, marginTop: 16 }}>
        Painel de uso pessoal. Só o email do dono consegue ver os dados.
      </p>
    </div>
  );
}

export default function Login() {
  return (
    <div className="login">
      <Suspense fallback={<div className="loginBox">carregando…</div>}>
        <Caixa />
      </Suspense>
    </div>
  );
}

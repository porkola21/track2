import Sair from '@/app/(painel)/config/Sair';

export default function SemAcesso({ email }: { email?: string | null }) {
  return (
    <div className="login">
      <div className="loginBox">
        <div className="brand" style={{ borderBottom: 'none', paddingBottom: 4, marginBottom: 18 }}>
          <div className="blogo">TU</div>
          <div className="bname">Track Ultimate<small>PAINEL PRIVADO</small></div>
        </div>
        <h3 style={{ marginBottom: 8 }}>Sem acesso</h3>
        <p className="dim" style={{ fontSize: 12.5, lineHeight: 1.7, marginBottom: 16 }}>
          Você entrou como <b style={{ color: 'var(--tx)' }}>{email ?? '—'}</b>, que não é o
          email autorizado deste painel. Saia e entre com a conta correta.
        </p>
        <Sair />
      </div>
    </div>
  );
}

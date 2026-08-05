'use client';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';

type Conta = { id: string; nome: string; moeda: string };
type Loja = { id: string; nome: string };

export default function FiltrosCampanha({
  contas, lojas,
}: { contas: Conta[]; lojas: Loja[] }) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();

  const [nome, setNome] = useState(sp.get('q') ?? '');
  const [aberto, setAberto] = useState(false);

  const trocar = (chave: string, valor: string) => {
    const p = new URLSearchParams(sp.toString());
    if (valor) p.set(chave, valor); else p.delete(chave);
    router.push(`${path}?${p.toString()}`);
  };

  const bruto = sp.get('contas') ?? '';
  const nenhuma = bruto === 'nenhuma';
  const selecionadas = nenhuma ? [] : bruto.split(',').filter(Boolean);
  const todas = !nenhuma && selecionadas.length === 0;

  const marcada = (id: string) => todas || selecionadas.includes(id);

  const alternarConta = (id: string) => {
    const atual = new Set(todas ? contas.map((c) => c.id) : selecionadas);
    if (atual.has(id)) atual.delete(id); else atual.add(id);
    // vazio = sem filtro = todas; 'nenhuma' distingue de "não marquei nada"
    if (atual.size === contas.length) trocar('contas', '');
    else if (atual.size === 0) trocar('contas', 'nenhuma');
    else trocar('contas', [...atual].join(','));
  };

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="fr">
        <div>
          <label>Nome da campanha</label>
          <form onSubmit={(e) => { e.preventDefault(); trocar('q', nome); }}>
            <input className="inp" value={nome} placeholder="Filtrar por nome"
              onChange={(e) => setNome(e.target.value)}
              onBlur={() => trocar('q', nome)} />
          </form>
        </div>

        <div>
          <label>Status</label>
          <select className="inp" value={sp.get('st') ?? ''}
            onChange={(e) => trocar('st', e.target.value)}>
            <option value="">Qualquer</option>
            <option value="ACTIVE">Ativo</option>
            <option value="PAUSED">Pausado</option>
          </select>
        </div>

        <div>
          <label>Loja</label>
          <select className="inp" value={sp.get('l') ?? ''}
            onChange={(e) => trocar('l', e.target.value)}>
            <option value="">Qualquer</option>
            <option value="sem">⚠ Sem loja identificada</option>
            {lojas.map((l) => <option key={l.id} value={l.id}>{l.nome}</option>)}
          </select>
        </div>

        <div>
          <label>Conta de anúncio</label>
          <button type="button" className="inp" style={{ textAlign: 'left', cursor: 'pointer' }}
            onClick={() => setAberto(!aberto)}>
            {todas ? 'Todas' : nenhuma ? 'Nenhuma' : `${selecionadas.length} de ${contas.length}`} ▾
          </button>
        </div>
      </div>

      {aberto && (
        <div style={{
          marginTop: 10, maxHeight: 220, overflow: 'auto',
          border: '1px solid var(--bd)', borderRadius: 8, padding: 10,
        }}>
          <label style={{ display: 'block', marginBottom: 8, fontSize: 12 }}>
            <input type="checkbox" checked={todas}
              onChange={() => trocar('contas', todas ? 'nenhuma' : '')} />{' '}
            {todas ? 'Desmarcar todas' : 'Selecionar todas'}
          </label>
          {contas.map((c) => (
            <label key={c.id} style={{ display: 'block', fontSize: 12, padding: '3px 0' }}>
              <input type="checkbox" checked={marcada(c.id)}
                onChange={() => alternarConta(c.id)} />{' '}
              {c.nome} <span className="dim">· {c.moeda}</span>
            </label>
          ))}
        </div>
      )}

      <div className="note" style={{ marginTop: 10 }}>
        O <b>período</b> vem do seletor no topo da tela. Campanha sem gasto no período
        aparece zerada, não some — é assim que você vê o que está parado.
      </div>
    </div>
  );
}

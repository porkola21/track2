import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { sincronizarFinanceiro, sincronizarFinanceiroTodas } from '@/lib/financeiro';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Puxa saldo, repasses e movimentos do Shopify Payments. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');
  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  let lojaId: string | undefined;
  let dias = 60;
  try {
    const corpo = await req.json();
    if (corpo?.loja_id) lojaId = String(corpo.loja_id);
    if (corpo?.dias) dias = Number(corpo.dias);
  } catch { /* sem corpo, usa o padrão */ }

  try {
    return NextResponse.json(
      lojaId
        ? await sincronizarFinanceiro(lojaId, dias)
        : await sincronizarFinanceiroTodas(dias)
    );
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, erro: String(e?.message ?? e), sem_escopo: e?.name === 'SemEscopoPayments' },
      { status: 200 }   // 200 de propósito: o painel mostra a instrução, não um erro cru
    );
  }
}

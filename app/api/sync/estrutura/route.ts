import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { sincronizarEstrutura } from '@/lib/sync-estrutura';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');
  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  // sincroniza só a conta pedida — todas de uma vez estoura o tempo
  let contaId: string | undefined;
  try {
    const corpo = await req.json();
    contaId = corpo?.conta_id || undefined;
  } catch { /* sem corpo: sincroniza tudo, com limite */ }

  try {
    const r = await sincronizarEstrutura(
      contaId ? { contaId } : { maxContas: 3 }
    );
    return NextResponse.json(r);
  } catch (e: any) {
    return NextResponse.json(
      { ok: false, erro: String(e?.message ?? e) },
      { status: 500 }
    );
  }
}

import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { preencherCotacoes } from '@/lib/cambio';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Busca cotações sob demanda, do painel. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');
  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  let dias = 90;
  try {
    const corpo = await req.json();
    if (corpo?.dias) dias = Math.min(Math.max(Number(corpo.dias), 1), 365);
  } catch { /* usa o padrão */ }

  try {
    return NextResponse.json(await preencherCotacoes(dias));
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: String(e?.message ?? e) }, { status: 500 });
  }
}

import { NextResponse } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';
import { sincronizarMeta } from '@/lib/sync-meta';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Sincronização sob demanda, disparada de dentro do painel.
 * Autorização vem do banco (eh_dono), a mesma função usada no RLS.
 */
export async function POST(req: Request) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');

  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  // dias = quantos dias para trás. Padrão 2 (hoje e ontem).
  let dias = 2;
  try {
    const corpo = await req.json();
    if (corpo?.dias) dias = Number(corpo.dias);
  } catch { /* sem corpo, usa o padrão */ }

  return NextResponse.json(await sincronizarMeta(dias));
}

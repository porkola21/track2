import { NextResponse, type NextRequest } from 'next/server';
import { preencherCotacoes } from '@/lib/cambio';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Mantém as cotações em dia. Nunca sobrescreve as já gravadas. */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }
  try {
    return NextResponse.json(await preencherCotacoes(10));
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: String(e?.message ?? e) }, { status: 500 });
  }
}

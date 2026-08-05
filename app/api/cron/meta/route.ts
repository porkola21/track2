import { NextResponse, type NextRequest } from 'next/server';
import { sincronizarMeta } from '@/lib/sync-meta';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Cron diário (plano Hobby só permite 1x por dia). */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }
  return NextResponse.json(await sincronizarMeta());
}

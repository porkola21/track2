import { NextResponse, type NextRequest } from 'next/server';
import { sincronizarEstrutura } from '@/lib/sync-estrutura';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Cron diário da estrutura (Hobby só permite 1x/dia). O botão no painel cobre o resto. */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }
  // o cron não pode estourar o tempo: poucas contas por rodada
  return NextResponse.json(await sincronizarEstrutura({ dias: 3, maxContas: 3 }));
}

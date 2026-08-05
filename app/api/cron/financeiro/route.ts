import { NextResponse, type NextRequest } from 'next/server';
import { sincronizarFinanceiroTodas } from '@/lib/financeiro';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Mantém saldo, repasses e movimentos em dia, todo dia de manhã. */
export async function GET(req: NextRequest) {
  if (req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }
  try {
    return NextResponse.json(await sincronizarFinanceiroTodas(30));
  } catch (e: any) {
    return NextResponse.json({ ok: false, erro: String(e?.message ?? e) }, { status: 500 });
  }
}

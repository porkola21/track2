import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer, supabaseAdmin } from '@/lib/supabase/server';
import { enviarAviso } from '@/lib/push';

export const dynamic = 'force-dynamic';

/** Registra este aparelho para receber avisos. */
export async function POST(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');
  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  const corpo = await req.json().catch(() => null);
  const s = corpo?.inscricao;
  if (!s?.endpoint || !s?.keys?.p256dh || !s?.keys?.auth) {
    return NextResponse.json({ erro: 'inscrição inválida' }, { status: 400 });
  }

  const { error } = await supabaseAdmin().from('push_inscricao').upsert({
    endpoint: s.endpoint,
    p256dh: s.keys.p256dh,
    auth: s.keys.auth,
    aparelho: String(corpo?.aparelho ?? '').slice(0, 120) || null,
    falhas: 0,
  }, { onConflict: 'endpoint' });

  if (error) return NextResponse.json({ erro: error.message }, { status: 500 });

  // manda um aviso de teste na hora, para você confirmar que chegou
  if (corpo?.testar) {
    await enviarAviso({
      titulo: 'Track Ultimate',
      corpo: 'Pronto. Você vai receber aviso a cada venda.',
      tag: 'teste',
    });
  }

  return NextResponse.json({ ok: true });
}

/** Cancela os avisos neste aparelho. */
export async function DELETE(req: NextRequest) {
  const sb = await supabaseServer();
  const { data: dono } = await sb.rpc('eh_dono');
  if (dono !== true) {
    return NextResponse.json({ erro: 'não autorizado' }, { status: 401 });
  }

  const corpo = await req.json().catch(() => null);
  if (!corpo?.endpoint) {
    return NextResponse.json({ erro: 'sem endpoint' }, { status: 400 });
  }

  await supabaseAdmin().from('push_inscricao').delete().eq('endpoint', corpo.endpoint);
  return NextResponse.json({ ok: true });
}

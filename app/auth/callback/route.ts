import { NextResponse, type NextRequest } from 'next/server';
import { supabaseServer } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

/**
 * Aceita os dois formatos que o Supabase pode mandar:
 *  - ?code=...                      (fluxo PKCE)
 *  - ?token_hash=...&type=magiclink (fluxo de OTP por hash)
 * Em caso de falha, devolve o motivo REAL na querystring.
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);

  const code = searchParams.get('code');
  const tokenHash = searchParams.get('token_hash');
  const type = searchParams.get('type');

  // erro que o próprio Supabase já devolveu
  const erroSupabase =
    searchParams.get('error_description') ?? searchParams.get('error');
  if (erroSupabase) {
    return NextResponse.redirect(
      `${origin}/login?erro=${encodeURIComponent(erroSupabase)}`
    );
  }

  const sb = await supabaseServer();

  if (code) {
    const { error } = await sb.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}/`);
    return NextResponse.redirect(
      `${origin}/login?erro=${encodeURIComponent(error.message)}`
    );
  }

  if (tokenHash) {
    const { error } = await sb.auth.verifyOtp({
      token_hash: tokenHash,
      type: (type as any) ?? 'magiclink',
    });
    if (!error) return NextResponse.redirect(`${origin}/`);
    return NextResponse.redirect(
      `${origin}/login?erro=${encodeURIComponent(error.message)}`
    );
  }

  return NextResponse.redirect(
    `${origin}/login?erro=${encodeURIComponent(
      'O link não trouxe código de acesso. Confira as Redirect URLs no Supabase.'
    )}`
  );
}

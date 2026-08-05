import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

type CookieItem = { name: string; value: string; options?: CookieOptions };

const PUBLICAS = ['/login', '/auth/callback', '/api/webhooks', '/api/cron'];

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list: CookieItem[]) => {
          list.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          list.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    }
  );

  const { data: { user } } = await supabase.auth.getUser();
  const path = request.nextUrl.pathname;
  const publica = PUBLICAS.some((p) => path.startsWith(p));

  // O middleware só exige estar logado.
  // Quem é o dono é decidido no banco, pela função eh_dono() usada no RLS —
  // assim existe UM lugar só de verdade, sem risco de env e banco divergirem.
  if (!user && !publica) {
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    return NextResponse.redirect(url);
  }
  if (user && path === '/login') {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    return NextResponse.redirect(url);
  }

  // Moeda escolhida: no App Router o LAYOUT não recebe os parâmetros da URL,
  // só as páginas. Como a formatação é definida uma vez no layout, o ?m=BRL
  // nunca chegava lá e a tela ficava sempre em USD. Aqui o middleware, que vê a
  // URL inteira, copia a escolha para um cookie que o layout consegue ler.
  const m = request.nextUrl.searchParams.get('m');
  if (m && /^[A-Z]{3}$/.test(m)) {
    response.cookies.set('tu_moeda', m, {
      path: '/', sameSite: 'lax', maxAge: 60 * 60 * 24 * 365,
    });
  }

  return response;
}

export const config = {
  // sw.js, manifesto e o som ficam de fora: o celular busca esses três SEM
  // mandar cookie, então passar pelo middleware os jogaria para /login e o
  // app simplesmente não instalaria.
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|sw\\.js|manifest\\.webmanifest|venda\\.mp3|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};

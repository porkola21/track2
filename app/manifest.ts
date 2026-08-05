import type { MetadataRoute } from 'next';

/**
 * Faz o painel virar app instalável no celular.
 *
 * Isto NÃO abre o site para ninguém: continua exigindo login, e quem não for
 * dono cai na tela de sem acesso. O manifesto só diz ao celular como exibir —
 * ícone, cor, tela cheia.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Track Ultimate — Painel Privado',
    short_name: 'Track',
    description: 'Controle de lucro por loja, ads e caixa',
    // instalado no celular, abre direto na tela de celular; o painel de mesa
    // continua em /, a um toque de distância no rodapé
    start_url: '/m',
    scope: '/',
    display: 'standalone',        // sem barra de endereço
    orientation: 'any',
    background_color: '#0d1117',
    theme_color: '#0d1117',
    lang: 'pt-BR',
    icons: [
      { src: '/icone-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icone-512.png', sizes: '512x512', type: 'image/png' },
      {
        src: '/icone-maskable.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
}

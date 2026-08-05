import './globals.css';
import type { Metadata, Viewport } from 'next';

export const metadata: Metadata = {
  title: 'Track Ultimate',
  description: 'Painel privado de faturamento e lucro multi-loja',
  robots: { index: false, follow: false },

  // faz o iPhone abrir em tela cheia quando adicionado à tela de início
  appleWebApp: {
    capable: true,
    title: 'Track',
    statusBarStyle: 'black-translucent',
  },
  icons: {
    icon: [
      { url: '/icone-192.png', sizes: '192x192', type: 'image/png' },
      { url: '/icone-512.png', sizes: '512x512', type: 'image/png' },
    ],
    apple: [{ url: '/apple-icon.png', sizes: '180x180' }],
  },
};

export const viewport: Viewport = {
  themeColor: '#0d0f14',
  width: 'device-width',
  initialScale: 1,
  // impede o zoom involuntário ao tocar num campo, que atrapalha no celular
  maximumScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body>{children}</body>
    </html>
  );
}

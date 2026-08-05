'use client';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';

/** Duas abas só. O celular é para olhar, não para configurar. */
export default function Abas({ atual }: { atual: 'geral' | 'campanhas' }) {
  const sp = useSearchParams();
  const q = sp.toString();
  const url = (base: string) => (q ? `${base}?${q}` : base);

  return (
    <nav className="mabas">
      <Link href={url('/m')} className={atual === 'geral' ? 'on' : ''}>
        Visão Geral
      </Link>
      <Link href={url('/m/campanhas')} className={atual === 'campanhas' ? 'on' : ''}>
        Campanhas
      </Link>
    </nav>
  );
}

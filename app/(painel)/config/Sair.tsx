'use client';
import { useRouter } from 'next/navigation';
import { supabaseBrowser } from '@/lib/supabase/client';

export default function Sair() {
  const router = useRouter();
  return (
    <button
      className="btn gh"
      style={{ width: '100%' }}
      onClick={async () => {
        await supabaseBrowser().auth.signOut();
        router.push('/login');
        router.refresh();
      }}
    >
      Sair da conta
    </button>
  );
}

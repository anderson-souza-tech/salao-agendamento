'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

/** Consulta o servidor de tempos em tempos enquanto o pagamento pode mudar. */
export function Refresher() {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), 4000);
    return () => clearInterval(timer);
  }, [router]);
  return null;
}

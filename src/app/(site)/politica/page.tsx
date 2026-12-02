import type { Metadata } from 'next';
import { POLICY } from '@/content/policy';

export const metadata: Metadata = { title: 'Política de cancelamento' };

export default function Policy() {
  return (
    <>
      <h1 className="text-3xl">Política de cancelamento</h1>
      <ul className="mt-6 list-disc space-y-2 pl-5">
        {POLICY.items.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <p className="text-muted mt-6">Versão {POLICY.version}.</p>
    </>
  );
}

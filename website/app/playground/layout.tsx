import type { ReactNode } from 'react';
import { Sidebar } from '@/components/Sidebar';

export default function PlaygroundLayout({ children }: { children: ReactNode }) {
  return (
    <div className="playground">
      <Sidebar />
      <main className="playground-main">{children}</main>
    </div>
  );
}

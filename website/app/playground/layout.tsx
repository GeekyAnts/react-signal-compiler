import type { ReactNode } from 'react';
import { Sidebar } from '@/components/Sidebar';

export default function PlaygroundLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app">
      <Sidebar />
      <main className="app-main">{children}</main>
    </div>
  );
}

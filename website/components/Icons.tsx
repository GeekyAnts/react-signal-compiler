// Small icons for results: less JavaScript, more, or the same.
import type { Kind } from '@/lib/verdict';

export function Bolt({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="icon">
      <path fill="currentColor" d="M13.6 1.5 4.2 13.3c-.4.5 0 1.2.6 1.2h5.9l-1.4 7.2c-.1.7.8 1.1 1.2.5l9.3-11.9c.4-.5 0-1.2-.6-1.2h-5.8l1.4-7c.2-.7-.7-1.1-1.2-.6Z" />
    </svg>
  );
}

export function Hourglass({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="icon">
      <path fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" d="M6 2.5h12M6 21.5h12M7.5 2.5v2.8c0 1.6.8 3 2.1 3.9L12 11l2.4-1.8c1.3-.9 2.1-2.3 2.1-3.9V2.5M7.5 21.5v-2.8c0-1.6.8-3 2.1-3.9L12 13l2.4 1.8c1.3.9 2.1 2.3 2.1 3.9v2.8" />
    </svg>
  );
}

export function Equal({ size = 24 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" className="icon">
      <path fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" d="M5 9h14M5 15h14" />
    </svg>
  );
}

export function VerdictIcon({ kind, size }: { kind: Kind; size?: number }) {
  return kind === 'win' ? <Bolt size={size} /> : kind === 'loss' ? <Hourglass size={size} /> : <Equal size={size} />;
}

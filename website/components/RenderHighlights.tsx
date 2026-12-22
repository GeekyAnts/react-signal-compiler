'use client';
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { highlightsEnabled, setHighlights, startHighlights, subscribeHighlights } from '@/lib/highlights';

/** The overlay the highlights are drawn on. Mounted once, in the root layout. */
export function RenderHighlights() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => startHighlights(ref.current!), []);
  return <canvas ref={ref} className="highlights" aria-hidden="true" />;
}

export function useHighlights(): [boolean, (on: boolean) => void] {
  const on = useSyncExternalStore(subscribeHighlights, highlightsEnabled, () => true);
  return [on, setHighlights];
}

/** A switch for the highlights, shown next to the demos. */
export function HighlightToggle() {
  const [on, set] = useHighlights();
  return (
    <button type="button" role="switch" aria-checked={on} className="switch" title="Highlights in the style of React Scan by Aiden Bai" onClick={() => set(!on)}>
      <span className="switch-track" aria-hidden="true" />
      Highlight renders
    </button>
  );
}

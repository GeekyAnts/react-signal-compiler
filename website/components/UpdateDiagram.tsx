// One state change, three ways: what runs in React, React Compiler and React
// Signal Compiler. Orange is work (a component running, reconciliation); green
// is the DOM node that changes, the same green as the playground's DOM update
// outlines. Each column is its own SVG, so on a phone they stack.
import { bench } from '@/lib/data';

type Mode = 'react' | 'rc' | 'signals';

const ORANGE = '#ff7849';
const GREEN = '#4cb782';
const LINE = 'rgba(255, 255, 255, 0.14)';
const DIM_LINE = 'rgba(255, 255, 255, 0.07)';
const TEXT = '#e6e8eb';
const DIM_TEXT = 'rgba(255, 255, 255, 0.26)';
const MUTED = '#8a8f98';

/** The child that receives the changed value as a prop. */
const CHANGED_CHILD = 5;
/** The DOM node that shows it. */
const CHANGED_NODE = 2;

const COLUMNS: { mode: Mode; title: string; note: string; renders: string }[] = [
  { mode: 'react', title: 'react', note: 're-runs App and every child', renders: '9 components render' },
  { mode: 'rc', title: 'react compiler', note: 'skips children whose props held', renders: '2 components render' },
  { mode: 'signals', title: 'react signal compiler', note: 'writes the node; nothing re-runs', renders: '0 components render' },
];

function Box({ x, y, w, h, label, lit, dim, green, size = 12.5, dashed }: { x: number; y: number; w: number; h: number; label: string; lit?: boolean; dim?: boolean; green?: boolean; size?: number; dashed?: boolean }) {
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={6}
        fill={lit ? 'rgba(255, 120, 73, 0.12)' : green ? 'rgba(76, 183, 130, 0.10)' : 'rgba(255, 255, 255, 0.02)'}
        stroke={lit ? ORANGE : green ? GREEN : dim ? DIM_LINE : LINE}
        strokeDasharray={dashed ? '4 4' : undefined}
      />
      <text x={x + w / 2} y={y + h / 2 + size * 0.36} textAnchor="middle" fontSize={size} fill={lit ? '#ffc2ab' : green ? '#a6e3c4' : dim ? DIM_TEXT : TEXT}>
        {label}
      </text>
    </g>
  );
}

function Arrow({ id, d, color, dim }: { id: string; d: string; color: string; dim?: boolean }) {
  return <path d={d} fill="none" stroke={dim ? DIM_LINE : color} strokeWidth={1.25} strokeDasharray="4 4" markerEnd={dim ? undefined : `url(#${id})`} />;
}

function Column({ mode, title, note, renders, ms, maxMs }: (typeof COLUMNS)[number] & { ms: number; maxMs: number }) {
  const id = `arrow-${mode}`;
  const idGreen = `arrow-${mode}-green`;
  const ours = mode === 'signals';
  const ran = (child: number) => mode === 'react' || (mode === 'rc' && child === CHANGED_CHILD);
  const segments = 12;
  const filled = Math.max(1, Math.round((ms / maxMs) * segments));
  const childX = (i: number) => 24 + (i % 4) * 46;
  const childY = (i: number) => (i < 4 ? 184 : 218);
  return (
    <svg viewBox="0 0 360 446" role="img" aria-label={`${title}: ${note}, ${renders}, ${ms.toFixed(2)} ms of JavaScript per update`}>
      <defs>
        <marker id={id} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L8 4 L0 8 z" fill={ORANGE} />
        </marker>
        <marker id={idGreen} viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M0 0 L8 4 L0 8 z" fill={GREEN} />
        </marker>
      </defs>
      <text x={24} y={42} fontSize={15} fill={ours ? ORANGE : TEXT}>{title}</text>

      {/* The update */}
      <Box x={24} y={66} w={176} h={34} label="setCount(n + 1)" lit />

      {/* App and its children */}
      <Arrow id={id} d="M112 100 V128" color={ORANGE} dim={ours} />
      <Box x={24} y={132} w={176} h={30} label="App" lit={!ours} dim={ours} />
      <path d="M112 162 V172 M43 172 H181 M43 172 V184 M89 172 V184 M135 172 V184 M181 172 V184" fill="none" stroke={ours ? DIM_LINE : LINE} />
      {Array.from({ length: 8 }, (_, i) => (
        <Box key={i} x={childX(i)} y={childY(i)} w={38} h={26} label="{ }" size={11.5} lit={ran(i)} dim={!ran(i)} />
      ))}

      {/* Reconciliation */}
      <Arrow id={id} d="M112 244 V266" color={ORANGE} dim={ours} />
      <Box x={24} y={270} w={176} h={30} label={ours ? 'no diff' : 'diff virtual DOM'} lit={!ours} dim={ours} dashed={ours} />

      {/* The DOM */}
      <Arrow id={id} d="M112 300 V322" color={ORANGE} dim={ours} />
      {Array.from({ length: 6 }, (_, i) => (
        <rect
          key={i}
          x={24 + i * 30}
          y={326}
          width={22}
          height={22}
          rx={4}
          fill={i === CHANGED_NODE ? 'rgba(76, 183, 130, 0.18)' : 'rgba(255, 255, 255, 0.02)'}
          stroke={i === CHANGED_NODE ? GREEN : LINE}
        />
      ))}
      <text x={212} y={341} fontSize={11.5} fill={MUTED}>dom</text>

      {/* Side notes, or the signal's path past the tree */}
      {mode === 'react' && (
        <text x={214} y={200} fontSize={11.5} fill={MUTED}>
          <tspan x={214}>every child</tspan>
          <tspan x={214} dy={16}>renders again</tspan>
        </text>
      )}
      {mode === 'rc' && (
        <text x={214} y={200} fontSize={11.5} fill={MUTED}>
          <tspan x={214}>memoized:</tspan>
          <tspan x={214} dy={16}>7 skipped</tspan>
        </text>
      )}
      {ours && (
        <g>
          <path d="M200 83 H224" fill="none" stroke={GREEN} strokeWidth={1.25} strokeDasharray="4 4" />
          <Box x={226} y={70} w={84} h={26} label="signal" size={12} green />
          <path d="M268 96 V180" fill="none" stroke={GREEN} strokeWidth={1.25} strokeDasharray="4 4" />
          <Box x={226} y={182} w={84} h={26} label="binding" size={12} green />
          <path d="M268 208 V312 H95 V322" fill="none" stroke={GREEN} strokeWidth={1.25} strokeDasharray="4 4" markerEnd={`url(#${idGreen})`} />
        </g>
      )}

      {/* What it cost */}
      <text x={24} y={384} fontSize={12.5} fill={TEXT}>{note}</text>
      <text x={24} y={404} fontSize={11.5} fill={MUTED}>{renders}</text>
      {Array.from({ length: segments }, (_, i) => (
        <rect
          key={i}
          x={24 + i * 26}
          y={420}
          width={22}
          height={6}
          rx={3}
          fill={i < filled ? (ours ? ORANGE : mode === 'rc' ? 'rgba(255, 255, 255, 0.34)' : 'rgba(255, 255, 255, 0.2)') : 'rgba(255, 255, 255, 0.05)'}
        />
      ))}
      <text x={336} y={404} fontSize={11.5} textAnchor="end" fill={ours ? ORANGE : MUTED}>{ms.toFixed(2)} ms</text>
    </svg>
  );
}

export function UpdateDiagram() {
  const suite = bench.suites.find((s) => s.name === 'dashboard')!;
  const ms: Record<Mode, number> = {
    react: suite.variants.react.jsMs,
    rc: suite.variants['react-compiler'].jsMs,
    signals: suite.variants['signals+react-compiler'].jsMs,
  };
  const maxMs = Math.max(ms.react, ms.rc, ms.signals);
  return (
    <figure className="update-diagram">
      <div className="update-diagram-panel">
        {COLUMNS.map((c) => (
          <Column key={c.mode} {...c} ms={ms[c.mode]} maxMs={maxMs} />
        ))}
      </div>
      <figcaption>
        One state change in a component with eight children, one of which shows the value. All three make the same DOM change.
        Bars: JavaScript execution time per update in the large-component benchmark (median of {bench.rounds} runs, Chromium). When state decides
        which elements exist, React Signal Compiler leaves it to React, and the middle column applies.
      </figcaption>
    </figure>
  );
}

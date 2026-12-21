declare module 'virtual:www' {
  export const demos: Record<'thermostat' | 'scoreboard', { source: string; compiled: string }>;
  export const bench: {
    date: string;
    browser: string;
    rounds: number;
    suites: {
      name: string;
      title: string;
      variants: Record<'react' | 'react-compiler' | 'signals+react-compiler', { jsMs: number; renders: number }>;
      jsSpeedup: number;
    }[];
  };
}

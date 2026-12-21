import { defineConfig } from 'vite';
import signalCompiler from '@react-signal-compiler/vite';

// Set SIGNALS=0 to build the same app with React Compiler only, for comparison.
const signals = process.env.SIGNALS !== '0';

export default defineConfig({
  plugins: [
    signalCompiler({
      signals,
      reactCompiler: true,
      onReport: (report: any) => {
        for (const c of report.components) {
          const parts = c.signals.map((s: any) => `${s.name}:${s.status === 'fine-grained' ? 'bound' : s.status}`);
          if (parts.length) console.log(`[react-signal-compiler] ${c.name}  ${parts.join('  ')}`);
        }
      },
    }),
  ],
});

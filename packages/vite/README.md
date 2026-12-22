# @react-signal-compiler/vite

Vite plugin for [React Signal Compiler](https://geekyants.github.io/react-signal-compiler/): a compiler that turns React `useState` into direct DOM updates wherever that is safe, and leaves the rest to React. No new APIs. It runs before React Compiler.

> Research prototype, not production-ready. React DOM only. An independent project by GeekyAnts, not affiliated with, or endorsed by, the React team or Meta.

## Install

```sh
npm install @react-signal-compiler/react
npm install -D @react-signal-compiler/vite
```

`@react-signal-compiler/react` is the small runtime the compiled code imports, so it is a dependency of your app.

## Use

```ts
// vite.config.ts
import { defineConfig } from 'vite';
import signals from '@react-signal-compiler/vite';

export default defineConfig({
  plugins: [signals()],
});
```

Use it instead of `@vitejs/plugin-react`: it compiles JSX and TypeScript itself, with the signal compiler first and React Compiler after it. Fast Refresh is not supported yet, so edits reload the page.

## Options

| Option | Default | |
|---|---|---|
| `signals` | `true` | `false` builds with React Compiler only (handy for comparing); an object passes options to the compiler (see `@react-signal-compiler/compiler`). |
| `reactCompiler` | `true` | Run `babel-plugin-react-compiler` after the signal compiler. |
| `include` | `/\.[jt]sx$/` | Which files to compile. `node_modules` is always skipped. |
| `onReport` | | Called with each file's report: what became a binding, a signal prop, a keyed list, or stayed React state, and why. |

Requires React 19 and Vite 7 or later.

## Learn more

Benchmarks (wins and losses), a playground and the full list of limits: [https://geekyants.github.io/react-signal-compiler](https://geekyants.github.io/react-signal-compiler/). Source and docs: [github.com/GeekyAnts/react-signal-compiler](https://github.com/GeekyAnts/react-signal-compiler).

## License

MIT © GeekyAnts Inc

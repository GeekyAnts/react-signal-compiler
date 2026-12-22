# @react-signal-compiler/compiler

The Babel plugin behind [React Signal Compiler](https://geekyants.github.io/react-signal-compiler/). It classifies every read of every `useState` value: text, attributes and styles become direct DOM bindings, values passed to compiled children become signals, keyed `map()` lists update row by row, and everything else stays exactly as React. No new APIs.

> Research prototype, not production-ready. React DOM only. An independent project by GeekyAnts, not affiliated with, or endorsed by, the React team or Meta.

With Vite, use [`@react-signal-compiler/vite`](https://www.npmjs.com/package/@react-signal-compiler/vite) instead. With Babel directly:

```sh
npm install @react-signal-compiler/react
npm install -D @react-signal-compiler/compiler babel-plugin-react-compiler
```

```js
// babel.config.js: the signal compiler must run before React Compiler
export default {
  plugins: [
    ['@react-signal-compiler/compiler', { report: 'summary' }],
    ['babel-plugin-react-compiler', { target: '19' }],
  ],
};
```

Compiled code imports `@react-signal-compiler/react`, so your app depends on it.

## Options

| Option | Default | |
|---|---|---|
| `report` | `'off'` | `'summary'` or `'verbose'` prints what the compiler decided for each component. The report is always attached to Babel's file metadata as `signals`. |
| `include`, `exclude` | everything | Globs matched against the file path. |
| `callbackIdentity` | `'stable'` | `'stable'` treats `on*` callbacks passed to components as handlers; `'strict'` treats them as values that change with state. |
| `batchHandlers` | `false` | Commit a handler's signal updates synchronously when it returns. Off by default because React Compiler then stops optimizing components whose handlers touch a ref. |
| `runtimeModule` | `'@react-signal-compiler/react'` | Module the emitted code imports from. |

Opt a file or component out with the `'use no signals'` directive, or keep one value as React state with a `// @signals-track` comment.

## Learn more

Benchmarks (wins and losses), a playground and the full list of limits: [https://geekyants.github.io/react-signal-compiler](https://geekyants.github.io/react-signal-compiler/). Source and docs: [github.com/GeekyAnts/react-signal-compiler](https://github.com/GeekyAnts/react-signal-compiler).

## License

MIT © GeekyAnts Inc

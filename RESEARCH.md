I'll check what exists today, since this space changes quickly.

Several projects come close, but as far as I can find, none does the whole thing: taking unmodified `useState` code, compiling it to direct DOM updates, and falling back to React automatically when it can't. Each existing one covers part of it.

**Closest in mechanism**

- **Preact Signals for React with its Babel transform.** This is the best known. The transform sets up tracking of which signals a component reads, then re-renders that component automatically when one of them changes. Two differences from your plan: you have to write state with `signal()` instead of `useState`, and the update unit is still the whole component, not a DOM node. The React integration has also had trouble with patching React internals. A community fork, `@preact-signals/safe-react`, exists specifically to avoid patching React internals at runtime.
- **Legend-State.** In its fine-grained pattern, a component renders once and individual elements re-render themselves, using `<Memo>`, `<Computed>`, `<Show>` and `<For>`. You still write observables and `.get()` calls explicitly. A third-party add-on, use-legend, comes closest to your compiler's mechanism: its plugin automatically wraps observable reads in `<Memo>` at build time, so you don't write the wrapper by hand. That's essentially your `$Text` leaf, but it only works on Legend observables, not `useState`.

**Closest in spirit**

- **use-react-signals** (Christian Alfoni). It aims to replace `useState` with `useSignals` while keeping familiar React patterns for updates, effects and memoization, and lets you adopt it gradually. An optional Babel/SWC plugin turns components into signal observers. It's the same goal as yours (keep the React mental model), but you replace the hook by hand and updates are still per component.
- **Million.js.** It takes over a wrapped component's DOM element through a ref and renders it with its own virtual DOM, skipping React's reconciliation for that subtree. Same "layer under React" idea, but it's a faster diff rather than signals, and the component still runs again. It also seems to have stalled: as of April 2025, users noted that its creator had moved on to React Scan and that Million.js had gone almost a year without significant updates.
- **React Compiler.** The official path. The React team has publicly said it prefers React Compiler to signals as a first-class pattern, because it keeps `useState` and `useMemo` working without a rewrite.

**What none of them do**

| | No new API in user code | Direct DOM / leaf updates | Automatic per-read fallback | React's snapshot semantics kept |
|---|---|---|---|---|
| Preact Signals + transform | ✗ | Partial | ✗ | ✗ |
| Legend-State (+ use-legend) | ✗ | ✓ | ✗ | ✗ |
| use-react-signals | Partial | ✗ | ✗ | Partial |
| Million.js | ✓ | ✓ (own vdom) | Manual | ✓ |
| React Compiler | ✓ | ✗ | n/a | ✓ |
| **Your compiler** | ✓ | ✓ | ✓ | ✓ |

That's both your opening and your warning. Every team that tried this ended up asking developers to write signals explicitly, probably because the invisible version (classifying every read, falling back safely, keeping React's snapshot behaviour) is the hard part. If you get that right, it's real differentiation. And since the React team favours the compiler route, don't expect help upstream; you'd be building on public behaviour only, which the spec already assumes.

Two more projects worth studying before you start: use-legend's auto-Memo plugin (the closest existing code to milestone 1) and safe-react's way of integrating without patching React. Neither is in the spec's prior-art section yet; I can add them if you like.

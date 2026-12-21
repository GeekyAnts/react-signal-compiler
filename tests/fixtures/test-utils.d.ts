// Provided by tests/helpers/differential.ts when a fixture is loaded.
declare module 'test-utils' {
  export function track(name: string): void;
}

declare module 'external' {
  /** An uncompiled third-party component (provided by the differential harness). */
  export function Plain(props: { value: number }): React.ReactElement;
}

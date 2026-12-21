export interface Suite {
  name: string;
  title: string;
  description: string;
  /** Does the signal compiler serve this suite's hot state without re-rendering the owner? */
  bound: boolean;
  /** Mount into the container; resolve once rendered. */
  mount(container: HTMLElement): Promise<SuiteController> | SuiteController;
}

export interface SuiteController {
  /** Perform update number i. Work may complete asynchronously. */
  update(i: number): void;
  unmount(): void;
}

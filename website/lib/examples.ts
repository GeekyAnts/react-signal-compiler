// The examples, in the order the playground lists them.

/** How the playground drives an example: its own driver, or the DOM. */
export type Step = 'driver' | 'sweep' | 'play';

export interface ExampleMeta {
  slug: string;
  /** File name in website/examples. */
  module: string;
  title: string;
  summary: string;
  intro: string;
  step: Step;
  /** The pane's height once the example has mounted, reserved before then so the page below does not move. */
  height: number;
  /** A page of its own instead of the two panes: the balls test runs one build at a time. */
  lab?: 'balls';
}

export const EXAMPLES: ExampleMeta[] = [
  {
    slug: 'thermostat',
    module: 'thermostat',
    title: 'Thermostat',
    summary: 'Text, a class and a width from one state',
    intro: 'One piece of state, one value derived from it, one handler. Drag either slider, or stream: React Compiler re-renders the component on every change; the signal build writes the reading, the class and the width.',
    step: 'sweep',
    height: 181,
  },
  {
    slug: 'counter',
    module: 'counter',
    title: 'Counter',
    summary: 'The smallest case',
    intro: 'Text, a class and a style from one counter. Click in either pane, or stream sixty clicks a second.',
    step: 'driver',
    height: 106,
  },
  {
    slug: 'derived-values',
    module: 'cart',
    title: 'Derived values',
    summary: 'Consts computed from state become computeds',
    intro: 'Subtotal, discount, shipping and total are plain consts computed from state. Each becomes a computed, so changing the quantity never re-runs the component. The coupon checkbox does re-render it: React owns checked, so that state stays useState.',
    step: 'driver',
    height: 282,
  },
  {
    slug: 'form',
    module: 'form',
    title: 'Form',
    summary: 'One object of values; one field re-renders',
    intro: 'Eight fields whose values live in one object. Type in any field: on the left the whole form re-renders; on the right only the field you type in does, because each field reads values[field] through a keyed projection.',
    step: 'driver',
    height: 385,
  },
  {
    slug: 'todos',
    module: 'todo',
    title: 'Todos',
    summary: 'A list, an input and bound counters',
    intro: 'Toggle a task: only its item re-renders. Adding a task goes through the keyed list. Typing in the box re-renders the list component, because React owns the input’s value; the open count and the autosave counter are bound.',
    step: 'driver',
    height: 215,
  },
  {
    slug: 'keyed-list',
    module: 'list',
    title: 'Keyed list',
    summary: '200 rows, selected and edited without renders',
    intro: 'Rows from an array with map(). The signal build turns it into a keyed list: selecting a row touches two class bindings, editing rows touches their text, and neither the list nor any row re-renders. Replace and Reverse go through React in both panes.',
    step: 'driver',
    height: 440,
  },
  {
    slug: 'scoreboard',
    module: 'scoreboard',
    title: 'Scoreboard',
    summary: 'Memoized rows that receive signals',
    intro: '300 memoized rows. Score adds points to every twentieth player and Select next moves the highlight. React Compiler re-renders the board and the changed rows; the signal build re-renders nothing.',
    step: 'play',
    height: 316,
  },
  {
    slug: 'dashboard',
    module: 'dashboard',
    title: 'Dashboard',
    summary: 'A large component with small dynamic parts',
    intro: 'One large component with a clock, a progress bar, a status and an inbox count. Stream it: on the left the whole dashboard re-runs every tick; on the right it never does.',
    step: 'driver',
    height: 440,
  },
  {
    slug: 'drag',
    module: 'drag',
    title: 'Drag',
    summary: 'Transforms written on every pointer move',
    intro: 'Drag any card in either pane, or stream to move the first one. Each card owns its position; the signal build writes the transform and the readout directly.',
    step: 'driver',
    height: 336,
  },
  {
    slug: 'ticker',
    module: 'ticker',
    title: 'Ticker',
    summary: 'Hundreds of prices changing at once',
    intro: 'Each tick changes half the prices. With React Compiler alone every changed cell re-renders; with the signal build no component renders and each price and its colour are written directly.',
    step: 'driver',
    height: 440,
  },
  {
    slug: 'sierpinski',
    module: 'sierpinski',
    title: 'Sierpinski triangle',
    summary: '729 dots, a transform every frame',
    intro: 'The triangle demo first shown for React Fiber’s time slicing and later rebuilt by fine-grained frameworks such as Solid, written as plain React: 1,093 triangle components ending in 729 dots. The scale changes every frame and every dot’s number each second; hover any dot. With React Compiler alone the demo re-renders every frame and all 1,822 components every second; with the signal build the scale is a style binding, the number reaches each dot as a signal, and nothing re-renders.',
    step: 'driver',
    height: 366,
  },
  {
    slug: 'balls',
    module: 'balls',
    title: 'Balls',
    summary: 'Every ball moves every frame',
    intro: 'The classic stress test: balls moving diagonally across the stage, every one of them on every frame. Run each build on its own, change the number of balls, or find the limit: how many balls each build moves at full frame rate. Fine-grained updates pay off when a few of many things change; here everything changes, so there is little to skip. The timed test shows less JavaScript for the update itself, but every ball is still restyled and painted, at the same cost in every build: all three reach about the same number of balls, and the benchmark, which counts all JavaScript on the main thread, has them even. Each ball works out its position from a frame counter, and the compiler folds that position straight into a style binding.',
    step: 'driver',
    height: 380,
    lab: 'balls',
  },
];

export const exampleBySlug = (slug: string) => EXAMPLES.find((e) => e.slug === slug);

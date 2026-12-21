import type { Metadata } from 'next';
import { Editor } from '@/components/Editor';
import { NAME } from '@/lib/site';

export const metadata: Metadata = { title: 'Compile your own – Playground' };

export default function EditorPage() {
  return (
    <>
      <header className="page-head">
        <p className="eyebrow">Your code</p>
        <h1>Compile your own component</h1>
        <p className="page-intro">
          Edit the component and press Compile and run. It is compiled here in your browser, with Babel and {NAME}, and runs
          next to the same component in plain React, with render counts. The table shows what the compiler decided for each
          piece of state.
        </p>
      </header>
      <Editor />
    </>
  );
}

import type { Metadata } from 'next';
import { AppBar } from '@/components/AppBar';
import { Editor } from '@/components/Editor';
import { NAME } from '@/lib/site';

export const metadata: Metadata = { title: 'Compile your own – Playground' };

export default function EditorPage() {
  return (
    <>
      <AppBar crumb="Compile your own" />
      <div className="app-content">
        <h1 className="page-title">Compile your own component</h1>
        <p className="page-intro">
          Edit the component and press Compile and run. It is compiled here in your browser with Babel and {NAME}, and runs
          next to the same component in plain React, with renders counted and highlighted.
        </p>
        <div className="block">
          <Editor />
        </div>
      </div>
    </>
  );
}

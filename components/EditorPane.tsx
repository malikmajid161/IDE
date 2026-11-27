'use client';

import MonacoEditor, { loader } from '@monaco-editor/react';
import { FileNode } from '@/types';

loader.config({ paths: { vs: 'https://cdn.jsdelivr.net/npm/monaco-editor@0.52.2/min/vs' } });

interface Props {
  file: FileNode | null;
  onChange: (value: string) => void;
}

export default function EditorPane({ file, onChange }: Props) {
  if (!file) {
    return (
      <div className="h-full flex flex-col items-center justify-center bg-[#1e1e1e] text-[#444]">
        <div className="text-6xl mb-4">💻</div>
        <p className="text-[16px] font-medium text-[#555]">AI Web IDE</p>
        <p className="text-[13px] mt-2">Open a file from the explorer to start coding</p>
        <div className="mt-6 text-[12px] text-[#444] space-y-1 text-center">
          <p>
            <kbd className="bg-[#333] px-1.5 py-0.5 rounded">Ctrl+Enter</kbd> Run code
          </p>
          <p>
            <kbd className="bg-[#333] px-1.5 py-0.5 rounded">Ctrl+S</kbd> Save file
          </p>
        </div>
      </div>
    );
  }

  return (
    <MonacoEditor
      height="100%"
      path={`workspace:///${file.name.split('/').map(encodeURIComponent).join('/')}`}
      language={file.language}
      value={file.content}
      onChange={(val) => onChange(val || '')}
      theme="vs-dark"
      options={{
        fontSize: 14,
        fontFamily: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, monospace",
        fontLigatures: true,
        lineHeight: 22,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true,
        tabSize: 2,
        wordWrap: 'on',
        smoothScrolling: true,
        cursorBlinking: 'smooth',
        cursorSmoothCaretAnimation: 'on',
        renderLineHighlight: 'line',
        bracketPairColorization: { enabled: true },
        guides: {
          bracketPairs: true,
          indentation: true,
        },
        padding: { top: 12, bottom: 12 },
        suggest: {
          showKeywords: true,
          showSnippets: true,
        },
      }}
    />
  );
}

'use client';

import { ExecutionResult } from '@/types';
import { useState } from 'react';
import { CheckCircleIcon, XCircleIcon, Loader2Icon, TerminalSquareIcon, CopyIcon } from 'lucide-react';

interface Props {
  result: ExecutionResult | null;
  isRunning: boolean;
  onClear: () => void;
  onCommand: (command: string) => void;
}

export default function Terminal({ result, isRunning, onClear, onCommand }: Props) {
  const [command, setCommand] = useState('');
  const [copied, setCopied] = useState(false);
  return (
    <div className="output-console h-full flex flex-col">
      {/* Terminal header */}
      <div className="output-header flex items-center justify-between">
        <div className="flex items-center gap-2">
          <TerminalSquareIcon size={15} /><span className="text-xs font-semibold">Output &amp; terminal</span>
          {result && (
            <span className="output-meta">
              {result.language} · {result.time}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {isRunning && (
            <div className="flex items-center gap-1 text-[#888] text-[11px]">
              <Loader2Icon size={11} className="animate-spin" />
              <span>Running...</span>
            </div>
          )}
          {result && !isRunning && (
            <div className="flex items-center gap-1 text-[11px]">
              {result.exitCode === 0 ? (
                <>
                  <CheckCircleIcon size={11} className="text-green-400" />
                  <span className="text-green-400">Exit 0</span>
                </>
              ) : (
                <>
                  <XCircleIcon size={11} className="text-red-400" />
                  <span className="text-red-400">Exit {result.exitCode}</span>
                </>
              )}
            </div>
          )}
          {result && (
            <button type="button" title="Copy terminal output" aria-label="Copy terminal output" onClick={async () => {
              await navigator.clipboard.writeText([result.stdout, result.stderr].filter(Boolean).join('\n'));
              setCopied(true);
              setTimeout(() => setCopied(false), 1600);
            }} className="output-button">
              {copied ? 'Copied' : <CopyIcon size={13} />}
            </button>
          )}
          {result && (
            <button
              onClick={onClear}
              className="output-button"
            >
              Clear
            </button>
          )}
        </div>
      </div>
      <form className="output-command flex shrink-0 items-center gap-2" onSubmit={(event) => {
        event.preventDefault();
        if (!command.trim() || isRunning) return;
        onCommand(command.trim());
        setCommand('');
      }}>
        <span aria-hidden="true">$</span>
        <input aria-label="Terminal command" className="min-w-0 flex-1"
          placeholder="Run a Bash command" value={command} onChange={(event) => setCommand(event.target.value)} />
        <button type="submit" disabled={!command.trim() || isRunning}>Run command</button>
      </form>

      {/* Output */}
      <div className="output-body flex-1 overflow-y-auto" aria-live="polite">
        {!result && !isRunning && (
          <div className="output-muted">
            Run the open file or enter a Bash command to see output here.
          </div>
        )}

        {isRunning && (
          <div className="output-muted">
            Running. The first terminal command may need to download its container image.
          </div>
        )}

        {result && !isRunning && (
          <div className="space-y-2">
            {result.stdout && (
              <pre className="output-stream">{result.stdout}</pre>
            )}
            {result.stderr && (
              <pre className="output-stream output-error">{result.stderr}</pre>
            )}
            {!result.stdout && !result.stderr && (
              <div className="output-muted">Program exited with no output.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

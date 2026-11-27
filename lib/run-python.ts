import type { ExecutionResult } from '@/types';

export function runPython(code: string): Promise<ExecutionResult> {
  return new Promise((resolve) => {
    const worker = new Worker('/python-worker.js');
    const maxOutputLength = 65536;
    let startedAt: number | undefined;
    let stdout = '';
    let stderr = '';
    let timeout = setTimeout(() => finish(1, 'Python interpreter loading timed out.'), 45000);

    function append(output: string, text: string) {
      if (output.length >= maxOutputLength) return output;
      const combined = output + text;
      return combined.length >= maxOutputLength
        ? combined.slice(0, maxOutputLength) + '\n[Output truncated]'
        : combined;
    }

    function finish(exitCode: number, error?: string) {
      clearTimeout(timeout);
      worker.terminate();
      resolve({
        stdout,
        stderr: error ? stderr + error : stderr,
        exitCode,
        time: startedAt === undefined ? '—' : `${Math.round(performance.now() - startedAt)}ms`,
        language: 'python',
      });
    }

    worker.onmessage = ({ data }) => {
      if (data.ready) {
        clearTimeout(timeout);
        startedAt = performance.now();
        timeout = setTimeout(() => finish(1, 'Python execution timed out after 5 seconds.'), 5000);
      } else if (data.stream === 'stdout') {
        stdout = append(stdout, data.line);
      } else if (data.stream === 'stderr') {
        stderr = append(stderr, data.line);
      } else {
        finish(data.exitCode ?? 1, data.error);
      }
    };
    worker.onerror = () => finish(1, 'The Python interpreter stopped unexpectedly.');
    worker.postMessage(code);
  });
}

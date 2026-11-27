const runtimeUrl = 'https://cdn.jsdelivr.net/pyodide/v0.28.3/full/';

self.onmessage = async ({ data: code }) => {
  let python;
  try {
    importScripts(runtimeUrl + 'pyodide.js');
    python = await self.loadPyodide({ indexURL: runtimeUrl, stdin: () => null });
  } catch {
    self.postMessage({ error: 'Could not load the Python interpreter. Check your connection and try again.' });
    return;
  }

  const maxOutputLength = 65536;
  function capture(stream) {
    let remaining = maxOutputLength;
    return (line) => {
      if (remaining <= 0) return;
      const text = line.slice(0, remaining) + '\n';
      remaining -= text.length;
      self.postMessage({ stream, line: text });
    };
  }

  python.setStdout({ batched: capture('stdout') });
  python.setStderr({ batched: capture('stderr') });
  self.postMessage({ ready: true });

  try {
    const result = await python.runPythonAsync(code);
    result?.destroy?.();
    self.postMessage({ exitCode: 0 });
  } catch (error) {
    capture('stderr')(String(error));
    self.postMessage({ exitCode: 1 });
  }
};

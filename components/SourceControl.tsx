'use client';

import { useState } from 'react';
import type { ProjectFile } from '@/lib/project-actions';

export default function SourceControl({ files, onImport, onClose }: {
  files: ProjectFile[];
  onImport: (files: ProjectFile[]) => boolean;
  onClose: () => void;
}) {
  const [repository, setRepository] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function request(action: 'import' | 'bundle') {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch('/api/git', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'import' ? { action, repository, existingNames: files.map(({ name }) => name) }
          : { action, files: files.map(({ name, content }) => ({ name, content })) }),
      });
      if (!response.ok) throw new Error((await response.json()).error);
      if (action === 'import') {
        const data = await response.json();
        if (!onImport(data.files)) throw new Error('The imported files exceed the workspace limits.');
        setMessage(`Imported ${data.files.length} file(s) from ${data.repository}.`);
      } else {
        const url = URL.createObjectURL(await response.blob());
        const link = document.createElement('a');
        link.href = url;
        link.download = 'web-workspace.bundle';
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage('Git bundle downloaded. Open it with git clone web-workspace.bundle.');
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Source control request failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="work-dialog" aria-label="Source control">
      <header><h2>Source control</h2><button onClick={onClose}>Close</button></header>
      <form onSubmit={(event) => { event.preventDefault(); void request('import'); }}>
        <label htmlFor="repository">GitHub repository</label>
        <input id="repository" value={repository} onChange={(event) => setRepository(event.target.value)}
          placeholder="https://github.com/owner/repository" />
        <button type="submit" disabled={busy || !repository.trim()}>Import files</button>
      </form>
      <p>Imports supported text files. Existing filenames are kept.</p>
      <button onClick={() => void request('bundle')} disabled={busy || !files.length}>Export Git bundle</button>
      {message && <p role="status">{message}</p>}
    </section>
  );
}

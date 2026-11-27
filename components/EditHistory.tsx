'use client';

import { useEffect, useState } from 'react';
import { readEdits, type EditEvent } from '@/lib/edit-history';

export default function EditHistory({ revision, account, onClose, onRestore }: {
  revision: number;
  account: boolean;
  onClose: () => void;
  onRestore: (name: string, content: string) => boolean;
}) {
  const [events, setEvents] = useState<EditEvent[]>([]);
  const [imported, setImported] = useState<EditEvent[] | null>(null);
  const [selected, setSelected] = useState<number>();
  const [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    const load = account
      ? fetch('/api/workspace', { cache: 'no-store' }).then(async (response) => {
        if (!response.ok) throw new Error('Account history is unavailable.');
        return (await response.json()).events as EditEvent[];
      })
      : readEdits();
    load.then(
      (items) => { if (current) setEvents(items); },
      () => { if (current) setError('Edit history could not be loaded.'); },
    );
    return () => { current = false; };
  }, [revision, account]);
  const visible = imported ?? events;
  const event = visible.find((item) => item.id === selected) ?? visible.at(-1);
  const index = visible.indexOf(event as EditEvent);
  const changes = event ? changedText(event.before ?? '', event.after ?? '') : null;
  function exportHistory() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(visible, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'ide-edit-history.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="work-dialog" aria-label="Edit history">
      <header>
        <h2>Edit history</h2>
        {imported ? <button onClick={() => { setImported(null); setSelected(undefined); }}>Show local edits</button> : (
          <label className="history-import">Open history report<input type="file" accept="application/json,.json" onChange={async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            try {
              const items = JSON.parse(await file.text());
              if (!Array.isArray(items) || !items.every((item) => item && typeof item.name === 'string' &&
                  typeof item.at === 'string' && ['Student', 'Gemini', 'Groq', 'GitHub'].includes(item.source) &&
                  [item.before, item.after].every((value) => value === null || typeof value === 'string'))) {
                throw new Error('Invalid report');
              }
              setImported(items.map((item, position) => ({ ...item, id: position + 1 })));
              setSelected(undefined);
              setError('');
            } catch {
              setError('This file is not a readable Workbench history report.');
            }
          }} /></label>
        )}
        <button onClick={exportHistory} disabled={!visible.length}>Export history</button>
        <button onClick={onClose}>Close</button>
      </header>
      {error && <p role="alert">{error}</p>}
      {!visible.length && !error && <p>Edits made in this browser will appear here.</p>}
      {!!visible.length && (
        <div className="history-grid">
          <ol>{visible.map((item) => (
            <li key={item.id}><button aria-pressed={item.id === event?.id} onClick={() => setSelected(item.id)}>
              <strong>{item.name}</strong><span>{item.source} · {new Date(item.at).toLocaleString()}</span>
            </button></li>
          ))}</ol>
          {event && <div className="history-snapshots">
            <div className="history-controls">
              <button disabled={index <= 0} onClick={() => setSelected(visible[index - 1]?.id)}>Previous edit</button>
              <span>{index + 1} of {visible.length}</span>
              <button disabled={index >= visible.length - 1} onClick={() => setSelected(visible[index + 1]?.id)}>Next edit</button>
              {!imported && event.after === null && event.before !== null && (
                <button onClick={() => {
                  if (!onRestore(event.name, event.before ?? '')) setError('Could not restore this file. Its path may already be in use.');
                }}>Restore file</button>
              )}
            </div>
            <div><h3>Before</h3><pre>{event.before === null ? 'File did not exist' : <>{changes?.prefix}<mark className="history-remove">{changes?.removed}</mark>{changes?.suffix}</>}</pre></div>
            <div><h3>After</h3><pre>{event.after === null ? 'File removed' : <>{changes?.prefix}<mark className="history-add">{changes?.added}</mark>{changes?.suffix}</>}</pre></div>
          </div>}
        </div>
      )}
    </section>
  );
}

function changedText(before: string, after: string) {
  let start = 0;
  while (start < before.length && start < after.length && before[start] === after[start]) start++;
  let end = 0;
  while (end < before.length - start && end < after.length - start &&
         before[before.length - end - 1] === after[after.length - end - 1]) end++;
  return {
    prefix: before.slice(0, start),
    removed: before.slice(start, before.length - end),
    added: after.slice(start, after.length - end),
    suffix: before.slice(before.length - end),
  };
}

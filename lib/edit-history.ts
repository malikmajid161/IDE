export interface EditEvent {
  id?: number;
  at: string;
  name: string;
  source: 'Student' | 'Gemini' | 'Groq' | 'GitHub';
  before: string | null;
  after: string | null;
}

function openHistory(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('web-ide-history', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('edits', { keyPath: 'id', autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function recordEdits(events: EditEvent[]) {
  if (!events.length) return;
  const db = await openHistory();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction('edits', 'readwrite');
    for (const event of events) transaction.objectStore('edits').add(event);
    transaction.oncomplete = () => { db.close(); resolve(); };
    transaction.onabort = () => { db.close(); reject(transaction.error); };
  });
}

export async function readEdits(): Promise<EditEvent[]> {
  const db = await openHistory();
  return new Promise((resolve, reject) => {
    const request = db.transaction('edits').objectStore('edits').getAll();
    request.onsuccess = () => { db.close(); resolve(request.result); };
    request.onerror = () => { db.close(); reject(request.error); };
  });
}

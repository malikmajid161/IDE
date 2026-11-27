'use client';

import { useState } from 'react';

export default function AccountPanel({ user, onClose, beforeSignOut }: {
  user: string | null;
  onClose: () => void;
  beforeSignOut: () => Promise<void>;
}) {
  const [register, setRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(action: 'login' | 'register' | 'logout') {
    setBusy(true);
    setError('');
    try {
      if (action === 'logout') await beforeSignOut();
      const response = await fetch('/api/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(action === 'logout' ? { action } : { action, username, password }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      window.location.reload();
    } catch (error) {
      setError(error instanceof Error ? error.message : 'The account request failed.');
      setBusy(false);
    }
  }

  return (
    <section className="work-dialog account-dialog" aria-label="Workbench account">
      <header><h2>{user ? 'Your account' : register ? 'Create an account' : 'Sign in'}</h2><button onClick={onClose}>Close</button></header>
      {user ? (
        <>
          <p>Signed in as <strong>{user}</strong>. Files and edit history are saved to this account.</p>
          <button disabled={busy} onClick={() => void submit('logout')}>Sign out</button>
        </>
      ) : (
        <>
          <p>Accounts have separate files and edit history. Guest files stay in this browser.</p>
          <form className="account-form" onSubmit={(event) => {
            event.preventDefault();
            void submit(register ? 'register' : 'login');
          }}>
            <label>Username<input autoComplete="username" required minLength={3} maxLength={32}
              value={username} onChange={(event) => setUsername(event.target.value)} /></label>
            <label>Password<input type="password" autoComplete={register ? 'new-password' : 'current-password'} required
              minLength={8} maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} /></label>
            <button type="submit" disabled={busy}>{register ? 'Create account' : 'Sign in'}</button>
          </form>
          <button type="button" disabled={busy} onClick={() => { setRegister(!register); setError(''); }}>
            {register ? 'I already have an account' : 'Create a new account'}
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}

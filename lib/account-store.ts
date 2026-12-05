import 'server-only';
import { createHash, randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { promisify } from 'node:util';
import type { EditEvent } from './edit-history';
import type { ProjectFile } from './project-actions';

export const sessionCookie = 'workbench_session';
export const sessionSeconds = 7 * 24 * 60 * 60;
const derive = promisify(scrypt);
let connection: DatabaseSync | undefined;

function database() {
  if (connection) return connection;
  const directory = process.env.WORKBENCH_DATA_DIR || join(process.cwd(), '.workbench');
  mkdirSync(directory, { recursive: true });
  const db = new DatabaseSync(join(directory, 'accounts.sqlite'));
  db.exec(`
    PRAGMA busy_timeout = 5000;
    PRAGMA journal_mode = WAL;
    CREATE TABLE IF NOT EXISTS users (
      username TEXT PRIMARY KEY, salt TEXT NOT NULL, password_hash TEXT NOT NULL,
      project TEXT, revision INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS sessions (
      digest TEXT PRIMARY KEY, username TEXT NOT NULL REFERENCES users(username), expires INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS edits (
      id INTEGER PRIMARY KEY, username TEXT NOT NULL REFERENCES users(username), name TEXT NOT NULL,
      at TEXT NOT NULL, source TEXT NOT NULL, before_code TEXT, after_code TEXT
    );
    CREATE INDEX IF NOT EXISTS edits_user ON edits(username, id);
  `);
  connection = db;
  return db;
}

export async function checkCredentials(username: string, password: string, register: boolean) {
  const db = database();
  const user = db.prepare('SELECT salt, password_hash FROM users WHERE username = ?').get(username) as
    { salt: string; password_hash: string } | undefined;
  const salt = user?.salt ?? randomBytes(16).toString('hex');
  const hash = await derive(password, salt, 64) as Buffer;
  if (register) {
    if (user) return false;
    return db.prepare('INSERT OR IGNORE INTO users (username, salt, password_hash) VALUES (?, ?, ?)')
      .run(username, salt, hash.toString('hex')).changes === 1;
  }
  return !!user && timingSafeEqual(hash, Buffer.from(user.password_hash, 'hex'));
}

const digest = (token: string) => createHash('sha256').update(token).digest('hex');

export function createSession(username: string) {
  const token = randomBytes(32).toString('base64url');
  const db = database();
  db.prepare('DELETE FROM sessions WHERE expires <= ?').run(Date.now());
  db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), username, Date.now() + sessionSeconds * 1000);
  return token;
}

export function removeSession(token: string | undefined) {
  if (token) database().prepare('DELETE FROM sessions WHERE digest = ?').run(digest(token));
}

export function sessionUser(token: string | undefined) {
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const user = database().prepare('SELECT username FROM sessions WHERE digest = ? AND expires > ?')
    .get(digest(token), Date.now());
  return typeof user?.username === 'string' ? user.username : null;
}

export function readWorkspace(username: string) {
  const row = database().prepare('SELECT project, revision FROM users WHERE username = ?').get(username);
  return { files: typeof row?.project === 'string' ? JSON.parse(row.project) : null, revision: Number(row?.revision ?? 0) };
}

export function readAccountHistory(username: string) {
  return database().prepare('SELECT id, at, name, source, before_code AS before, after_code AS after FROM edits WHERE username = ? ORDER BY id')
    .all(username);
}

export function saveWorkspace(username: string, revision: number, files: ProjectFile[], events: EditEvent[]) {
  const db = database();
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = db.prepare('UPDATE users SET project = ?, revision = revision + 1 WHERE username = ? AND revision = ?')
      .run(JSON.stringify(files), username, revision);
    if (result.changes === 1) {
      const insert = db.prepare('INSERT INTO edits (username, name, at, source, before_code, after_code) VALUES (?, ?, ?, ?, ?, ?)');
      for (const event of events) {
        insert.run(username, event.name, event.at, event.source, event.before, event.after);
      }
    }
    db.exec('COMMIT');
    return result.changes === 1;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

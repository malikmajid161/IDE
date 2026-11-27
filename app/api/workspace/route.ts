import { NextRequest, NextResponse } from 'next/server';
import { readAccountHistory, readWorkspace, saveWorkspace, sessionCookie, sessionUser } from '@/lib/account-store';
import { isProjectFileList } from '@/lib/project-actions';
import { DEFAULT_FILES } from '@/types';
import type { EditEvent } from '@/lib/edit-history';

export function GET(req: NextRequest) {
  const user = sessionUser(req.cookies.get(sessionCookie)?.value);
  if (!user) return NextResponse.json({ error: 'Sign in to view this history.' }, { status: 401 });
  return NextResponse.json({ events: readAccountHistory(user) }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function PUT(req: NextRequest) {
  const user = sessionUser(req.cookies.get(sessionCookie)?.value);
  if (!user) return NextResponse.json({ error: 'Sign in to save this workspace.' }, { status: 401 });
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || (origin !== `http://${host}` && origin !== `https://${host}`)) {
    return NextResponse.json({ error: 'Open Workbench to save your workspace.' }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  const files: unknown = body?.files;
  if (!body || !isProjectFileList(files) || !Number.isSafeInteger(body.revision) ||
      !['Student', 'Gemini', 'Groq', 'GitHub'].includes(body.source)) {
    return NextResponse.json({ error: 'Invalid workspace update.' }, { status: 400 });
  }
  const saved = readWorkspace(user);
  if (saved.revision !== body.revision) {
    return NextResponse.json({ error: 'This account was edited in another tab. Reload before saving again.' }, { status: 409 });
  }
  const before = new Map<string, string>((saved.files ?? DEFAULT_FILES).map(({ name, content }: { name: string; content: string }) => [name, content]));
  const after = new Map(files.map(({ name, content }) => [name, content]));
  const at = new Date().toISOString();
  const events: EditEvent[] = [];
  for (const name of new Set([...before.keys(), ...after.keys()])) {
    const oldCode = before.get(name) ?? null;
    const newCode = after.get(name) ?? null;
    if (oldCode !== newCode) events.push({ name, before: oldCode, after: newCode, at, source: body.source });
  }
  if (!saveWorkspace(user, body.revision, files, events)) {
    return NextResponse.json({ error: 'This account was edited in another tab. Reload before saving again.' }, { status: 409 });
  }
  return NextResponse.json({ revision: body.revision + 1 });
}

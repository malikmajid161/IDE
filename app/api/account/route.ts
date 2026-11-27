import { NextRequest, NextResponse } from 'next/server';
import { checkCredentials, createSession, readWorkspace, removeSession, sessionCookie, sessionSeconds, sessionUser } from '@/lib/account-store';

const attempts = new Map<string, { count: number; expires: number }>();

export function GET(req: NextRequest) {
  const user = sessionUser(req.cookies.get(sessionCookie)?.value);
  return NextResponse.json(user ? { user, ...readWorkspace(user) } : { user: null }, {
    headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function POST(req: NextRequest) {
  const origin = req.headers.get('origin');
  const host = req.headers.get('host');
  if (!origin || (origin !== `http://${host}` && origin !== `https://${host}`)) {
    return NextResponse.json({ error: 'Open the account form from Workbench.' }, { status: 403 });
  }

  const body = await req.json().catch(() => null);
  const currentToken = req.cookies.get(sessionCookie)?.value;
  const cookieOptions = { httpOnly: true, sameSite: 'lax' as const, secure: origin.startsWith('https:'), path: '/' };
  if (body?.action === 'logout') {
    removeSession(currentToken);
    const response = NextResponse.json({ ok: true });
    response.cookies.set(sessionCookie, '', { ...cookieOptions, maxAge: 0 });
    return response;
  }

  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const password = body?.password;
  const register = body?.action === 'register';
  if ((!register && body?.action !== 'login') || !/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username) ||
      typeof password !== 'string' || password.length < 8 || password.length > 128) {
    return NextResponse.json({ error: 'Use a 3–32 character username and an 8–128 character password.' }, { status: 400 });
  }
  const now = Date.now();
  for (const [name, entry] of attempts) if (entry.expires <= now) attempts.delete(name);
  const attempt = attempts.get(username) ?? { count: 0, expires: now + 60000 };
  if (attempt.count >= 8 || attempts.size >= 1000) {
    return NextResponse.json({ error: 'Too many attempts. Try again in a minute.' }, { status: 429 });
  }
  attempts.set(username, { ...attempt, count: attempt.count + 1 });
  if (!await checkCredentials(username, password, register)) {
    return NextResponse.json({ error: register ? 'That username is already in use.' : 'Incorrect username or password.' }, { status: register ? 409 : 401 });
  }

  attempts.delete(username);
  removeSession(currentToken);
  const response = NextResponse.json({ user: username });
  response.cookies.set(sessionCookie, createSession(username), { ...cookieOptions, maxAge: sessionSeconds });
  return response;
}

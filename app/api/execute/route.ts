import { NextRequest, NextResponse } from 'next/server';
import { PISTON_LANGUAGE_MAP } from '@/types';

export async function POST(req: NextRequest) {
  try {
    const { code, language } = await req.json();

    if (typeof code !== 'string' || typeof language !== 'string' ||
        !Object.prototype.hasOwnProperty.call(PISTON_LANGUAGE_MAP, language)) {
      return NextResponse.json(
        { error: `Language "${language}" is not supported for execution.` },
        { status: 400 }
      );
    }

    const executeUrl = process.env.PISTON_EXECUTE_URL;
    if (!executeUrl) {
      return NextResponse.json(
        { error: `Running ${language} requires a configured Piston server. Python runs in the browser.` },
        { status: 503 }
      );
    }

    const pistonLang = PISTON_LANGUAGE_MAP[language];
    const response = await fetch(executeUrl, {
      method: 'POST',
      signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        language: pistonLang.language,
        version: pistonLang.version,
        files: [{ name: 'main', content: code }],
        stdin: '',
        args: [],
        compile_timeout: 10000,
        run_timeout: 5000,
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      return NextResponse.json(
        { error: `Piston API error: ${text}` },
        { status: response.status }
      );
    }

    const data = await response.json();

    return NextResponse.json({
      stdout: data.run?.stdout || '',
      stderr: data.run?.stderr || data.compile?.stderr || '',
      exitCode: data.run ? (data.run.code ?? 1) : (data.compile?.code || 1),
      time: data.run?.wall_time ? `${data.run.wall_time}ms` : '—',
      language,
    });
  } catch (err) {
    console.error('Execute error:', err);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { promisify } from 'node:util';
import { NextRequest, NextResponse } from 'next/server';
import { isProjectFileList, type ProjectFile } from '@/lib/project-actions';

const image = 'node:24-bookworm';
const docker = promisify(execFile);
const containerScript = `
  const fs = require('node:fs');
  const path = require('node:path');
  const { spawnSync } = require('node:child_process');
  const { command, files } = JSON.parse(fs.readFileSync(0, 'utf8'));
  for (const file of files) {
    fs.mkdirSync(path.dirname(file.name), { recursive: true });
    fs.writeFileSync(file.name, file.content);
  }
  const result = spawnSync('timeout', ['-k', '2s', '20s', 'bash', '-c', command], {
    encoding: 'utf8',
    maxBuffer: 65536,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let stderr = result.stderr || '';
  if (result.error) stderr += '\\n' + result.error.message;
  if (result.status === 124) stderr += '\\nCommand timed out after 20 seconds.';
  const changes = [];
  const originals = new Map(files.map((file) => [file.name, file.content]));
  let entries = 0;
  let bytes = 0;
  let skipped = false;
  function collect(directory, prefix = '', depth = 0) {
    for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
      if (++entries > 2000) { skipped = true; return; }
      if (!/^[a-z0-9_][a-z0-9_. -]*$/i.test(entry.name) || /[. ]$/.test(entry.name) ||
          /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\\.|$)/i.test(entry.name) || entry.name === 'node_modules') continue;
      const name = prefix + entry.name;
      const location = path.join(directory, entry.name);
      if (entry.isDirectory() && depth < 8) collect(location, name + '/', depth + 1);
      if (!entry.isFile() || name.length > 240) continue;
      const length = fs.statSync(location).size;
      if (length > 512000) { skipped = true; continue; }
      const raw = fs.readFileSync(location);
      const content = raw.toString('utf8');
      if (raw.includes(0) || !Buffer.from(content).equals(raw) || content === originals.get(name)) continue;
      if (changes.length >= 100 || bytes + length > 512000) { skipped = true; continue; }
      changes.push({ name, content });
      bytes += length;
    }
  }
  if (result.status === 0) {
    collect('.');
    if (files.some((file) => !fs.existsSync(file.name))) stderr += '\\nTerminal deletions stay in the container.';
    if (skipped) stderr += '\\nSome files exceeded the workspace import limits.';
  }
  process.stdout.write(JSON.stringify({ stdout: result.stdout || '', stderr, exitCode: result.status ?? 1, changes }));
`;

let active = false;

export async function POST(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
      req.headers.get('origin') !== `http://${host}`) {
    return NextResponse.json({ error: 'The terminal is available from the local IDE only.' }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  if (!body || typeof body.command !== 'string' || !body.command.trim() ||
      body.command.length > 4000 || !isProjectFileList(body.files)) {
    return NextResponse.json({ error: 'Invalid terminal command or project files.' }, { status: 400 });
  }
  if (active) {
    return NextResponse.json({ error: 'A terminal command is already running.' }, { status: 409 });
  }

  active = true;
  try {
    await prepareTerminal();
    return NextResponse.json(await run(body.command, body.files));
  } catch {
    return NextResponse.json({ error: 'The IDE could not automatically start Docker or download the terminal image. Check Docker Desktop and its network connection.' }, { status: 503 });
  } finally {
    active = false;
  }
}

async function prepareTerminal() {
  const options = { timeout: 15000, windowsHide: true };
  async function checkEngine() {
    const info = await docker('docker', ['info', '--format', '{{.OSType}}'], options);
    if (info.stdout.trim() !== 'linux') throw new Error('Linux containers are required.');
  }
  try {
    await checkEngine();
  } catch {
    if (process.platform !== 'win32' && process.platform !== 'darwin') throw new Error('Docker is unavailable.');
    await docker('docker', ['desktop', 'start'], { ...options, timeout: 120000 });
    for (let attempt = 0; attempt < 15; attempt++) {
      try {
        await checkEngine();
        break;
      } catch (error) {
        if (attempt === 14) throw error;
        await new Promise((resolve) => setTimeout(resolve, 2000));
      }
    }
  }
  try {
    await docker('docker', ['image', 'inspect', image], options);
  } catch {
    await docker('docker', ['pull', image], { ...options, timeout: 300000 });
  }
}

function run(command: string, files: ProjectFile[]) {
  const name = `web-ide-${randomUUID()}`;
  const start = Date.now();
  return new Promise((resolve) => {
    const child = execFile('docker', [
      'run', '--rm', '--interactive', '--name', name, '--pull', 'never',
      '--network', 'none', '--read-only', '--cap-drop', 'ALL',
      '--security-opt', 'no-new-privileges', '--pids-limit', '96',
      '--memory', '512m', '--cpus', '1', '--user', '1000:1000',
      '--tmpfs', '/workspace:rw,size=64m,mode=1777',
      '--tmpfs', '/tmp:rw,size=32m,mode=1777', '--env', 'HOME=/tmp',
      '--workdir', '/workspace', image, 'node', '-e', containerScript,
    ], { timeout: 35000, maxBuffer: 4 * 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const result = {
        stdout: '',
        stderr,
        exitCode: error ? (typeof error.code === 'number' ? error.code : 1) : 0,
        time: `${Date.now() - start}ms`,
        language: 'shell',
      };
      if (error?.code === 'ENOENT' || error?.code === 125) {
        result.stderr = `Docker could not start the project terminal. Start Docker and make sure ${image} is installed.\n${stderr}`;
      } else if (error?.killed || error?.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER') {
        result.stderr = stderr + '\nCommand stopped after reaching the terminal time or output limit.';
        execFile('docker', ['rm', '-f', name], { timeout: 5000, windowsHide: true }, () => resolve(result));
        return;
      }
      if (error) {
        resolve(result);
        return;
      }
      try {
        const output = JSON.parse(stdout);
        resolve({ ...result, ...output, changes: isProjectFileList(output.changes) ? output.changes : [] });
      } catch {
        resolve({ ...result, stderr: 'The terminal returned unreadable output.', exitCode: 1 });
      }
    });
    child.stdin?.on('error', () => {});
    child.stdin?.end(JSON.stringify({ command, files }));
  });
}

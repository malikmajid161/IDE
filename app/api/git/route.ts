import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { promisify } from 'node:util';
import { NextRequest, NextResponse } from 'next/server';
import { isProjectFileList, isProjectPath, type ProjectFile } from '@/lib/project-actions';

const execute = promisify(execFile);
const supportedFile = /\.(html?|css|m?js|jsx|ts|tsx|json|md|txt|py|c|h|cpp|java|go|rs|sh|toml|ya?ml|svg)$/i;

export async function POST(req: NextRequest) {
  const host = req.headers.get('host') ?? '';
  if (!/^(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/.test(host) ||
      req.headers.get('origin') !== `http://${host}`) {
    return NextResponse.json({ error: 'Source control is available from the local IDE only.' }, { status: 403 });
  }
  const body = await req.json().catch(() => null);
  try {
    if (body?.action === 'bundle' && isProjectFileList(body.files) && body.files.length) {
      const data = await createBundle(body.files);
      return new Response(new Uint8Array(data), {
        headers: { 'Content-Type': 'application/octet-stream', 'Content-Disposition': 'attachment; filename="web-workspace.bundle"' },
      });
    }
    if (body?.action === 'import' && typeof body.repository === 'string') {
      const repo = body.repository.trim().match(/^(?:https:\/\/github\.com\/)?([a-z0-9-]+)\/([a-z0-9_.-]+?)(?:\.git)?\/?$/i);
      if (!repo || repo[2] === '.' || repo[2] === '..') {
        return NextResponse.json({ error: 'Enter a GitHub repository URL or owner/repository.' }, { status: 400 });
      }
      const repository = repo[1] + '/' + repo[2];
      const occupied = new Set<string>(Array.isArray(body.existingNames)
        ? body.existingNames.filter(isProjectPath).map((name: string) => name.toLowerCase()) : []);
      const files = await importRepository(repository, occupied);
      return NextResponse.json({ repository, files });
    }
    return NextResponse.json({ error: 'Invalid source control request.' }, { status: 400 });
  } catch (error) {
    const message = error instanceof GitHubError ? error.message : 'Source control failed. Check the repository or local Git installation.';
    return NextResponse.json({ error: message }, { status: 502 });
  }
}

async function createBundle(files: ProjectFile[]) {
  const root = await mkdtemp(join(tmpdir(), 'web-ide-git-'));
  try {
    const cwd = join(root, 'project');
    await mkdir(cwd);
    for (const file of files) {
      const destination = join(cwd, ...file.name.split('/'));
      await mkdir(dirname(destination), { recursive: true });
      await writeFile(destination, file.content, { flag: 'wx' });
    }
    const git = (...args: string[]) => execute('git', [
      '-c', 'core.hooksPath=' + join(root, 'disabled-hooks'),
      '-c', 'commit.gpgSign=false', '-c', 'user.name=Web IDE', '-c', 'user.email=web-ide@localhost',
      ...args,
    ], { cwd, timeout: 10000, windowsHide: true, env: {
      ...process.env,
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_GLOBAL: join(root, 'empty-git-config'),
    } });
    await git('init', '--initial-branch=main', '--template=');
    await git('add', '--force', '--all');
    await git('commit', '-m', 'Export IDE workspace');
    const bundle = join(root, 'workspace.bundle');
    await git('bundle', 'create', bundle, 'HEAD', 'main');
    return await readFile(bundle);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

class GitHubError extends Error {}

async function importRepository(repository: string, occupied: Set<string>) {
  const token = process.env.GITHUB_TOKEN?.trim();
  if (!token) return importPublicRepository(repository, occupied);
  const base = 'https://api.github.com/repos/' + repository;
  const signal = AbortSignal.timeout(30000);
  async function github(path: string, accept = 'application/vnd.github+json') {
    const response = await fetch(base + path, { signal, redirect: 'error', headers: {
      Accept: accept,
      Authorization: `Bearer ${token}`,
    } });
    if (!response.ok) throw new GitHubError(`GitHub returned HTTP ${response.status}. Check the URL or repository access.`);
    return response;
  }
  const data = await (await github('/git/trees/HEAD?recursive=1')).json();
  return collectFiles(data.tree ?? [], occupied, async (sha) =>
    (await github('/git/blobs/' + sha, 'application/vnd.github.raw+json')).text()
  );
}

async function importPublicRepository(repository: string, occupied: Set<string>) {
  const root = await mkdtemp(join(tmpdir(), 'web-ide-import-'));
  try {
    const git = (...args: string[]) => execute('git', ['-c', 'credential.helper=', ...args], {
      cwd: root, timeout: 25000, maxBuffer: 2 * 1024 * 1024, windowsHide: true, env: {
        ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_CONFIG_NOSYSTEM: '1',
        GIT_CONFIG_GLOBAL: join(root, 'empty-git-config'),
      },
    });
    await git('clone', '--quiet', '--bare', '--depth=1', '--filter=blob:limit=96k', '--template=',
      '--', 'https://github.com/' + repository + '.git', 'repository.git');
    const tree = await git('--git-dir=repository.git', 'ls-tree', '-rlz', 'HEAD');
    const entries = tree.stdout.split('\0').flatMap((line) => {
      const match = line.match(/^(\d+) (blob) ([a-f0-9]{40}) +([0-9]+)\t([\s\S]+)$/);
      return match ? [{ mode: match[1], type: match[2], sha: match[3], size: Number(match[4]), path: match[5] }] : [];
    });
    return await collectFiles(entries, occupied, async (sha) =>
      (await git('--git-dir=repository.git', 'cat-file', 'blob', sha)).stdout
    );
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

async function collectFiles(
  entries: { mode: string; type: string; sha: string; size: number; path: string }[],
  occupied: Set<string>,
  readBlob: (sha: string) => Promise<string>,
) {
  const files: ProjectFile[] = [];
  let size = 0;
  for (const item of entries) {
    if (item.type !== 'blob' || !['100644', '100755'].includes(item.mode) ||
        !isProjectPath(item.path) || !supportedFile.test(item.path) ||
        !/^[a-f0-9]{40}$/i.test(item.sha) || item.size > 96000) continue;
    const path = item.path.toLowerCase();
    if ([...occupied].some((name) => name === path || name.startsWith(path + '/') || path.startsWith(name + '/'))) continue;
    if (files.length >= 25 || size + item.size > 300000) break;
    const content = await readBlob(item.sha);
    if (content.includes('\0')) continue;
    files.push({ name: item.path, content });
    occupied.add(path);
    size += content.length;
  }
  if (!files.length) throw new GitHubError('No supported new text files were found in this repository.');
  return files;
}

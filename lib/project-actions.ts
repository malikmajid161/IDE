export interface ProjectFile {
  name: string;
  content: string;
}

export interface ProjectAction {
  files: ProjectFile[];
  deleteFiles: string[];
  runFile: string;
  command: string;
  provider: 'Gemini' | 'Groq';
}

export function isProjectDeletionList(value: unknown, files: ProjectFile[], changes: ProjectFile[]): value is string[] {
  if (!Array.isArray(value) || value.length > files.length) return false;
  const existing = new Set(files.map(({ name }) => name));
  const written = new Set(changes.map(({ name }) => name.toLowerCase()));
  return new Set(value).size === value.length &&
    value.every((name) => isProjectPath(name) && existing.has(name) && !written.has(name.toLowerCase()));
}

export function isProjectPath(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 240 && value.split('/').every(
    (part) => /^[a-z0-9_][a-z0-9_. -]*$/i.test(part) && !/[. ]$/.test(part) &&
      !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(part)
  );
}

export function isProjectFileList(value: unknown): value is ProjectFile[] {
  if (!Array.isArray(value) || value.length > 100) return false;
  let size = 0;
  const paths = new Set<string>();
  for (const file of value) {
    if (!file || !isProjectPath(file.name) || typeof file.content !== 'string') return false;
    const path = file.name.toLowerCase();
    if (paths.has(path)) return false;
    paths.add(path);
    size += file.content.length;
    if (size > 512000) return false;
  }
  return [...paths].every((path) => {
    const parts = path.split('/');
    return parts.every((_, index) => index === 0 || !paths.has(parts.slice(0, index).join('/')));
  });
}

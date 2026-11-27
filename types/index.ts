export interface FileNode {
  id: string;
  name: string;
  type: 'file' | 'folder';
  content: string;
  children: FileNode[];
  language: string;
  parentId: string | null;
}

export interface Tab {
  id: string;
  fileId: string;
  name: string;
  isDirty: boolean;
}

export interface ExecutionResult {
  stdout: string;
  stderr: string;
  exitCode: number;
  time: string;
  language: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
}

export type Language = 'python' | 'javascript' | 'typescript' | 'cpp' | 'java' | 'go' | 'rust';

export const LANGUAGE_MAP: Record<string, string> = {
  py: 'python',
  js: 'javascript',
  jsx: 'javascript',
  ts: 'typescript',
  tsx: 'typescript',
  cpp: 'cpp',
  c: 'c',
  java: 'java',
  go: 'go',
  rs: 'rust',
  html: 'html',
  css: 'css',
  json: 'json',
  md: 'markdown',
  sh: 'shell',
};

export const PISTON_LANGUAGE_MAP: Record<string, { language: string; version: string }> = {
  python: { language: 'python', version: '3.10.0' },
  javascript: { language: 'javascript', version: '18.15.0' },
  typescript: { language: 'typescript', version: '5.0.3' },
  cpp: { language: 'c++', version: '10.2.0' },
  c: { language: 'c', version: '10.2.0' },
  java: { language: 'java', version: '15.0.2' },
  go: { language: 'go', version: '1.16.2' },
  rust: { language: 'rust', version: '1.50.0' },
};

export const DEFAULT_FILES: FileNode[] = [
  {
    id: 'web-home',
    name: 'index.html',
    type: 'file',
    content: `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>Web preview</title>
    <link rel="stylesheet" href="./style.css">
    <script src="./web.js" defer></script>
  </head>
  <body>
    <main>
      <h1>Hello, web!</h1>
      <button type="button">Count clicks</button>
      <p aria-live="polite">Clicks: 0</p>
    </main>
  </body>
</html>
`,
    children: [],
    language: 'html',
    parentId: null,
  },
  {
    id: 'web-style',
    name: 'style.css',
    type: 'file',
    content: `body { padding: 2rem; background: #edf4ff; color: #142a45; font-family: system-ui; }
button { padding: .5rem 1rem; color: white; background: #195ac0; border: 0; border-radius: .4rem; cursor: pointer; }
`,
    children: [],
    language: 'css',
    parentId: null,
  },
  {
    id: 'web-script',
    name: 'web.js',
    type: 'file',
    content: `let clicks = 0;
document.querySelector('button').addEventListener('click', () => {
  clicks += 1;
  document.querySelector('p').textContent = 'Clicks: ' + clicks;
});
`,
    children: [],
    language: 'javascript',
    parentId: null,
  },
  {
    id: 'f1',
    name: 'main.py',
    type: 'file',
    content: `# Welcome to AI Web IDE
# Press Ctrl+Enter or click Run to execute

def greet(name):
    return f"Hello, {name}!"

names = ["World", "Pakistan", "AI"]
for name in names:
    print(greet(name))

# Try the AI assistant on the right panel!
`,
    children: [],
    language: 'python',
    parentId: null,
  },
  {
    id: 'f2',
    name: 'script.js',
    type: 'file',
    content: `// JavaScript example
const fibonacci = (n) => {
  if (n <= 1) return n;
  return fibonacci(n - 1) + fibonacci(n - 2);
};

for (let i = 0; i <= 10; i++) {
  console.log(\`fib(\${i}) = \${fibonacci(i)}\`);
}
`,
    children: [],
    language: 'javascript',
    parentId: null,
  },
  {
    id: 'f3',
    name: 'hello.cpp',
    type: 'file',
    content: `#include <iostream>
#include <vector>
#include <string>

int main() {
    std::vector<std::string> languages = {"Python", "JavaScript", "C++"};

    for (const auto& lang : languages) {
        std::cout << "Hello from " << lang << "!" << std::endl;
    }

    return 0;
}
`,
    children: [],
    language: 'cpp',
    parentId: null,
  },
];

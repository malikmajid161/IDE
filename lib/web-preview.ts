import type { FileNode } from '@/types';

const workspace = 'https://workspace.invalid/';
const assets = [
  { selector: 'link[rel~="stylesheet"][href]', attribute: 'href', language: 'css', mime: 'text/css' },
  { selector: 'script[src]', attribute: 'src', language: 'javascript', mime: 'text/javascript' },
];

export function buildWebPreview(active: FileNode, files: FileNode[]) {
  const parser = new DOMParser();
  const pages = active.language === 'html'
    ? [active]
    : files.filter((file) => file.language === 'html');

  for (const page of pages) {
    const doc = parser.parseFromString(page.content, 'text/html');
    let usesActiveFile = page.id === active.id;
    for (const { selector, attribute, language, mime } of assets) {
      for (const element of doc.querySelectorAll(selector)) {
        const entryUrl = new URL(page.name.split('/').map(encodeURIComponent).join('/'), workspace);
        const path = URL.parse(element.getAttribute(attribute) ?? '', entryUrl);
        if (!path || path.origin + '/' !== workspace) continue;
        const file = files.find((candidate) =>
          candidate.language === language &&
          candidate.name.split('/').map(encodeURIComponent).join('/') === path.pathname.slice(1));
        if (!file) continue;
        usesActiveFile ||= file.id === active.id;
        element.setAttribute(attribute, asDataUrl(mime, file.content));
      }
    }
    if (usesActiveFile) return '<!doctype html>' + doc.documentElement.outerHTML;
  }

  if (active.language === 'css') {
    return `<!doctype html><link rel="stylesheet" href="${asDataUrl('text/css', active.content)}">
      <main><h1>CSS preview</h1><p>Link this stylesheet from an HTML file to preview your own markup.</p>
      <button type="button">Example button</button></main>`;
  }

  const consoleScript = `
    for (const level of ['log', 'info', 'warn', 'error']) {
      const write = console[level].bind(console);
      console[level] = (...values) => {
        write(...values);
        document.querySelector('pre').append(values.map(String).join(' ') + '\\n');
      };
    }
    addEventListener('error', (event) => console.error(event.message));
  `;
  return `<!doctype html><pre aria-label="JavaScript output"></pre><script>${consoleScript}</script>
    <script src="${asDataUrl('text/javascript', active.content)}"></script>`;
}

function asDataUrl(mime: string, content: string) {
  return `data:${mime};charset=utf-8,${encodeURIComponent(content.toWellFormed())}`;
}

'use client';

import { useState, useEffect, useRef } from 'react';
import dynamic from 'next/dynamic';
import { v4 as uuidv4 } from 'uuid';
import { FileNode, Tab, ExecutionResult, LANGUAGE_MAP, DEFAULT_FILES } from '@/types';
import FileExplorer from '@/components/FileExplorer';
import TabBar from '@/components/TabBar';
import Terminal from '@/components/Terminal';
import AIPanel from '@/components/AIPanel';
import { runPython } from '@/lib/run-python';
import { buildWebPreview } from '@/lib/web-preview';
import { isProjectDeletionList, isProjectFileList, type ProjectAction, type ProjectFile } from '@/lib/project-actions';
import { recordEdits, type EditEvent } from '@/lib/edit-history';
import EditHistory from '@/components/EditHistory';
import SourceControl from '@/components/SourceControl';
import AccountPanel from '@/components/AccountPanel';
import {
  PlayIcon,
  Loader2Icon,
  GitBranchIcon,
  HistoryIcon,
  UserIcon,
  Layers3Icon,
  PanelLeftIcon,
  MessageSquareIcon,
  PanelBottomIcon,
  RefreshCwIcon,
} from 'lucide-react';

type UpdateState = { status: string; detail?: string; version?: string };
declare global {
  interface Window {
    workbenchDesktop?: {
      getUpdateState: () => Promise<UpdateState>;
      checkForUpdates: () => Promise<UpdateState>;
      installUpdate: () => Promise<void>;
      onUpdateStatus: (listener: (state: UpdateState) => void) => () => void;
    };
  }
}

const EditorPane = dynamic(() => import('@/components/EditorPane'), { ssr: false });

export default function IDEPage() {
  const [files, setFiles] = useState<FileNode[]>(DEFAULT_FILES);
  const latestFiles = useRef(files);
  const historyQueue = useRef(Promise.resolve());
  const accountRevision = useRef(0);
  const accountSyncBlocked = useRef(false);
  const [accountUser, setAccountUser] = useState<string | null>(null);
  const [sessionReady, setSessionReady] = useState(false);
  const [historyRevision, setHistoryRevision] = useState(0);
  const [panel, setPanel] = useState<'history' | 'git' | 'account' | null>(null);
  const [storageError, setStorageError] = useState('');
  const [tabs, setTabs] = useState<Tab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [executionResult, setExecutionResult] = useState<ExecutionResult | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const executionLock = useRef(false);
  const [showExplorer, setShowExplorer] = useState(true);
  const [showAI, setShowAI] = useState(true);
  const [showTerminal, setShowTerminal] = useState(true);
  const [preview, setPreview] = useState<{ html: string; revision: number } | null>(null);
  const [updateState, setUpdateState] = useState<UpdateState>({ status: 'idle' });

  useEffect(() => {
    const desktop = window.workbenchDesktop;
    if (!desktop) return;
    void desktop.getUpdateState().then(setUpdateState);
    return desktop.onUpdateStatus(setUpdateState);
  }, []);

  // Active file derived from active tab
  const activeTab = tabs.find((t) => t.id === activeTabId) || null;
  const activeFile = activeTab ? files.find((f) => f.id === activeTab.fileId) || null : null;

  useEffect(() => {
    if (activeTabId && !activeTab) setActiveTabId(tabs.at(-1)?.id ?? null);
  }, [activeTabId, activeTab, tabs]);

  // Open initial file on mount
  useEffect(() => {
    if (window.matchMedia('(max-width: 760px)').matches) {
      setShowExplorer(false);
      setShowAI(false);
    }
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch('/api/account', { cache: 'no-store', signal: controller.signal });
        if (!response.ok) throw new Error('Account workspace could not be loaded.');
        const account = await response.json();
        if (controller.signal.aborted) return;
        let stored = account.files;
        if (account.user) {
          setAccountUser(account.user);
          accountRevision.current = account.revision;
        } else {
          try { stored = JSON.parse(localStorage.getItem('web-ide-project') ?? 'null'); }
          catch { setStorageError('Saved guest workspace could not be loaded.'); }
        }
        const initialFiles = isProjectFileList(stored) ? stored.map(workspaceFile) : DEFAULT_FILES;
        latestFiles.current = initialFiles;
        setFiles(initialFiles);
        if (initialFiles.length) openFile(initialFiles[0]);
        setSessionReady(true);
      } catch {
        if (!controller.signal.aborted) setStorageError('Workspace could not be loaded. Reload to try again.');
      }
    })();
    return () => controller.abort();
  }, []);

  function replaceFiles(next: FileNode[], source: EditEvent['source']) {
    const before = latestFiles.current;
    const paths = new Set([...before, ...next].map((file) => file.name));
    const events: EditEvent[] = [];
    const at = new Date().toISOString();
    for (const name of paths) {
      const oldCode = before.find((file) => file.name === name)?.content ?? null;
      const newCode = next.find((file) => file.name === name)?.content ?? null;
      if (oldCode !== newCode) events.push({ name, before: oldCode, after: newCode, source, at });
    }
    if (!events.length) return;
    latestFiles.current = next;
    setFiles(next);
    const snapshot = next.map(({ name, content }) => ({ name, content }));
    if (accountUser) {
      historyQueue.current = historyQueue.current.then(async () => {
        if (accountSyncBlocked.current) return;
        try {
          const response = await fetch('/api/workspace', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ files: snapshot, source, revision: accountRevision.current }),
          });
          const result = await response.json();
          if (!response.ok) throw new Error(result.error);
          accountRevision.current = result.revision;
          setHistoryRevision((revision) => revision + 1);
        } catch (error) {
          accountSyncBlocked.current = true;
          setStorageError(error instanceof Error ? error.message : 'Account save failed.');
        }
      });
      return;
    }
    try {
      localStorage.setItem('web-ide-project', JSON.stringify(snapshot));
    } catch {
      setStorageError('The browser could not save the workspace.');
    }
    historyQueue.current = historyQueue.current.then(() => recordEdits(events)).then(
      () => setHistoryRevision((revision) => revision + 1),
      () => setStorageError('An edit could not be recorded in browser history.'),
    );
  }

  // Keyboard shortcuts
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        runCode();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === 's') {
        e.preventDefault();
        // Auto-save (content already tracked in state)
        if (activeTab) {
          setTabs((prev) =>
            prev.map((t) => (t.id === activeTab.id ? { ...t, isDirty: false } : t))
          );
        }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [activeFile, activeTab, files, isRunning]);

  const openFile = (file: FileNode) => {
    const existing = tabs.find((t) => t.fileId === file.id);
    if (existing) {
      setActiveTabId(existing.id);
      return;
    }
    const newTab: Tab = {
      id: uuidv4(),
      fileId: file.id,
      name: file.name,
      isDirty: false,
    };
    setTabs((prev) => [...prev, newTab]);
    setActiveTabId(newTab.id);
  };

  const closeTab = (tabId: string) => {
    const idx = tabs.findIndex((t) => t.id === tabId);
    const newTabs = tabs.filter((t) => t.id !== tabId);
    setTabs(newTabs);
    if (activeTabId === tabId) {
      if (newTabs.length > 0) {
        const nextIdx = Math.min(idx, newTabs.length - 1);
        setActiveTabId(newTabs[nextIdx].id);
      } else {
        setActiveTabId(null);
      }
    }
  };

  const handleEditorChange = (value: string, source: EditEvent['source'] = 'Student') => {
    if (!activeTab) return;
    replaceFiles(latestFiles.current.map((f) => (f.id === activeTab.fileId ? { ...f, content: value } : f)), source);
    setTabs((prev) =>
      prev.map((t) => (t.id === activeTab.id ? { ...t, isDirty: true } : t))
    );
  };

  const addFile = (name: string) => {
    const newFile = workspaceFile({ name, content: '' });
    newFile.content = getDefaultContent(newFile.language, name);
    const next = [...latestFiles.current, newFile];
    if (!isProjectFileList(next)) {
      setStorageError('Choose a unique project filename, such as index.html or src/script.js.');
      return;
    }
    setStorageError('');
    replaceFiles(next, 'Student');
    openFile(newFile);
  };

  const deleteFile = (id: string) => {
    const tab = tabs.find((t) => t.fileId === id);
    if (tab) closeTab(tab.id);
    replaceFiles(latestFiles.current.filter((f) => f.id !== id), 'Student');
  };

  const runCode = async (target = activeFile, project = latestFiles.current) => {
    if (!target || executionLock.current) return;
    const { language, content } = target;

    if (['html', 'css', 'javascript'].includes(language)) {
      const html = buildWebPreview(target, project);
      setPreview((previous) => ({ html, revision: (previous?.revision ?? 0) + 1 }));
      return;
    }

    const runnable = ['python', 'typescript', 'cpp', 'c', 'java', 'go', 'rust'];
    if (!runnable.includes(language)) {
      setExecutionResult({
        stdout: '',
        stderr: `Language "${language}" cannot be executed.`,
        exitCode: 1,
        time: '—',
        language,
      });
      setShowTerminal(true);
      return;
    }

    executionLock.current = true;
    setIsRunning(true);
    setShowTerminal(true);

    try {
      if (language === 'python') {
        setExecutionResult(await runPython(content));
        return;
      }

      const res = await fetch('/api/execute', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: content, language }),
      });
      const data = await res.json();
      if (data.error) {
        setExecutionResult({
          stdout: '',
          stderr: data.error,
          exitCode: 1,
          time: '—',
          language,
        });
      } else {
        setExecutionResult(data);
      }
    } catch {
      setExecutionResult({
        stdout: '',
        stderr: language === 'python'
          ? 'Could not start the Python interpreter.'
          : 'Network error. Check your connection.',
        exitCode: 1,
        time: '—',
        language,
      });
    } finally {
      executionLock.current = false;
      setIsRunning(false);
    }
  };

  const runCommand = async (command: string, project = latestFiles.current, source: EditEvent['source'] = 'Student') => {
    if (executionLock.current) return false;
    executionLock.current = true;
    setIsRunning(true);
    setShowTerminal(true);
    try {
      const response = await fetch('/api/terminal', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ command, files: project.map(({ name, content }) => ({ name, content })) }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      let stderr = result.stderr;
      let stdout = '$ ' + command + '\n' + result.stdout;
      if (isProjectFileList(result.changes) && result.changes.length) {
        const changes: ProjectFile[] = result.changes;
        const conflict = changes.some(({ name }) => {
          const matches = (file: FileNode) => file.name.toLowerCase() === name.toLowerCase();
          return latestFiles.current.find(matches)?.content !== project.find(matches)?.content;
        });
        if (conflict || !mergeProject(changes, source)) {
          stderr += '\nTerminal file updates were skipped because they conflict with the current workspace.';
        } else {
          stdout += '\nUpdated workspace files: ' + changes.map(({ name }) => name).join(', ');
        }
      }
      setExecutionResult({ ...result, stderr, stdout });
      return result.exitCode === 0;
    } catch (error) {
      setExecutionResult({ stdout: '$ ' + command, stderr: error instanceof Error ? error.message : 'Terminal failed.',
        language: 'shell', time: '—', exitCode: 1 });
      return false;
    } finally {
      executionLock.current = false;
      setIsRunning(false);
    }
  };

  function mergeProject(changes: ProjectFile[], source: EditEvent['source'], deletions: string[] = []) {
    const removed = new Set(deletions);
    const next = latestFiles.current.filter((file) => !removed.has(file.name));
    for (const change of changes) {
      const index = next.findIndex((file) => file.name.toLowerCase() === change.name.toLowerCase());
      if (index === -1) next.push(workspaceFile(change));
      else next[index] = { ...next[index], content: change.content };
    }
    if (!isProjectFileList(next)) return null;
    replaceFiles(next, source);
    if (removed.size) {
      const keptIds = new Set(next.map(({ id }) => id));
      setTabs((previous) => previous.filter((tab) => keptIds.has(tab.fileId)));
      setPreview(null);
    }
    return next;
  }

  async function applyProjectAction(action: ProjectAction) {
    const provider = action.provider === 'Groq' ? 'Groq' : 'Gemini';
    if (!isProjectFileList(action.files) || !isProjectDeletionList(action.deleteFiles, files, action.files)) {
      return `${provider} returned invalid project files.`;
    }
    const current = latestFiles.current;
    const touched = [...action.files.map(({ name }) => name), ...action.deleteFiles];
    const conflict = touched.find((name) => {
      const matching = (file: FileNode) => file.name.toLowerCase() === name.toLowerCase();
      const before = files.find(matching);
      const now = current.find(matching);
      return before?.id !== now?.id || before?.content !== now?.content;
    });
    if (conflict) return `The project changed while ${provider} was working. No edits were applied because ${conflict} changed.`;
    const next = mergeProject(action.files, provider, action.deleteFiles);
    if (!next) return 'The requested files conflict with existing project paths or exceed the workspace size limit.';
    const target = next.find((file) => file.name === action.runFile);
    const selected = target ?? next.find((file) => file.name === action.files[0]?.name);
    if (selected) openFile(selected);
    const created = action.files.filter(({ name }) =>
      !current.some((file) => file.name.toLowerCase() === name.toLowerCase()));
    const updated = action.files.filter((file) => !created.includes(file));
    const status = [];
    if (created.length) status.push(`Created ${created.map(({ name }) => name).join(', ')}.`);
    if (updated.length) status.push(`Updated ${updated.map(({ name }) => name).join(', ')}.`);
    if (action.deleteFiles.length) status.push(`Deleted ${action.deleteFiles.join(', ')}. Restore from Edit history.`);
    if (target && (!action.command || ['html', 'css', 'javascript'].includes(target.language))) {
      if (executionLock.current) status.push('Run skipped because another task is running.');
      else await runCode(target, next);
    }
    if (action.command) status.push(await runCommand(action.command, next, provider)
      ? 'Terminal command completed.' : 'Terminal command did not complete successfully. See the terminal.');
    return status.join(' ');
  }

  const getLanguageLabel = () => {
    if (!activeFile) return '';
    return activeFile.language.charAt(0).toUpperCase() + activeFile.language.slice(1);
  };

  if (!sessionReady) {
    return <div className="work-shell flex h-screen items-center justify-center text-sm" role="status">
      {storageError || 'Loading workspace…'}
    </div>;
  }

  return (
    <div className="work-shell h-screen flex flex-col overflow-hidden">
      {/* ── TOP BAR ── */}
      <div className="work-toolbar flex items-center px-4 gap-3 shrink-0">
        <div className="work-brand">
          <span className="work-mark"><Layers3Icon size={17} /></span>
          <span>Workbench</span>
        </div>

        <div className="work-nav">
          <button onClick={() => setPanel('git')}><GitBranchIcon size={14} /> Git &amp; GitHub</button>
          <button onClick={() => setPanel('history')}><HistoryIcon size={14} /> Edit history</button>
        </div>
        <button className="work-toggle work-account" onClick={() => setPanel('account')} aria-label="Workbench account"
          title={accountUser ? `Account: ${accountUser}` : 'Sign in or create an account'}>
          <UserIcon size={15} /><span>{accountUser ?? 'Account'}</span>
        </button>

        {/* Panel toggles */}
        <button
          onClick={() => {
            if (window.matchMedia('(max-width: 760px)').matches && !showExplorer) setShowAI(false);
            setShowExplorer((v) => !v);
          }}
          className="work-toggle"
          aria-pressed={showExplorer}
          title="Project files"
          aria-label="Project files"
        >
          <PanelLeftIcon size={15} />
        </button>
        <button
          onClick={() => setShowTerminal((v) => !v)}
          className="work-toggle"
          aria-pressed={showTerminal}
          title="Output and terminal"
          aria-label="Output and terminal"
        >
          <PanelBottomIcon size={15} />
        </button>
        <button
          onClick={() => {
            if (window.matchMedia('(max-width: 760px)').matches && !showAI) setShowExplorer(false);
            setShowAI((v) => !v);
          }}
          className="work-toggle"
          aria-pressed={showAI}
          title="AI workspace"
          aria-label="AI workspace"
        >
          <MessageSquareIcon size={15} />
          <span className="work-agent-label">AI</span>
        </button>

        <div className="flex-1" />

        <button className="work-toggle" aria-label={updateState.status === 'ready' ? 'Restart to update' : 'Refresh or check for updates'}
          title={updateState.status === 'ready' ? 'Restart to install update' : `Refresh / check updates${updateState.version ? ` · v${updateState.version}` : ''}`}
          onClick={async () => {
            const desktop = window.workbenchDesktop;
            if (!desktop) { window.location.reload(); return; }
            if (updateState.status === 'ready') { await desktop.installUpdate(); return; }
            setUpdateState({ ...updateState, status: 'checking' });
            await desktop.checkForUpdates();
          }}>
          <RefreshCwIcon size={15} className={['checking', 'downloading'].includes(updateState.status) ? 'animate-spin' : ''} />
          <span className="hidden lg:inline">{updateState.status === 'ready' ? 'Restart to update' :
            updateState.status === 'checking' ? 'Checking…' : updateState.status === 'downloading' ? 'Downloading…' :
            updateState.status === 'current' ? 'Up to date' : updateState.status === 'error' ? 'Update failed' : 'Refresh / update'}</span>
        </button>

        {/* Language indicator */}
        {activeFile && (
          <span className="text-[12px] text-[#888] hidden sm:block">{getLanguageLabel()}</span>
        )}

        {/* Run button */}
        <button
          onClick={() => runCode()}
          disabled={isRunning || !activeFile}
          className="work-run flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
          title="Run (Ctrl+Enter)"
        >
          {isRunning ? (
            <Loader2Icon size={13} className="animate-spin" />
          ) : (
            <PlayIcon size={13} fill="currentColor" />
          )}
          <span>{isRunning ? 'Running' : 'Run'}</span>
        </button>
      </div>

      {/* ── MAIN AREA ── */}
      <div className="work-grid flex-1 flex overflow-hidden">
        {/* File Explorer */}
        {showExplorer && (
          <div className="work-files shrink-0 overflow-hidden">
            <FileExplorer
              files={files}
              activeFileId={activeFile?.id || null}
              onSelectFile={openFile}
              onAddFile={addFile}
              onDeleteFile={deleteFile}
            />
          </div>
        )}

        {/* Center: Editor + Terminal */}
        <div className="work-editor flex-1 flex flex-col overflow-hidden">
          {/* Tabs */}
          <TabBar
            tabs={tabs}
            activeTabId={activeTabId}
            onSelectTab={setActiveTabId}
            onCloseTab={closeTab}
          />

          {/* Editor */}
          <div className={`flex-1 overflow-hidden ${showTerminal ? 'h-[60%]' : 'h-full'}`}
               style={{ flexBasis: showTerminal ? '60%' : '100%' }}>
            <div className={`work-split grid h-full${preview ? ' has-preview' : ''}`}>
              <div className="min-h-0 min-w-0">
                <EditorPane file={activeFile} onChange={handleEditorChange} />
              </div>
              {preview && (
                <section className="work-preview flex min-h-0 min-w-0 flex-col" aria-label="Web preview">
                  <div className="work-preview-header flex items-center justify-between px-3 py-2 text-xs">
                    <span>Web preview</span>
                    <button onClick={() => setPreview(null)} aria-label="Close web preview">Close</button>
                  </div>
                  <iframe key={preview.revision} title="Web preview" sandbox="allow-scripts"
                    srcDoc={preview.html} className="min-h-0 flex-1 bg-white" />
                </section>
              )}
            </div>
          </div>

          {/* Terminal */}
          {showTerminal && (
            <div className="work-output shrink-0">
              <Terminal
                result={executionResult}
                isRunning={isRunning}
                onClear={() => setExecutionResult(null)}
                onCommand={runCommand}
              />
            </div>
          )}
        </div>

        {/* AI Panel */}
        {showAI && (
          <div className="work-assistant shrink-0 overflow-hidden">
            <AIPanel
              currentCode={activeFile?.content || ''}
              currentLanguage={activeFile?.language || 'python'}
              currentFilename={activeFile?.name}
              projectFiles={files.map(({ name, content }) => ({ name, content }))}
              onProjectAction={applyProjectAction}
              onRunProject={async () => {
                const project = latestFiles.current;
                const packageFile = project.find((file) => file.name === 'package.json');
                if (packageFile) {
                  try {
                    const scripts = JSON.parse(packageFile.content).scripts;
                    const script = scripts?.start ? 'start' : scripts?.dev ? 'dev' : null;
                    if (script) {
                      const succeeded = await runCommand(`npm run ${script}`, project);
                      return succeeded ? `Ran npm run ${script}. See the terminal output.`
                        : `npm run ${script} failed. See the terminal output for the error.`;
                    }
                  } catch {}
                }
                const html = project.find((file) => file.name === 'index.html') ?? project.find((file) => file.language === 'html');
                const target = html ?? activeFile;
                if (!target) return 'Open a file or add a project entry point first.';
                await runCode(target, project);
                return `Ran ${target.name}. See the preview or terminal output.`;
              }}
              onInsertCode={(code, provider) => {
                if (activeFile) {
                  handleEditorChange(activeFile.content + '\n' + code, provider);
                }
              }}
            />
          </div>
        )}
      </div>

      {/* ── STATUS BAR ── */}
      <div className="work-footer flex items-center px-4 gap-3 text-[11px] shrink-0">
        <span>{accountUser ? `Workspace: ${accountUser}` : 'Guest workspace'}</span>
        {activeFile && (
          <>
            <span className="opacity-70">|</span>
            <span>{activeFile.name}</span>
            <span className="opacity-70">|</span>
            <span>{getLanguageLabel()}</span>
            {activeTab?.isDirty && <span className="opacity-70">● Unsaved</span>}
          </>
        )}
        <div className="flex-1" />
        <span>Python · AI workspace</span>
      </div>
      {panel === 'history' && <EditHistory revision={historyRevision} account={Boolean(accountUser)} onClose={() => setPanel(null)}
        onRestore={(name, content) => {
          if (latestFiles.current.some((file) => file.name.toLowerCase() === name.toLowerCase())) return false;
          const next = mergeProject([{ name, content }], 'Student');
          const restored = next?.find((file) => file.name === name);
          if (!restored) return false;
          openFile(restored);
          setPanel(null);
          return true;
        }} />}
      {panel === 'account' && <AccountPanel user={accountUser} onClose={() => setPanel(null)}
        beforeSignOut={async () => {
          await historyQueue.current;
          if (accountSyncBlocked.current) throw new Error('This workspace has unsaved edits. Export a Git bundle before leaving.');
        }} />}
      {panel === 'git' && <SourceControl files={files} onClose={() => setPanel(null)}
        onImport={(incoming) => {
          const existing = latestFiles.current;
          const fresh = incoming.filter(({ name }) => !existing.some((file) => file.name.toLowerCase() === name.toLowerCase()));
          return Boolean(mergeProject(fresh, 'GitHub'));
        }} />}
      {storageError && <p className="work-alert" role="status">{storageError}</p>}
    </div>
  );
}

function workspaceFile(file: ProjectFile): FileNode {
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
  return { ...file, id: uuidv4(), type: 'file', language: LANGUAGE_MAP[extension] ?? 'plaintext', children: [], parentId: null };
}

function getDefaultContent(language: string, name: string): string {
  const templates: Record<string, string> = {
    python: `# ${name}\n\ndef main():\n    print("Hello from ${name}!")\n\nmain()\n`,
    javascript: `// ${name}\n\nconst main = () => {\n  console.log("Hello from ${name}!");\n};\n\nmain();\n`,
    typescript: `// ${name}\n\nconst main = (): void => {\n  console.log("Hello from ${name}!");\n};\n\nmain();\n`,
    cpp: `#include <iostream>\n\nint main() {\n    std::cout << "Hello from ${name}!" << std::endl;\n    return 0;\n}\n`,
    java: `public class Main {\n    public static void main(String[] args) {\n        System.out.println("Hello from ${name}!");\n    }\n}\n`,
    html: `<!DOCTYPE html>\n<html lang="en">\n<head>\n  <meta charset="UTF-8">\n  <title>${name}</title>\n</head>\n<body>\n  <h1>Hello World</h1>\n</body>\n</html>\n`,
    css: `/* ${name} */\n\nbody {\n  margin: 0;\n  font-family: sans-serif;\n}\n`,
  };
  return templates[language] || `// ${name}\n`;
}

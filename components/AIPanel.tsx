'use client';

import { useState, useRef, useEffect } from 'react';
import { ChatMessage } from '@/types';
import type { ProjectAction, ProjectFile } from '@/lib/project-actions';
import { SendIcon, Loader2Icon, BotIcon, UserIcon, SparklesIcon } from 'lucide-react';
import { v4 as uuidv4 } from 'uuid';

interface Props {
  currentCode: string;
  currentLanguage: string;
  currentFilename?: string;
  projectFiles: ProjectFile[];
  onProjectAction: (action: ProjectAction) => Promise<string>;
  onRunProject: () => Promise<string>;
  onInsertCode?: (code: string, provider: ProjectAction['provider']) => void;
}

const QUICK_ACTIONS = [
  { label: '🐛 Fix bugs', prompt: 'Find and fix any bugs in this code.', write: true },
  { label: '📖 Explain', prompt: 'Explain what this code does in simple terms.', write: false },
  { label: '⚡ Optimize', prompt: 'Optimize this code for better performance.', write: true },
  { label: '🧪 Add tests', prompt: 'Create separate files with unit tests for this code.', write: true },
];

export default function AIPanel({ currentCode, currentLanguage, currentFilename, projectFiles, onProjectAction, onRunProject, onInsertCode }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: uuidv4(),
      role: 'assistant',
      content:
        'Describe what to build, which files to edit, or what to run in the project terminal.',
    },
  ]);
  const [input, setInput] = useState('');
  const [mode, setMode] = useState<'build' | 'ask'>('build');
  const [isLoading, setIsLoading] = useState(false);
  const [provider, setProvider] = useState<ProjectAction['provider']>('Gemini');
  const [models, setModels] = useState<{ id: string; label: string }[]>([]);
  const [model, setModel] = useState('');
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/ai', { cache: 'no-store', signal: controller.signal })
      .then((response) => response.json())
      .then(({ provider, models, defaultModel }) => {
        if (provider !== 'Groq' && provider !== 'Gemini') return;
        setProvider(provider);
        setModels(models);
        let saved: string | null = null;
        try { saved = localStorage.getItem(`workbench-model-${provider}`); } catch {}
        setModel(models.some((option: { id: string }) => option.id === saved) ? saved : defaultModel);
      })
      .catch(() => {});
    return () => controller.abort();
  }, []);

  const sendMessage = async (content: string, write = false) => {
    if (!content.trim() || isLoading) return;

    const userMsg: ChatMessage = { id: uuidv4(), role: 'user', content };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setInput('');
    setIsLoading(true);

    try {
      if (write && /\b(run|start|execute)\b[\s\S]*\b(project|app|website)\b/i.test(content) &&
          !/\b(build|create|write|fix|edit|change|test)\b/i.test(content)) {
        const reply = await onRunProject();
        setMessages((prev) => [...prev, { id: uuidv4(), role: 'assistant', content: reply }]);
        return;
      }
      const res = await fetch('/api/ai', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          messages: write
            ? [{ role: 'user', content }]
            : newMessages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
          code: currentCode,
          language: currentLanguage,
          filename: currentFilename,
          write,
          model: model || undefined,
          files: write ? projectFiles : undefined,
        }),
      });

      const data = await res.json();

      if (!res.ok) throw new Error(data.error || 'Request failed.');

      let reply: string = data.reply;
      if (write) {
        const summary = await onProjectAction(data);
        reply = summary ? `${summary}\n\n${reply}` : reply;
      }

      setMessages((prev) => [
        ...prev,
        { id: uuidv4(), role: 'assistant', content: reply },
      ]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: uuidv4(),
          role: 'assistant',
          content: err instanceof Error ? err.message : 'Request failed.',
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const renderMessage = (msg: ChatMessage) => {
    // Simple markdown-like rendering for code blocks
    const parts = msg.content.split(/(```[\s\S]*?```)/g);
    return parts.map((part, i) => {
      if (part.startsWith('```')) {
        const lines = part.split('\n');
        const lang = lines[0].replace('```', '').trim();
        const code = lines.slice(1, -1).join('\n');
        return (
          <div key={i} className="my-2">
            <div className="flex items-center justify-between bg-[#1e1e1e] px-3 py-1 rounded-t border border-[#333] border-b-0">
              <span className="text-[10px] text-[#888]">{lang || 'code'}</span>
              {onInsertCode && (
                <button
                  onClick={() => onInsertCode(code, provider)}
                  className="text-[10px] text-[#007acc] hover:text-blue-300 transition-colors"
                >
                  Insert into open file
                </button>
              )}
            </div>
            <pre className="bg-[#1e1e1e] border border-[#333] rounded-b p-3 overflow-x-auto text-[12px] text-[#d4d4d4] leading-relaxed">
              <code>{code}</code>
            </pre>
          </div>
        );
      }
      return (
        <span key={i} className="whitespace-pre-wrap">
          {part}
        </span>
      );
    });
  };

  return (
    <div className="h-full flex flex-col bg-[#1e1e1e]">
      {/* Header */}
      <div className="flex items-center gap-2 px-3 py-2 bg-[#252526] border-b border-[#333]">
        <SparklesIcon size={14} className="text-[#007acc]" />
        <span className="text-sm font-semibold">
          {provider} workspace
        </span>
        {!!models.length && (
          <select aria-label="AI model" className="ml-auto min-w-0 max-w-[60%] rounded-md border border-[#cbd0c2] bg-[#fafaf5] px-2 py-1 text-xs text-[#252821]"
            value={model} disabled={isLoading} onChange={(event) => {
              const selected = event.target.value;
              setModel(selected);
              try { localStorage.setItem(`workbench-model-${provider}`, selected); } catch {}
            }}>
            {models.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </select>
        )}
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto p-3 space-y-3 text-[13px]">
        {messages.map((msg) => (
          <div key={msg.id} className={`flex gap-2 ${msg.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <div
              className={`shrink-0 w-6 h-6 rounded-full flex items-center justify-center ${
                msg.role === 'assistant' ? 'bg-[#007acc]' : 'bg-[#444]'
              }`}
            >
              {msg.role === 'assistant' ? (
                <BotIcon size={12} className="text-white" />
              ) : (
                <UserIcon size={12} className="text-white" />
              )}
            </div>
            <div
              className={`max-w-[85%] rounded-lg px-3 py-2 leading-relaxed ${
                msg.role === 'assistant'
                  ? 'bg-[#252526] text-[#d4d4d4]'
                  : 'bg-[#007acc] text-white'
              }`}
            >
              {renderMessage(msg)}
            </div>
          </div>
        ))}
        {isLoading && (
          <div className="flex gap-2">
            <div className="shrink-0 w-6 h-6 rounded-full bg-[#007acc] flex items-center justify-center">
              <BotIcon size={12} className="text-white" />
            </div>
            <div className="bg-[#252526] rounded-lg px-3 py-2 flex items-center gap-2 text-[#888]">
              <Loader2Icon size={12} className="animate-spin" />
              <span>Thinking...</span>
            </div>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Quick actions */}
      <div className="px-3 py-2 border-t border-[#333] flex flex-wrap gap-1.5">
        {QUICK_ACTIONS.map((action) => (
          <button
            key={action.label}
            onClick={() => sendMessage(action.prompt, action.write)}
            disabled={isLoading}
            className="text-[11px] bg-[#2d2d2d] hover:bg-[#37373d] text-[#ccc] hover:text-white px-2 py-1 rounded transition-colors disabled:opacity-50"
          >
            {action.label}
          </button>
        ))}
      </div>

      {/* Input */}
      <form className="px-3 pb-3 pt-1" onSubmit={(event) => {
        event.preventDefault();
        void sendMessage(input, mode === 'build');
      }}>
        <div className="mb-2 flex gap-1" role="group" aria-label="AI mode">
          <button type="button" aria-pressed={mode === 'build'} onClick={() => setMode('build')}
            className={`rounded-md px-2 py-1 text-xs ${mode === 'build' ? 'bg-[#d5f588] font-semibold' : 'bg-[#eeefe6]'}`}>Build</button>
          <button type="button" aria-pressed={mode === 'ask'} onClick={() => setMode('ask')}
            className={`rounded-md px-2 py-1 text-xs ${mode === 'ask' ? 'bg-[#d5f588] font-semibold' : 'bg-[#eeefe6]'}`}>Ask</button>
        </div>
        <div className="flex gap-2 bg-[#2d2d2d] border border-[#444] rounded-lg overflow-hidden focus-within:border-[#007acc] transition-colors">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={mode === 'build' ? 'Describe what to build or change' : 'Ask about your code'}
            rows={2}
            className="flex-1 bg-transparent text-[13px] text-white px-3 py-2 outline-none resize-none placeholder-[#555]"
          />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <p className="text-[10px] text-[#61665c]">{mode === 'build' ? 'Enter to build' : 'Enter to ask'}</p>
          <button type="submit"
            disabled={isLoading || !input.trim()}
            className="flex items-center gap-1 rounded bg-[#007acc] px-2 py-1 text-xs text-white disabled:opacity-40">
            <SendIcon size={12} />{mode === 'build' ? 'Build & run' : 'Send question'}
          </button>
        </div>
      </form>
    </div>
  );
}

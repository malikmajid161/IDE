'use client';

import { Tab } from '@/types';
import { XIcon } from 'lucide-react';

interface Props {
  tabs: Tab[];
  activeTabId: string | null;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
}

const FILE_ICONS: Record<string, string> = {
  py: '🐍',
  js: '🟨',
  jsx: '⚛️',
  ts: '🔷',
  tsx: '⚛️',
  cpp: '⚙️',
  c: '⚙️',
  java: '☕',
  go: '🐹',
  rs: '🦀',
  html: '🌐',
  css: '🎨',
  json: '📋',
  md: '📝',
};

function getIcon(name: string) {
  const ext = name.split('.').pop() || '';
  return FILE_ICONS[ext] || '📄';
}

export default function TabBar({ tabs, activeTabId, onSelectTab, onCloseTab }: Props) {
  if (tabs.length === 0) {
    return (
      <div className="h-9 bg-[#252526] border-b border-[#333] flex items-center px-4">
        <span className="text-[#555] text-[12px]">No files open</span>
      </div>
    );
  }

  return (
    <div className="h-9 bg-[#252526] border-b border-[#333] flex items-end overflow-x-auto scrollbar-hide">
      {tabs.map((tab) => (
        <div
          key={tab.id}
          onClick={() => onSelectTab(tab.id)}
          className={`group flex items-center gap-1.5 px-3 h-9 min-w-fit max-w-[160px] cursor-pointer border-r border-[#333] text-[12px] transition-colors ${
            activeTabId === tab.id
              ? 'bg-[#1e1e1e] text-white border-t-2 border-t-[#007acc]'
              : 'bg-[#2d2d2d] text-[#999] hover:bg-[#37373d]'
          }`}
        >
          <span className="text-[13px] leading-none shrink-0">{getIcon(tab.name)}</span>
          <span className="truncate flex-1">{tab.name}</span>
          {tab.isDirty && (
            <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0 group-hover:hidden" />
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              onCloseTab(tab.id);
            }}
            className={`shrink-0 rounded p-0.5 transition-colors ${
              tab.isDirty
                ? 'hidden group-hover:flex text-[#999] hover:text-white'
                : 'opacity-0 group-hover:opacity-100 text-[#999] hover:text-white'
            }`}
          >
            <XIcon size={12} />
          </button>
        </div>
      ))}
    </div>
  );
}

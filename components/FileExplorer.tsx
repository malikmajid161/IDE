'use client';

import { useState } from 'react';
import { FileNode, LANGUAGE_MAP } from '@/types';
import {
  FileIcon,
  FolderIcon,
  PlusIcon,
  Trash2Icon,
  ChevronRightIcon,
} from 'lucide-react';

interface Props {
  files: FileNode[];
  activeFileId: string | null;
  onSelectFile: (file: FileNode) => void;
  onAddFile: (name: string) => void;
  onDeleteFile: (id: string) => void;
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
  sh: '💻',
};

function getFileIcon(name: string): string {
  const ext = name.split('.').pop() || '';
  return FILE_ICONS[ext] || '📄';
}

export default function FileExplorer({
  files,
  activeFileId,
  onSelectFile,
  onAddFile,
  onDeleteFile,
}: Props) {
  const [newFileName, setNewFileName] = useState('');
  const [isAdding, setIsAdding] = useState(false);
  const [hovered, setHovered] = useState<string | null>(null);

  const handleAdd = () => {
    const name = newFileName.trim();
    if (!name) return;
    onAddFile(name);
    setNewFileName('');
    setIsAdding(false);
  };

  return (
    <div className="h-full flex flex-col bg-[#1e1e1e] select-none">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-[#333]">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#888]">
          Explorer
        </span>
        <button
          onClick={() => setIsAdding(true)}
          className="text-[#888] hover:text-white transition-colors p-0.5 rounded"
          title="New File"
        >
          <PlusIcon size={14} />
        </button>
      </div>

      {/* New file input */}
      {isAdding && (
        <div className="px-3 py-1.5 border-b border-[#333]">
          <input
            autoFocus
            type="text"
            value={newFileName}
            onChange={(e) => setNewFileName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleAdd();
              if (e.key === 'Escape') {
                setIsAdding(false);
                setNewFileName('');
              }
            }}
            onBlur={() => {
              if (!newFileName.trim()) setIsAdding(false);
            }}
            placeholder="filename.py"
            className="w-full bg-[#2d2d2d] border border-[#007acc] text-white text-[13px] px-2 py-1 rounded outline-none"
          />
        </div>
      )}

      {/* File list */}
      <div className="flex-1 overflow-y-auto py-1">
        {files.length === 0 && (
          <p className="text-[#555] text-[12px] px-4 py-3">No files yet. Click + to add one.</p>
        )}
        {files.map((file) => (
          <div
            key={file.id}
            className={`group flex items-center gap-2 px-3 py-1.5 cursor-pointer text-[13px] transition-colors ${
              activeFileId === file.id
                ? 'bg-[#37373d] text-white'
                : 'text-[#ccc] hover:bg-[#2a2d2e]'
            }`}
            onClick={() => onSelectFile(file)}
            onMouseEnter={() => setHovered(file.id)}
            onMouseLeave={() => setHovered(null)}
          >
            <span className="text-[14px] leading-none">{getFileIcon(file.name)}</span>
            <span className="flex-1 truncate">{file.name}</span>
            {hovered === file.id && (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteFile(file.id);
                }}
                className="text-[#666] hover:text-red-400 transition-colors opacity-0 group-hover:opacity-100"
                title="Delete file"
              >
                <Trash2Icon size={12} />
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

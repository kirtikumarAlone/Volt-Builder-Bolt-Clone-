import { useEffect, useRef } from 'react';
import { Terminal as TermIcon } from 'lucide-react';
import type { TerminalLine } from '../types';

interface Props {
  lines: TerminalLine[];
}

export function TerminalPanel({ lines }: Props) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [lines]);

  const colorClass = (type: TerminalLine['type']) => {
    switch (type) {
      case 'input':   return 'text-emerald-400';
      case 'error':   return 'text-red-400';
      case 'info':    return 'text-blue-400';
      case 'success': return 'text-emerald-300';
      default:        return 'text-zinc-300';
    }
  };

  return (
    <div className="flex flex-col h-full bg-[#0d0d0f] font-mono text-xs">
      <div className="flex items-center gap-2 px-3 py-1.5 border-b border-zinc-800 text-zinc-500">
        <TermIcon size={12} />
        <span>Terminal</span>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-0.5">
        {lines.length === 0 && (
          <p className="text-zinc-600 italic">Waiting for WebContainer...</p>
        )}
        {lines.map((line) => (
          <div key={line.id} className={`leading-5 whitespace-pre-wrap break-all ${colorClass(line.type)}`}>
            {line.text}
          </div>
        ))}
        <div ref={bottomRef} />
      </div>
    </div>
  );
}
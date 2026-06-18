import { useState, useRef, useEffect } from 'react';
import { Send, Square, Zap, User, Bot } from 'lucide-react';
import type { Message } from '../types';

interface Props {
  messages: Message[];
  streaming: boolean;
  streamText: string;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function ChatPanel({ messages, streaming, streamText, onSend, onStop }: Props) {
  const [input, setInput]   = useState('');
  const bottomRef           = useRef<HTMLDivElement>(null);
  const textareaRef         = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamText]);

  const submit = () => {
    const text = input.trim();
    if (!text || streaming) return;
    setInput('');
    onSend(text);
  };

  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit(); }
  };

  return (
    <div className="flex flex-col h-full bg-zinc-900">
      {/* Header */}
      <div className="flex items-center gap-2 px-4 py-3 border-b border-zinc-800">
        <Zap size={16} className="text-yellow-400" />
        <span className="text-sm font-semibold text-zinc-100">Volt</span>
        <span className="text-xs text-zinc-500 ml-auto">AI Code Generator</span>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center gap-3 py-12">
            <div className="w-12 h-12 rounded-2xl bg-yellow-400/10 flex items-center justify-center">
              <Zap size={24} className="text-yellow-400" />
            </div>
            <p className="text-zinc-300 font-medium">What do you want to build?</p>
            <p className="text-zinc-500 text-sm max-w-[220px]">
              Describe your app and I'll generate all the code for you.
            </p>
            <div className="flex flex-col gap-2 w-full mt-2">
              {['Build a todo app in React', 'Create a calculator', 'Make a markdown editor'].map((s) => (
                <button
                  key={s}
                  onClick={() => { setInput(s); textareaRef.current?.focus(); }}
                  className="text-left text-xs px-3 py-2 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg, i) => (
          <ChatBubble key={i} message={msg} />
        ))}

        {streaming && streamText && (
          <div className="flex gap-2">
            <div className="w-6 h-6 rounded-full bg-yellow-400/20 flex items-center justify-center flex-shrink-0 mt-0.5">
              <Bot size={12} className="text-yellow-400" />
            </div>
            <div className="flex-1 text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap break-words bg-zinc-800/50 rounded-xl px-3 py-2">
              <StreamingIndicator text={streamText} />
            </div>
          </div>
        )}

        {streaming && !streamText && (
          <div className="flex gap-2 items-center">
            <div className="w-6 h-6 rounded-full bg-yellow-400/20 flex items-center justify-center flex-shrink-0">
              <Bot size={12} className="text-yellow-400" />
            </div>
            <div className="flex gap-1">
              {[0,1,2].map((i) => (
                <div key={i} className="w-1.5 h-1.5 rounded-full bg-zinc-500 animate-bounce"
                  style={{ animationDelay: `${i * 0.15}s` }} />
              ))}
            </div>
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* Input */}
      <div className="px-3 pb-3">
        <div className="flex items-end gap-2 bg-zinc-800 rounded-xl px-3 py-2 border border-zinc-700 focus-within:border-zinc-500 transition-colors">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKey}
            placeholder="Describe what you want to build..."
            rows={1}
            disabled={streaming}
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder-zinc-500 resize-none outline-none leading-5 max-h-32 overflow-y-auto disabled:opacity-50"
            style={{ minHeight: '20px' }}
            onInput={(e) => {
              const el = e.currentTarget;
              el.style.height = 'auto';
              el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
            }}
          />
          <button
            onClick={streaming ? onStop : submit}
            disabled={!streaming && !input.trim()}
            className={`flex-shrink-0 w-7 h-7 rounded-lg flex items-center justify-center transition-colors
              ${streaming
                ? 'bg-red-500/20 hover:bg-red-500/30 text-red-400'
                : input.trim()
                  ? 'bg-yellow-400 hover:bg-yellow-300 text-zinc-900'
                  : 'bg-zinc-700 text-zinc-500 cursor-not-allowed'}`}
          >
            {streaming ? <Square size={12} /> : <Send size={12} />}
          </button>
        </div>
        <p className="text-zinc-600 text-[10px] text-center mt-1.5">⏎ Send &nbsp;·&nbsp; Shift+⏎ New line</p>
      </div>
    </div>
  );
}

function ChatBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';

  // For assistant messages, show a summary instead of raw XML
  const displayText = () => {
    if (isUser) return message.content;
    if (message.content.includes('<boltArtifact')) {
      const titleMatch = message.content.match(/title="([^"]*)"/);
      const fileCount  = (message.content.match(/<boltAction type="file"/g) ?? []).length;
      const shellCount = (message.content.match(/<boltAction type="shell"/g) ?? []).length;
      const title      = titleMatch?.[1] ?? 'Project';
      return `✅ Generated **${title}**\n${fileCount} files · ${shellCount} shell commands — check the editor →`;
    }
    return message.content;
  };

  return (
    <div className={`flex gap-2 ${isUser ? 'flex-row-reverse' : ''}`}>
      <div className={`w-6 h-6 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5
        ${isUser ? 'bg-blue-500/20' : 'bg-yellow-400/20'}`}>
        {isUser
          ? <User size={12} className="text-blue-400" />
          : <Bot  size={12} className="text-yellow-400" />}
      </div>
      <div className={`max-w-[85%] text-xs leading-relaxed whitespace-pre-wrap break-words rounded-xl px-3 py-2
        ${isUser
          ? 'bg-blue-500/20 text-blue-100'
          : 'bg-zinc-800/50 text-zinc-300'}`}>
        {displayText()}
      </div>
    </div>
  );
}

function StreamingIndicator({ text }: { text: string }) {
  // Show last ~800 chars while streaming so it doesn't get too long
  const display = text.length > 800 ? '...' + text.slice(-800) : text;
  const isXml   = display.includes('<bolt');
  if (isXml) {
    const fileCount = (text.match(/<boltAction type="file"/g) ?? []).length;
    return <span className="text-yellow-400">⚡ Generating... ({fileCount} files so far)</span>;
  }
  return <>{display}<span className="inline-block w-1 h-3 bg-zinc-400 ml-0.5 animate-pulse" /></>;
}
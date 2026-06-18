import { useState, useCallback } from 'react';
import {
  Code2, Eye,
  RefreshCw, ExternalLink, Loader2,
} from 'lucide-react';

import { ChatPanel }    from './components/ChatPanel';
import { FileTree, buildFileTree } from './components/FileTree';
import { CodeEditor }   from './components/CodeEditor';
import { TerminalPanel } from './components/TerminalPanel';
import { useChat }       from './hooks/useChat';
import { useWebContainer } from './hooks/useWebContainer';
import { parseArtifact, toFileMap, getShellCommands } from './lib/paresArtifact';
import type { TerminalLine } from './types';

type RightTab = 'editor' | 'preview';

export default function App() {
  // ── State ──────────────────────────────────────────────────────────────────
  const [files, setFiles]             = useState<Record<string, string>>({});
  const [activeFile, setActiveFile]   = useState('');
  const [previewUrl, setPreviewUrl]   = useState('');
  const [termLines, setTermLines]     = useState<TerminalLine[]>([]);
  const [rightTab, setRightTab]       = useState<RightTab>('editor');
  const [running, setRunning]         = useState(false);
  const [previewKey, setPreviewKey]   = useState(0);

  // ── Hooks ──────────────────────────────────────────────────────────────────
  const addTermLine = useCallback((line: TerminalLine) => {
    setTermLines((prev) => [...prev, line]);
  }, []);

  const { mountFiles, runCommand, writeFile } = useWebContainer(addTermLine, (url) => {
    setPreviewUrl(url);
    setRightTab('preview');
  });

  const { messages, streaming, streamText, sendMessage, stop } = useChat();

  // ── When AI responds: parse → mount → run ─────────────────────────────────
  const handleArtifact = useCallback(async (fullResponse: string) => {
    const artifact = parseArtifact(fullResponse);
    if (!artifact) {
      addTermLine({ id: uid(), type: 'error', text: 'Could not parse artifact from response' });
      return;
    }

    addTermLine({ id: uid(), type: 'info', text: `⚡ ${artifact.title}` });

    const fileMap = toFileMap(artifact);
    if (Object.keys(fileMap).length === 0) return;

    setFiles(fileMap);
    setActiveFile(Object.keys(fileMap)[0]);

    await mountFiles(fileMap);

    const cmds = getShellCommands(artifact);
    setRunning(true);
    for (const action of cmds) {
      await runCommand(action.command);
    }
    setRunning(false);
  }, [mountFiles, runCommand, addTermLine]);

  // ── File edits sync back to WebContainer ──────────────────────────────────
  const handleFileChange = useCallback(async (value: string) => {
    if (!activeFile) return;
    setFiles((prev) => ({ ...prev, [activeFile]: value }));
    await writeFile(activeFile, value);
  }, [activeFile, writeFile]);

  // ── UI ─────────────────────────────────────────────────────────────────────
  const hasFiles = Object.keys(files).length > 0;

  return (
    <div className="flex h-screen bg-zinc-950 text-zinc-100 overflow-hidden">
      {/* ── Left: Chat ── */}
      <div className="w-72 flex-shrink-0 border-r border-zinc-800 flex flex-col">
        <ChatPanel
          messages={messages}
          streaming={streaming}
          streamText={streamText}
          onSend={(text) => sendMessage(text, handleArtifact)}
          onStop={stop}
        />
      </div>

      {/* ── Middle: File tree + Editor ── */}
      <div className="flex flex-col flex-1 min-w-0 border-r border-zinc-800">
        {/* Tab bar */}
        <div className="flex items-center gap-1 px-2 py-1.5 border-b border-zinc-800 bg-zinc-900 flex-shrink-0">
          <TabBtn active={rightTab === 'editor'}  onClick={() => setRightTab('editor')}
            icon={<Code2 size={13} />} label="Editor" />
          <TabBtn active={rightTab === 'preview'} onClick={() => setRightTab('preview')}
            icon={<Eye size={13} />}  label="Preview"
            badge={running ? <Loader2 size={10} className="animate-spin text-yellow-400" /> : undefined} />
          {previewUrl && rightTab === 'preview' && (
            <div className="ml-auto flex items-center gap-1">
              <button onClick={() => setPreviewKey((k) => k + 1)}
                className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors" title="Reload">
                <RefreshCw size={12} />
              </button>
              <a href={previewUrl} target="_blank" rel="noreferrer"
                className="p-1 rounded hover:bg-zinc-700 text-zinc-400 hover:text-zinc-200 transition-colors" title="Open in new tab">
                <ExternalLink size={12} />
              </a>
            </div>
          )}
        </div>

        {/* Editor + file tree */}
        {rightTab === 'editor' && (
          <div className="flex flex-1 min-h-0">
            {/* File tree sidebar */}
            <div className="w-48 flex-shrink-0 border-r border-zinc-800 overflow-y-auto bg-zinc-900 py-2">
              {hasFiles
                ? <FileTree nodes={buildFileTree(files)} activeFile={activeFile} onSelect={setActiveFile} />
                : <p className="text-zinc-600 text-xs px-3 py-4 italic">No files yet</p>}
            </div>

            {/* Editor */}
            <div className="flex-1 min-w-0 overflow-hidden">
              {activeFile
                ? <CodeEditor path={activeFile} value={files[activeFile] ?? ''} onChange={handleFileChange} />
                : (
                  <div className="flex items-center justify-center h-full text-zinc-600 text-sm">
                    Select a file to edit
                  </div>
                )}
            </div>
          </div>
        )}

        {/* Preview iframe */}
        {rightTab === 'preview' && (
          <div className="flex-1 bg-white">
            {previewUrl
              ? <iframe key={previewKey} src={previewUrl} className="w-full h-full border-0" title="Preview" />
              : (
                <div className="flex flex-col items-center justify-center h-full bg-zinc-900 text-zinc-500 gap-3">
                  {running
                    ? <><Loader2 size={24} className="animate-spin text-yellow-400" /><p className="text-sm">Starting dev server...</p></>
                    : <><Eye size={24} /><p className="text-sm">Preview will appear here</p><p className="text-xs">Ask the AI to generate an app first</p></>}
                </div>
              )}
          </div>
        )}

        {/* ── Terminal ── */}
        <div className="h-48 flex-shrink-0 border-t border-zinc-800">
          <TerminalPanel lines={termLines} />
        </div>
      </div>
    </div>
  );
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function TabBtn({
  active, onClick, icon, label, badge,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
  badge?: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-medium transition-colors
        ${active
          ? 'bg-zinc-700 text-zinc-100'
          : 'text-zinc-500 hover:text-zinc-300 hover:bg-zinc-800'}`}
    >
      {icon}{label}{badge}
    </button>
  );
}

function uid() { return Math.random().toString(36).slice(2); }
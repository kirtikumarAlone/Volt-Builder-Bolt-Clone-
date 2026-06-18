import { useEffect, useRef, useCallback } from 'react';
import { WebContainer } from '@webcontainer/api';
import type { TerminalLine } from '../types';

let globalWC: WebContainer | null = null;
let booting = false;

export function useWebContainer(
  onTerminalLine: (line: TerminalLine) => void,
  onPreviewUrl: (url: string) => void,
) {
  const wcRef = useRef<WebContainer | null>(null);

  useEffect(() => {
    if (globalWC) { wcRef.current = globalWC; return; }
    if (booting) return;
    booting = true;

    WebContainer.boot().then((wc) => {
      globalWC = wc;
      wcRef.current = wc;

      wc.on('server-ready', (_port, url) => {
        onPreviewUrl(url);
        onTerminalLine({ id: uid(), type: 'success', text: `Preview ready → ${url}` });
      });

      onTerminalLine({ id: uid(), type: 'info', text: 'WebContainer booted ✓' });
    }).catch((err) => {
      onTerminalLine({ id: uid(), type: 'error', text: `Boot failed: ${err.message}` });
    });
  }, []); // eslint-disable-line

  /** Mount a flat { filePath: content } map into the container */
  const mountFiles = useCallback(async (files: Record<string, string>) => {
    const wc = wcRef.current;
    if (!wc) return;

    // Convert flat map → WebContainer FileSystemTree
    const tree: Record<string, unknown> = {};
    for (const [path, content] of Object.entries(files)) {
      const parts = path.split('/');
      let node = tree;
      parts.forEach((part, i) => {
        if (i === parts.length - 1) {
          node[part] = { file: { contents: content } };
        } else {
          node[part] ??= { directory: {} };
          node = (node[part] as { directory: Record<string, unknown> }).directory;
        }
      });
    }

    await wc.mount(tree as Parameters<WebContainer['mount']>[0]);
    onTerminalLine({ id: uid(), type: 'info', text: `Mounted ${Object.keys(files).length} files` });
  }, [onTerminalLine]);

  /** Run a shell command and pipe its output to the terminal */
  const runCommand = useCallback(async (command: string) => {
    const wc = wcRef.current;
    if (!wc) return;

    onTerminalLine({ id: uid(), type: 'input', text: `$ ${command}` });

    const [cmd, ...args] = command.trim().split(/\s+/);
    const process = await wc.spawn(cmd, args);

    process.output.pipeTo(
      new WritableStream({
        write(data) {
          const lines = data.split('\n').filter(Boolean);
          for (const line of lines) {
            onTerminalLine({ id: uid(), type: 'output', text: line });
          }
        },
      })
    );

    const code = await process.exit;
    if (code !== 0) {
      onTerminalLine({ id: uid(), type: 'error', text: `Process exited with code ${code}` });
    }

    return code;
  }, [onTerminalLine]);

  /** Write / update a single file without re-mounting everything */
  const writeFile = useCallback(async (path: string, content: string) => {
    const wc = wcRef.current;
    if (!wc) return;
    await wc.fs.writeFile(path, content);
  }, []);

  return { mountFiles, runCommand, writeFile };
}

function uid() {
  return Math.random().toString(36).slice(2);
}
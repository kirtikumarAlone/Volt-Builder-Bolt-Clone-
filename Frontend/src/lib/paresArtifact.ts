import type { BoltArtifact, BoltAction, FileAction, ShellAction } from '../types';

export function parseArtifact(raw: string): BoltArtifact | null {
  let xml = raw.trim();

  // Unwrap JSON envelope from /ask-sync or SSE done event
  if (xml.startsWith('{')) {
    try {
      const parsed = JSON.parse(xml);
      xml = parsed.response ?? parsed.fullResponse ?? xml;
    } catch {
      // not JSON — use as-is
    }
  }

  const artifactMatch = xml.match(/<boltArtifact\s([^>]*)>([\s\S]*?)<\/boltArtifact>/);
  if (!artifactMatch) return null;

  const [, attrStr, body] = artifactMatch;
  const id    = extractAttr(attrStr, 'id')    ?? 'artifact';
  const title = extractAttr(attrStr, 'title') ?? 'Untitled';

  const actionRegex = /<boltAction\s([^>]*)>([\s\S]*?)<\/boltAction>/g;
  const actions: BoltAction[] = [];

  let match: RegExpExecArray | null;
  while ((match = actionRegex.exec(body)) !== null) {
    const [, actionAttrs, rawContent] = match;
    const type    = extractAttr(actionAttrs, 'type');
    const content = dedent(rawContent);

    if (type === 'file') {
      const filePath = extractAttr(actionAttrs, 'filePath');
      if (filePath) actions.push({ type: 'file', filePath, content } as FileAction);
    } else if (type === 'shell') {
      const command = content.trim();
      if (command) actions.push({ type: 'shell', command } as ShellAction);
    }
  }

  return { id, title, actions };
}

export function getFiles(artifact: BoltArtifact): FileAction[] {
  return artifact.actions.filter((a): a is FileAction => a.type === 'file');
}

export function getShellCommands(artifact: BoltArtifact): ShellAction[] {
  return artifact.actions.filter((a): a is ShellAction => a.type === 'shell');
}

export function toFileMap(artifact: BoltArtifact): Record<string, string> {
  return Object.fromEntries(getFiles(artifact).map((f) => [f.filePath, f.content]));
}

function extractAttr(attrs: string, name: string): string | null {
  const match = attrs.match(new RegExp(`${name}="([^"]*)"`));
  return match ? match[1] : null;
}

function dedent(str: string): string {
  const lines = str.split('\n');
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  if (!lines.length) return '';
  const minIndent = lines
    .filter((l) => l.trim().length > 0)
    .reduce((min, l) => Math.min(min, l.match(/^(\s*)/)?.[1].length ?? 0), Infinity);
  return lines.map((l) => l.slice(minIndent)).join('\n');
}
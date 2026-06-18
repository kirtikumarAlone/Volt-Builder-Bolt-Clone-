// src/parser.ts

export type ActionType = "file" | "shell";

export interface BoltAction {
  type: ActionType;
  filePath?: string; // only for type="file"
  content: string;
}

export interface ParsedResponse {
  artifactId: string;
  artifactTitle: string;
  actions: BoltAction[];
}

export function parseResponse(raw: string): ParsedResponse | null {
  // 1. Extract the artifact wrapper
  const artifactMatch = raw.match(
    /<boltArtifact\s+id="([^"]+)"\s+title="([^"]+)">/
  );
  if (!artifactMatch) return null;

  const artifactId    = artifactMatch[1];
  const artifactTitle = artifactMatch[2];

  // 2. Extract every <boltAction> block
  const actionRegex =
    /<boltAction\s+type="(\w+)"(?:\s+filePath="([^"]*)")?>([\s\S]*?)<\/boltAction>/g;

  const actions: BoltAction[] = [];
  let match: RegExpExecArray | null;

  while ((match = actionRegex.exec(raw)) !== null) {
    const [, type, filePath, content] = match;
    actions.push({
      type: type as ActionType,
      filePath: filePath ?? undefined,
      content: content.trim(),
    });
  }

  return { artifactId, artifactTitle, actions };
}
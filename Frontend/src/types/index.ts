export interface Message {
  role: 'user' | 'assistant';
  content: string;
}

export interface FileAction {
  type: 'file';
  filePath: string;
  content: string;
}

export interface ShellAction {
  type: 'shell';
  command: string;
}

export type BoltAction = FileAction | ShellAction;

export interface BoltArtifact {
  id: string;
  title: string;
  actions: BoltAction[];
}

export interface TerminalLine {
  id: string;
  type: 'input' | 'output' | 'error' | 'info' | 'success';
  text: string;
}

// FileSystem tree node used by the sidebar
export interface FileNode {
  name: string;
  path: string;
  type: 'file' | 'folder';
  children?: FileNode[];
}
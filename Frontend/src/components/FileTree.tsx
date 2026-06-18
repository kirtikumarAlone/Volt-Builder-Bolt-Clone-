import { useState } from 'react';
import { ChevronRight, ChevronDown, File, Folder, FolderOpen } from 'lucide-react';
import type { FileNode } from '../types';

interface Props {
  nodes: FileNode[];
  activeFile: string;
  onSelect: (path: string) => void;
}

export function FileTree({ nodes, activeFile, onSelect }: Props) {
  return (
    <div className="text-sm select-none">
      {nodes.map((node) => (
        <TreeNode key={node.path} node={node} activeFile={activeFile} onSelect={onSelect} depth={0} />
      ))}
    </div>
  );
}

function TreeNode({
  node,
  activeFile,
  onSelect,
  depth,
}: {
  node: FileNode;
  activeFile: string;
  onSelect: (path: string) => void;
  depth: number;
}) {
  const [open, setOpen] = useState(true);
  const isActive = node.path === activeFile;

  const fileColor = () => {
    const ext = node.name.split('.').pop() ?? '';
    if (['tsx', 'jsx'].includes(ext)) return 'text-blue-400';
    if (['ts', 'js'].includes(ext))   return 'text-yellow-400';
    if (ext === 'css')                return 'text-pink-400';
    if (ext === 'json')               return 'text-orange-400';
    if (ext === 'html')               return 'text-orange-300';
    return 'text-zinc-300';
  };

  if (node.type === 'folder') {
    return (
      <div>
        <div
          className="flex items-center gap-1.5 px-2 py-[3px] cursor-pointer hover:bg-zinc-700/50 rounded text-zinc-300"
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          onClick={() => setOpen((o) => !o)}
        >
          {open
            ? <ChevronDown size={12} className="text-zinc-500 flex-shrink-0" />
            : <ChevronRight size={12} className="text-zinc-500 flex-shrink-0" />}
          {open
            ? <FolderOpen size={13} className="text-yellow-400/80 flex-shrink-0" />
            : <Folder     size={13} className="text-yellow-400/80 flex-shrink-0" />}
          <span className="truncate">{node.name}</span>
        </div>
        {open && node.children?.map((child) => (
          <TreeNode key={child.path} node={child} activeFile={activeFile} onSelect={onSelect} depth={depth + 1} />
        ))}
      </div>
    );
  }

  return (
    <div
      className={`flex items-center gap-1.5 px-2 py-[3px] cursor-pointer rounded truncate
        ${isActive ? 'bg-zinc-600/60 text-white' : 'hover:bg-zinc-700/40 text-zinc-400 hover:text-zinc-200'}`}
      style={{ paddingLeft: `${8 + depth * 12}px` }}
      onClick={() => onSelect(node.path)}
    >
      <File size={12} className={`flex-shrink-0 ${fileColor()}`} />
      <span className={`truncate text-xs ${fileColor()}`}>{node.name}</span>
    </div>
  );
}

/** Convert flat { path: content } map → FileNode tree */
export function buildFileTree(files: Record<string, string>): FileNode[] {
  const root: Record<string, FileNode> = {};

  const sorted = Object.keys(files).sort();
  for (const path of sorted) {
    const parts = path.split('/');
    let nodes = root;

    parts.forEach((part, i) => {
      const currentPath = parts.slice(0, i + 1).join('/');
      if (!nodes[currentPath]) {
        nodes[currentPath] = {
          name: part,
          path: currentPath,
          type: i === parts.length - 1 ? 'file' : 'folder',
          children: [],
        };
      }
      if (i > 0) {
        const parentPath = parts.slice(0, i).join('/');
        const parent = findNode(Object.values(root), parentPath);
        if (parent && !parent.children?.find((c) => c.path === currentPath)) {
          parent.children?.push(nodes[currentPath]);
        }
      }
    });
  }

  // Return only top-level nodes
  const topLevel = sorted
    .filter((p) => !p.includes('/'))
    .map((p) => root[p])
    .filter(Boolean);

  // Also grab top-level folders from multi-part paths
  const topFolders = new Map<string, FileNode>();
  for (const path of sorted) {
    const top = path.split('/')[0];
    if (!topFolders.has(top) && !topLevel.find((n) => n.name === top)) {
      if (root[top]) topFolders.set(top, root[top]);
    }
  }

  return [...Array.from(topFolders.values()), ...topLevel];
}

function findNode(nodes: FileNode[], path: string): FileNode | null {
  for (const node of nodes) {
    if (node.path === path) return node;
    if (node.children) {
      const found = findNode(node.children, path);
      if (found) return found;
    }
  }
  return null;
}
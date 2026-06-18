import CodeMirror from '@uiw/react-codemirror';
import { javascript } from '@codemirror/lang-javascript';
import { css }        from '@codemirror/lang-css';
import { html }       from '@codemirror/lang-html';
import { json }       from '@codemirror/lang-json';
import { oneDark }    from '@codemirror/theme-one-dark';

interface Props {
  path: string;
  value: string;
  onChange: (value: string) => void;
}

function getExtensions(path: string) {
  const ext = path.split('.').pop() ?? '';
  if (['ts', 'tsx', 'js', 'jsx'].includes(ext))
    return [javascript({ typescript: ext.includes('t'), jsx: ext.includes('x') })];
  if (ext === 'css')  return [css()];
  if (ext === 'html') return [html()];
  if (ext === 'json') return [json()];
  return [javascript()];
}

export function CodeEditor({ path, value, onChange }: Props) {
  return (
    <CodeMirror
      key={path}
      value={value}
      height="100%"
      theme={oneDark}
      extensions={getExtensions(path)}
      onChange={onChange}
      style={{ height: '100%', fontSize: 13 }}
      basicSetup={{
        lineNumbers: true,
        highlightActiveLineGutter: true,
        highlightSpecialChars: true,
        foldGutter: true,
        drawSelection: true,
        dropCursor: true,
        allowMultipleSelections: true,
        indentOnInput: true,
        syntaxHighlighting: true,
        bracketMatching: true,
        closeBrackets: true,
        autocompletion: true,
        rectangularSelection: true,
        crosshairCursor: false,
        highlightActiveLine: true,
        highlightSelectionMatches: true,
        closeBracketsKeymap: true,
        defaultKeymap: true,
        searchKeymap: true,
        historyKeymap: true,
        foldKeymap: true,
        completionKeymap: true,
        lintKeymap: true,
      }}
    />
  );
}
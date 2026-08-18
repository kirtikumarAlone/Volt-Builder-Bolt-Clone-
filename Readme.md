# The Volt Builder 

### **Bolt Clone — Full Stack Architecture**

An AI-powered code generator: user describes an app in plain English, an LLM generates a complete project as a structured XML artifact, and the frontend mounts it into a real in-browser Node.js runtime (WebContainer) with a live preview.

```
┌─────────────┐     prompt      ┌─────────────┐    SSE stream    ┌─────────────┐
│   Frontend  │ ───────────────▶│   Backend   │─────────────────▶│  OpenRouter │
│  (React)    │                 │  (Express)  │                  │   (LLM)     │
└─────────────┘◀─────────────── └─────────────┘◀──────────────────└─────────────┘
      │  boltArtifact XML (streamed token by token)
      ▼
┌─────────────────────────────────────────────┐
│  parseArtifact()  →  { files, shellCommands }│
└─────────────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────┐
│  WebContainer.mount(files)                   │
│  WebContainer.spawn("npm", ["install"])      │
│  WebContainer.spawn("npm", ["run", "dev"])   │
└─────────────────────────────────────────────┘
      │
      ▼
┌─────────────────────────────────────────────┐
│  server-ready event → <iframe src={url} />   │
└─────────────────────────────────────────────┘
```

---
## Preview
<img width="1905" height="932" alt="Screenshot 2026-08-18 111123" src="https://github.com/user-attachments/assets/252df63f-33bc-4ddb-98c7-f8aefe6c2cea" />


## 1. Backend

### 1.1 Folder structure

```
backend/
├── index.ts        # Express server — SSE + sync endpoints
├── prompts.ts       # BASE_PROMPT + getSystemPrompt() builder
├── constants.ts      # WORK_DIR, allowed HTML tags
├── stripindents.ts  # whitespace helper used by prompts.ts
├── package.json
└── .env              # OPENROUTER_API_KEY, PORT
```

### 1.2 Responsibilities

The backend has exactly one job: take a conversation history, prepend the system prompt that teaches the LLM the `boltArtifact` XML format, call OpenRouter, and relay the response back — either streamed (SSE) or as one JSON blob.

It never touches the filesystem, never runs npm, and never knows about WebContainer. That logic lives entirely in the frontend.

### 1.3 The system prompt (`prompts.ts`)

This is the most important file in the whole project. It defines:

- **Environment constraints** — WebContainer can't run native binaries, has no `pip`/`g++`, must use Vite for dev servers, has no `git`.
- **The `boltArtifact` / `boltAction` XML contract** — every response must wrap files and shell commands in this format so the frontend parser can extract them mechanically.
- **Few-shot examples** — three worked examples (factorial function, snake game, React bouncing ball) so the model learns the exact tag structure before generating anything new.

`BASE_PROMPT` is a short, separate string focused purely on design quality (use Tailwind, use Lucide icons, use real Unsplash URLs, make it production-worthy). It's prepended to the user's first message rather than the system prompt, since it's about the *output* style rather than the *environment*.

### 1.4 Endpoints (`index.ts`)

| Method & Path | Purpose | Body | Response |
|---|---|---|---|
| `GET /health` | Liveness probe | — | `{ status, model, timestamp }` |
| `POST /template` | Heuristic-detect react vs node from a prompt | `{ prompt }` | `{ template: "react" \| "node" \| null }` |
| `POST /ask` | Main generation endpoint, **streaming** | `{ messages: Message[] }` | SSE stream of `delta` / `done` / `error` events |
| `POST /ask-sync` | Same generation, **blocking** | `{ messages: Message[] }` | `{ response: string, usage: object }` |

`/ask-sync` exists purely so you can test against Postman without dealing with SSE — `/ask` is what the real frontend uses.

### 1.5 Why raw `fetch` instead of an SDK

OpenRouter exposes a standard OpenAI-compatible REST endpoint (`POST https://openrouter.ai/api/v1/chat/completions`). Calling it with the built-in `fetch` avoids depending on a third-party SDK whose method signatures don't match OpenRouter's actual API shape. The streaming response is just newline-delimited Server-Sent Events:

```
data: {"choices":[{"delta":{"content":"Hel"}}]}
data: {"choices":[{"delta":{"content":"lo"}}]}
data: [DONE]
```

The backend decodes each chunk, extracts `choices[0].delta.content`, and re-emits it as its own SSE event (`{ type: "delta", content }`) so the frontend doesn't need to know anything about OpenRouter's wire format — only the backend's.

### 1.6 Message construction

```
[
  { role: "system", content: getSystemPrompt() },     // environment + XML format rules
  { role: "user",   content: BASE_PROMPT + firstMsg }, // design rules + actual ask (first turn only)
  ...restOfConversation                                // subsequent turns, unmodified
]
```

`BASE_PROMPT` is only prepended to the *first* user message in the conversation — repeating it on every turn would waste tokens and risk the model re-stating boilerplate instructions in its replies.

### 1.7 Running it

```bash
npm install
# .env: OPENROUTER_API_KEY=sk-or-v1-xxxx, PORT=3000
npx tsx index.ts
```

Test with Postman against `/ask-sync` first since it's far easier to debug a single JSON response than an SSE stream:

```json
POST http://localhost:3000/ask-sync
{ "messages": [{ "role": "user", "content": "Build a todo app in React" }] }
```

---

## 2. The artifact contract

Every backend response (when generation succeeds) looks like this:

```xml
<boltArtifact id="todo-app-react" title="Beautiful Todo App with React">
  <boltAction type="file" filePath="package.json">
    { "name": "todo-app", ... }
  </boltAction>

  <boltAction type="shell">
    npm install
  </boltAction>

  <boltAction type="file" filePath="src/App.jsx">
    function App() { ... }
  </boltAction>

  <boltAction type="shell">
    npm run dev
  </boltAction>
</boltArtifact>
```

This is the **single interface** between backend and frontend. The backend never structures this as JSON because the system prompt was modeled after Bolt.new's own approach — XML tags are easy for an LLM to emit reliably mid-stream (you can recognize an opening `<boltAction type="file" filePath="...">` tag and start writing to a virtual file before the closing tag even arrives), which matters once you want live file-by-file streaming into the editor.

### 2.1 Why not JSON?

JSON requires the *entire* object to be valid before you can parse any of it — a half-streamed `{"files": [{"path": "App.jsx", "content": "function App() {` is unparsable. XML tags close individually, so a parser can act on each `<boltAction>` block as soon as its closing tag appears, well before the rest of the artifact has streamed in.

---

## 3. Frontend

### 3.1 Folder structure

```
bolt-frontend/
├── src/
│   ├── App.tsx                  # layout + orchestration — wires everything together
│   ├── main.tsx
│   ├── index.css
│   ├── types/index.ts           # Message, BoltArtifact, FileNode, TerminalLine
│   ├── lib/
│   │   └── parseArtifact.ts     # regex-based XML → structured object
│   ├── hooks/
│   │   ├── useChat.ts           # SSE client — talks to /ask
│   │   └── useWebContainer.ts   # boots WebContainer, mounts files, runs commands
│   └── components/
│       ├── ChatPanel.tsx        # prompt input + streamed message rendering
│       ├── CodeEditor.tsx       # CodeMirror 6, language detected from extension
│       ├── FileTree.tsx         # collapsible file explorer
│       └── TerminalPanel.tsx    # scrolling log of shell output
├── vite.config.ts               # COOP/COEP headers — required by WebContainer
└── package.json
```

### 3.2 `parseArtifact.ts` — turning XML back into data

```ts
parseArtifact(raw: string): BoltArtifact | null
```

Steps:
1. If the input looks like a JSON envelope (from `/ask-sync`), unwrap `.response`.
2. Regex-match the outer `<boltArtifact id="..." title="...">...</boltArtifact>` block.
3. Regex-match every `<boltAction type="..." filePath="...">...</boltAction>` inside it.
4. For `type="file"` actions, dedent the content (the LLM indents content to match the surrounding XML, which isn't real code indentation) and pair it with `filePath`.
5. For `type="shell"` actions, trim the content into a runnable command string.

Two convenience exports flatten the result for consumers:
- `toFileMap(artifact)` → `{ "src/App.jsx": "...", "package.json": "..." }` — exactly what `WebContainer.mount()` expects after one more transform.
- `getShellCommands(artifact)` → ordered array of commands to `spawn()` sequentially.

### 3.3 `useChat.ts` — talking to the backend

A `fetch` call to `/ask` returns a `ReadableStream`. The hook:

1. Appends the user's message to local state immediately (optimistic).
2. Reads the stream chunk by chunk via `reader.read()`.
3. Splits each chunk on `\n`, looks for lines starting with `data:`, and `JSON.parse`s the payload.
4. On `type: "delta"` — appends to a running `streamText` string so the UI shows live token-by-token output.
5. On `type: "done"` — commits the full text as an assistant message, clears `streamText`, and calls the `onArtifact` callback (passed in from `App.tsx`) with the complete XML so it can be parsed and mounted.
6. On `type: "error"` — throws, caught and surfaced as an error message bubble.

An `AbortController` lets the user cancel generation mid-stream via the stop button.

### 3.4 `useWebContainer.ts` — the actual runtime

[WebContainer](https://webcontainers.io) boots a real, sandboxed Node.js environment inside the browser tab using WebAssembly — not a simulation. `npm install` really resolves and downloads packages; `npm run dev` really starts a Vite server, and that server's HTTP responses are tunneled into an `iframe` via a service-worker-like proxy.

The hook exposes three functions:

- **`mountFiles(files)`** — converts the flat `{ path: content }` map into WebContainer's nested `FileSystemTree` format (folders become `{ directory: { ... } }` nodes, files become `{ file: { contents } }` nodes) and calls `wc.mount(tree)`.
- **`runCommand(command)`** — splits a command string into `cmd` + `args`, calls `wc.spawn()`, and pipes `process.output` into the terminal line-by-line via a `WritableStream`.
- **`writeFile(path, content)`** — used when the user edits a file in CodeMirror, so changes propagate back into the live running app without a full remount.

The container is booted once and cached in a module-level variable (`globalWC`) since `WebContainer.boot()` can only be called once per page — calling it twice throws.

When the dev server inside the container becomes reachable, WebContainer fires a `server-ready` event with a `(port, url)` pair. That `url` is what gets dropped into the preview `<iframe>`.

### 3.5 `App.tsx` — wiring it all together

The orchestration is a single linear pipeline triggered by `handleArtifact`:

```ts
async function handleArtifact(fullResponse: string) {
  const artifact = parseArtifact(fullResponse);
  const fileMap  = toFileMap(artifact);

  setFiles(fileMap);                  // → renders in FileTree + CodeEditor
  await mountFiles(fileMap);          // → WebContainer.mount()

  for (const cmd of getShellCommands(artifact)) {
    await runCommand(cmd.command);    // → sequential spawn(), e.g. install then dev
  }
}
```

This function is passed into `useChat().sendMessage(text, handleArtifact)` as the `onArtifact` callback, so it fires automatically the instant the SSE stream emits its `done` event.

### 3.6 Required Vite config

WebContainer needs `SharedArrayBuffer`, which browsers only expose to cross-origin-isolated pages:

```ts
server: {
  headers: {
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Embedder-Policy': 'require-corp',
  },
}
```

Without these two headers, `WebContainer.boot()` throws immediately.

### 3.7 Running it

```bash
npm install
npm run dev   # http://localhost:5173
```

The backend must be running on `localhost:3000` at the same time — the frontend's `useChat.ts` has the API base URL hardcoded for local development.

---

## 4. End-to-end request lifecycle

1. User types "Build a todo app in React" into `ChatPanel` and hits Enter.
2. `useChat.sendMessage` appends the message to local state and opens an SSE connection to `POST /ask`.
3. Backend prepends `getSystemPrompt()` as `system` and `BASE_PROMPT` to the user's message, forwards to OpenRouter with `stream: true`.
4. OpenRouter streams tokens back; backend re-emits each as `data: {"type":"delta","content":"..."}`.
5. Frontend accumulates `streamText` and renders a live "Generating... (N files so far)" indicator in the chat.
6. Stream ends; backend sends `data: {"type":"done","fullResponse":"<boltArtifact>...</boltArtifact>"}`.
7. `parseArtifact()` extracts file and shell actions from the XML.
8. `mountFiles()` writes every file into the WebContainer's virtual filesystem.
9. `runCommand("npm install")` then `runCommand("npm run dev")` execute inside the container; output streams into `TerminalPanel` line by line.
10. WebContainer's dev server comes up, fires `server-ready`, and the returned URL is set as the preview `iframe`'s `src`.
11. User can click any file in `FileTree` to open it in `CodeEditor`; edits call `writeFile()` to sync changes live into the running app.

---

## 5. Key design decisions, summarized

| Decision | Reason |
|---|---|
| XML artifact format instead of JSON | Streamable — frontend can act on a `boltAction` as soon as its closing tag arrives |
| `BASE_PROMPT` only on first user turn | Avoids repeating boilerplate instructions and wasting tokens on every turn |
| Raw `fetch` to OpenRouter instead of an SDK | OpenRouter's actual wire format is plain OpenAI-compatible SSE; no SDK needed |
| `/ask-sync` alongside `/ask` | Lets you debug generation in Postman without handling SSE manually |
| WebContainer over a server-side sandbox | Real Node.js runtime with zero backend infra — npm install, vite, and the dev server all run client-side |
| Module-level `globalWC` singleton | `WebContainer.boot()` can only run once per page load |
| Dedent step in `parseArtifact` | LLM indents file content to match surrounding XML tags; that indentation isn't real code formatting |

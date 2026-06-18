import 'dotenv/config';
import express from 'express';
import type  { Request, Response } from 'express';
import { BASE_PROMPT, getSystemPrompt } from './prompts.js';

// ─── Config ───────────────────────────────────────────────────────────────────

const PORT              = process.env.PORT ?? 3000;
const OPENROUTER_API_KEY = process.env.OPENROUTER_API_KEY!;
const MODEL             = 'nvidia/nemotron-3-super-120b-a12b:free';
const OPENROUTER_URL    = 'https://openrouter.ai/api/v1/chat/completions';

if (!OPENROUTER_API_KEY) {
  console.error('❌  OPENROUTER_API_KEY is not set in .env');
  process.exit(1);
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface Message {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

interface AskBody {
  messages: Message[];   // full conversation — first message is the user prompt
}

// ─── App ──────────────────────────────────────────────────────────────────────

const app = express();
app.use(express.json({ limit: '4mb' }));

app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (_req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

// ─── Health ───────────────────────────────────────────────────────────────────

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', model: MODEL, timestamp: new Date().toISOString() });
});

// ─── Helper: call OpenRouter with streaming ───────────────────────────────────

async function streamOpenRouter(
  messages: Message[],
  onChunk: (text: string) => void
): Promise<string> {
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
      'Content-Type':  'application/json',
      'HTTP-Referer':  'http://localhost:3000',   // required by OpenRouter
      'X-Title':       'Bolt Clone',
    },
    body: JSON.stringify({
      model:    MODEL,
      stream:   true,
      messages: [
        { role: 'system', content: getSystemPrompt() },
        ...messages.map((m, i) =>
          // Prepend BASE_PROMPT only to the very first user message
          i === 0 && m.role === 'user'
            ? { role: 'user', content: `${BASE_PROMPT}\n\n${m.content}` }
            : m
        ),
      ],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenRouter ${response.status}: ${err}`);
  }

  if (!response.body) throw new Error('No response body from OpenRouter');

  const decoder = new TextDecoder();
  let fullText  = '';

  // Node 18+ ReadableStream — iterate chunks
  for await (const raw of response.body as unknown as AsyncIterable<Uint8Array>) {
    const chunk = decoder.decode(raw, { stream: true });

    // Each chunk may contain multiple SSE lines
    for (const line of chunk.split('\n')) {
      const trimmed = line.trim();

      if (!trimmed.startsWith('data:')) continue;

      const data = trimmed.slice(5).trim();

      if (data === '[DONE]') break;

      try {
        const parsed  = JSON.parse(data);
        const content = parsed.choices?.[0]?.delta?.content;
        if (content) {
          fullText += content;
          onChunk(content);
        }
      } catch {
        // partial JSON line — skip
      }
    }
  }

  return fullText;
}

// ─── Helper: call OpenRouter without streaming ────────────────────────────────

async function callOpenRouter(messages: Message[]): Promise<{ text: string; usage: object }> {
  const response = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${OPENROUTER_API_KEY}`,
      'Content-Type':  'application/json',
      'HTTP-Referer':  'http://localhost:3000',
      'X-Title':       'Bolt Clone',
    },
    body: JSON.stringify({
      model:    MODEL,
      stream:   false,
      messages: [
        { role: 'system', content: getSystemPrompt() },
        ...messages.map((m, i) =>
          i === 0 && m.role === 'user'
            ? { role: 'user', content: `${BASE_PROMPT}\n\n${m.content}` }
            : m
        ),
      ],
    }),
  });

  if (!response.ok) {
    const err = await response.text();
    throw new Error(`OpenRouter ${response.status}: ${err}`);
  }

  const json  = await response.json();
  const text  = json.choices?.[0]?.message?.content ?? '';
  const usage = json.usage ?? {};

  return { text, usage };
}

// ─── POST /ask  (SSE streaming) ───────────────────────────────────────────────
//
//  Body:    { messages: [{ role, content }, ...] }
//
//  SSE events sent back:
//    data: { type: "delta",  content: "..." }
//    data: { type: "done",   fullResponse: "..." }
//    data: { type: "error",  message: "..." }

app.post('/ask', async (req: Request<{}, {}, AskBody>, res: Response) => {
  const { messages } = req.body;

  if (!messages?.length || messages[0]?.role !== 'user') {
    return res.status(400).json({ error: 'messages must be a non-empty array starting with a user message' });
  }

  // SSE headers
  res.setHeader('Content-Type',  'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection',    'keep-alive');
  res.flushHeaders();

  const sse = (payload: object) => res.write(`data: ${JSON.stringify(payload)}\n\n`);

  try {
    const fullResponse = await streamOpenRouter(messages, (text) => {
      sse({ type: 'delta', content: text });
    });

    sse({ type: 'done', fullResponse });
    res.end();

    console.log(`[/ask] done — ${fullResponse.length} chars`);
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/ask] error:', message);
    sse({ type: 'error', message });
    res.end();
  }
});

// ─── POST /ask-sync  (JSON — easiest to test in Postman) ─────────────────────
//
//  Body:    { messages: [{ role, content }, ...] }
//  Response:{ response: string, usage: object }

app.post('/ask-sync', async (req: Request<{}, {}, AskBody>, res: Response) => {
  const { messages } = req.body;

  if (!messages?.length || messages[0]?.role !== 'user') {
    return res.status(400).json({ error: 'messages must be a non-empty array starting with a user message' });
  }

  try {
    const { text, usage } = await callOpenRouter(messages);
    console.log(`[/ask-sync] done — ${text.length} chars`);
    res.json({ response: text, usage });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    console.error('[/ask-sync] error:', message);
    res.status(500).json({ error: message });
  }
});

// ─── POST /template  (detect react vs node from the first prompt) ─────────────

app.post('/template', (req: Request<{}, {}, { prompt: string }>, res: Response) => {
  const { prompt = '' } = req.body;
  const lower = prompt.toLowerCase();

  let template: 'react' | 'node' | null = null;
  if (/\b(react|vite|jsx|tsx|component|frontend|ui)\b/.test(lower)) template = 'react';
  else if (/\b(node|express|server|api|backend|rest)\b/.test(lower))  template = 'node';

  res.json({ template });
});

// ─── Start ────────────────────────────────────────────────────────────────────

app.listen(PORT, () => {
  console.log(`\n✅  Server on http://localhost:${PORT}`);
  console.log(`    POST  /ask         streaming SSE`);
  console.log(`    POST  /ask-sync    JSON (Postman-friendly)`);
  console.log(`    POST  /template    template detection`);
  console.log(`    GET   /health      liveness\n`);
});

export default app;
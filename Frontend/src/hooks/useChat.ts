import { useState, useCallback, useRef } from 'react';
import type { Message } from '../types';

const API = 'http://localhost:3000';

export function useChat() {
  const [messages, setMessages]     = useState<Message[]>([]);
  const [streaming, setStreaming]   = useState(false);
  const [streamText, setStreamText] = useState('');
  const abortRef = useRef<AbortController | null>(null);

  const sendMessage = useCallback(async (
    userContent: string,
    onArtifact: (fullResponse: string) => void,
  ) => {
    const userMsg: Message = { role: 'user', content: userContent };
    const updatedMessages  = [...messages, userMsg];
    setMessages(updatedMessages);
    setStreaming(true);
    setStreamText('');

    abortRef.current = new AbortController();

    try {
      const res = await fetch(`${API}/ask`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: updatedMessages }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`);

      const reader  = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let full   = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const data = line.slice(5).trim();

          try {
            const event = JSON.parse(data);

            if (event.type === 'delta') {
              full += event.content;
              setStreamText(full);
            } else if (event.type === 'done') {
              const finalText = event.fullResponse ?? full;
              setMessages((prev) => [...prev, { role: 'assistant', content: finalText }]);
              setStreamText('');
              onArtifact(finalText);
            } else if (event.type === 'error') {
              throw new Error(event.message);
            }
          } catch {
            // skip unparseable lines
          }
        }
      }
    } catch (err: unknown) {
      if ((err as Error).name !== 'AbortError') {
        console.error('[useChat]', err);
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: `Error: ${(err as Error).message}` },
        ]);
      }
    } finally {
      setStreaming(false);
      setStreamText('');
    }
  }, [messages]);

  const stop = useCallback(() => {
    abortRef.current?.abort();
    setStreaming(false);
    setStreamText('');
  }, []);

  const reset = useCallback(() => {
    setMessages([]);
    setStreamText('');
  }, []);

  return { messages, streaming, streamText, sendMessage, stop, reset };
}
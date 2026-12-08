"use client";

import Image from "next/image";
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import f1Logo from "./assets/F1.png";
import Bubble from "./components/Bubble";
import LoadingBubble from "./components/LoadingBubble";
import PromptSuggestionsRow from "./components/PromptSuggestionsRow";
import type { ChatMessage } from "@/lib/types";

async function readError(res: Response): Promise<string> {
  const data = await res.json().catch(() => null);
  return (data as { error?: string } | null)?.error ?? `The request failed (status ${res.status}). Try again.`;
}

export default function Home() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const threadRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Keep the newest message in view, including while an answer streams in.
  useEffect(() => {
    const el = threadRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, isLoading, error]);

  // Grow the input with its content, up to a limit.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const send = async (text: string) => {
    const content = text.trim();
    if (!content || isLoading) return;

    const history: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages([...history, { role: "assistant", content: "" }]);
    setInput("");
    setIsLoading(true);
    setError(null);

    try {
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
      });
      if (!res.ok || !res.body) throw new Error(await readError(res));

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let answer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        answer += decoder.decode(value, { stream: true });
        setMessages([...history, { role: "assistant", content: answer }]);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "The answer couldn't load. Try again.");
      // Drop the empty placeholder so the chat doesn't show a blank answer.
      setMessages(history);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void send(input);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      void send(input);
    }
  };

  const startNewChat = () => {
    if (isLoading) return;
    setMessages([]);
    setError(null);
    setInput("");
    inputRef.current?.focus();
  };

  const noMessages = messages.length === 0;
  const lastMessage = messages[messages.length - 1];
  const showLoader = isLoading && lastMessage?.role === "assistant" && lastMessage.content === "";

  return (
    <div className="app">
      <div className="kerb" aria-hidden="true" />

      <header className="topbar">
        <div className="brand">
          <Image src={f1Logo} alt="" width={48} height={48} priority />
          <span className="brand-name">F1GPT</span>
        </div>
        {!noMessages && (
          <button type="button" className="new-chat" onClick={startNewChat} disabled={isLoading}>
            New chat
          </button>
        )}
      </header>

      <div className="thread" ref={threadRef}>
        <div className="thread-inner" aria-live="polite">
          {noMessages ? (
            <div className="welcome">
              <h1>Ask anything about Formula 1</h1>
              <p>Drivers, teams, rules and results, answered from the latest season data.</p>
              <PromptSuggestionsRow onPromptClick={(p) => void send(p)} />
            </div>
          ) : (
            messages.map((message, index) =>
              message.role === "assistant" && message.content === "" ? null : (
                <Bubble key={`message-${index}`} message={message} />
              ),
            )
          )}
          {showLoader && <LoadingBubble />}
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
        </div>
      </div>

      <form className="composer" onSubmit={onSubmit}>
        <div className="composer-inner">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            rows={1}
            placeholder="Ask about drivers, teams, rules or results"
            aria-label="Ask a question about Formula 1"
          />
          <button type="submit" disabled={isLoading || !input.trim()}>
            Ask
          </button>
        </div>
        <p className="composer-hint">Enter to send, Shift+Enter for a new line</p>
      </form>
    </div>
  );
}
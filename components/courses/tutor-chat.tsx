"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import ReactMarkdown from "react-markdown";
import { toast } from "sonner";

type Role = "user" | "model";
type Message = { role: Role; text: string };

interface TutorChatProps {
  courseId: string;
  courseTitle: string;
  onClose: () => void;
}

function deriveSuggestions(title: string): string[] {
  const t = title.trim() || "this topic";
  return [
    `Explain the basics of ${t} again`,
    `Give me a real-world example from ${t}`,
    `Quiz me on ${t}`,
  ];
}

export function TutorChat({ courseId, courseTitle, onClose }: TutorChatProps) {
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  const suggestions = deriveSuggestions(courseTitle);

  // Auto-scroll on new messages
  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages]);

  // Focus management: save previously focused element on mount, restore on unmount,
  // and trap Tab navigation within the panel.
  useEffect(() => {
    previousFocusRef.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    // Focus the textarea so users can start typing immediately
    textareaRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onClose();
        return;
      }
      if (e.key !== "Tab" || !panelRef.current) return;
      const focusables = panelRef.current.querySelectorAll<HTMLElement>(
        'button:not([disabled]), [href], input:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      previousFocusRef.current?.focus();
    };
  }, [onClose]);

  const sendMessage = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed || streaming) return;

      const nextHistory: Message[] = [...messages, { role: "user", text: trimmed }];
      setMessages([...nextHistory, { role: "model", text: "" }]);
      setInput("");
      setStreaming(true);

      try {
        const res = await fetch(`/api/courses/${courseId}/tutor`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            history: nextHistory.slice(0, -1).slice(-8),
            message: trimmed,
          }),
        });

        if (!res.ok || !res.body) {
          throw new Error(`Request failed (${res.status})`);
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          buffer = events.pop() ?? "";
          for (const evt of events) {
            const line = evt.trim();
            if (!line.startsWith("data:")) continue;
            const payload = line.slice(5).trim();
            if (!payload) continue;
            try {
              const data = JSON.parse(payload) as {
                text?: string;
                done?: boolean;
                error?: string;
              };
              if (data.error) {
                throw new Error(data.error);
              }
              if (data.text) {
                setMessages((prev) => {
                  const copy = prev.slice();
                  const last = copy[copy.length - 1];
                  if (last && last.role === "model") {
                    copy[copy.length - 1] = {
                      role: "model",
                      text: last.text + data.text,
                    };
                  }
                  return copy;
                });
              }
            } catch (err) {
              if (err instanceof Error && err.message) throw err;
            }
          }
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Tutor failed to respond";
        toast.error(msg);
        setMessages((prev) => {
          const copy = prev.slice();
          const last = copy[copy.length - 1];
          if (last && last.role === "model" && last.text === "") {
            copy.pop();
          }
          return copy;
        });
      } finally {
        setStreaming(false);
      }
    },
    [courseId, messages, streaming],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  return (
    <aside
      ref={panelRef}
      role="complementary"
      aria-label="Live tutor chat"
      className="fixed right-0 top-0 z-50 flex h-screen w-[400px] flex-col border-l border-[#E5E4E1] bg-white shadow-2xl animate-in slide-in-from-right duration-200 motion-reduce:animate-none"
    >
      {/* Header */}
      <header className="flex items-start justify-between gap-2 border-b border-[#E5E4E1] px-5 py-4">
        <div className="min-w-0">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-[#3D8A5A]">
            Live Tutor
          </p>
          <h2 className="truncate text-sm font-bold text-[#1A1918]">
            {courseTitle}
          </h2>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close tutor chat"
          className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[#6D6C6A] transition-colors hover:bg-[#F5F4F1] hover:text-[#1A1918]"
        >
          <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path
              d="M3 3l10 10M13 3L3 13"
              stroke="currentColor"
              strokeWidth="1.5"
              strokeLinecap="round"
            />
          </svg>
        </button>
      </header>

      {/* Messages */}
      <div
        ref={listRef}
        role="log"
        aria-live="polite"
        aria-label="Conversation with tutor"
        className="flex-1 overflow-y-auto px-5 py-4"
      >
        {messages.length === 0 ? (
          <div className="flex flex-col gap-4">
            <div className="rounded-2xl bg-[#F5F4F1] px-4 py-3">
              <p className="text-sm text-[#1A1918]">
                Hi! I&apos;m your tutor for{" "}
                <span className="font-semibold">{courseTitle}</span>. Ask me
                anything about the material — I&apos;ll adapt to how you learn
                best.
              </p>
            </div>
            <p className="text-[10px] font-semibold uppercase tracking-wider text-[#9C9B99]">
              Try asking
            </p>
            <div className="flex flex-col gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => sendMessage(s)}
                  className="rounded-xl border border-[#E5E4E1] bg-white px-3 py-2.5 text-left text-sm text-[#1A1918] transition-colors hover:border-[#3D8A5A] hover:bg-[#EBF7F0]"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`flex ${
                  m.role === "user" ? "justify-end" : "justify-start gap-2"
                }`}
              >
                {m.role === "model" && (
                  <span
                    aria-hidden="true"
                    className="mt-1 flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full bg-[#3D8A5A] text-[10px] font-bold text-white"
                  >
                    T
                  </span>
                )}
                <div
                  className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed ${
                    m.role === "user"
                      ? "bg-[#3D8A5A] text-white"
                      : "bg-[#F5F4F1] text-[#1A1918]"
                  }`}
                >
                  {m.role === "model" ? (
                    m.text ? (
                      <div className="prose prose-sm max-w-none [&_p]:my-1 [&_ul]:my-1 [&_ol]:my-1 [&_li]:my-0">
                        <ReactMarkdown>{m.text}</ReactMarkdown>
                      </div>
                    ) : (
                      <span
                        aria-label="Tutor is typing"
                        className="inline-flex gap-1"
                      >
                        <span className="h-1.5 w-1.5 animate-bounce motion-reduce:animate-none rounded-full bg-[#9C9B99] [animation-delay:-0.3s]" />
                        <span className="h-1.5 w-1.5 animate-bounce motion-reduce:animate-none rounded-full bg-[#9C9B99] [animation-delay:-0.15s]" />
                        <span className="h-1.5 w-1.5 animate-bounce motion-reduce:animate-none rounded-full bg-[#9C9B99]" />
                      </span>
                    )
                  ) : (
                    <span className="whitespace-pre-wrap">{m.text}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendMessage(input);
        }}
        className="border-t border-[#E5E4E1] px-4 py-3"
      >
        <div className="flex items-end gap-2">
          <textarea
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            placeholder="Ask a follow-up question…"
            rows={1}
            disabled={streaming}
            aria-label="Message tutor"
            className="max-h-32 min-h-[40px] flex-1 resize-none rounded-2xl border border-[#E5E4E1] bg-white px-3.5 py-2.5 text-sm text-[#1A1918] placeholder:text-[#9C9B99] focus:border-[#3D8A5A] focus:outline-none disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={streaming || input.trim().length === 0}
            aria-label="Send message"
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-[#3D8A5A] text-white transition-opacity hover:opacity-80 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path
                d="M2 8l12-6-5 14-2-6-5-2z"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            </svg>
          </button>
        </div>
        <p className="mt-2 text-[10px] text-[#9C9B99]">
          Enter to send · Shift+Enter for newline
        </p>
      </form>
    </aside>
  );
}

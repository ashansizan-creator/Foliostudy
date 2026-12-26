"use client";

import { useState, useRef, useEffect } from "react";
import {
  BookOpen,
  ChevronDown,
  ChevronUp,
  FileText,
  History,
  Lightbulb,
  Loader2,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
} from "lucide-react";
import type { ChatSession, CourseDocument } from "@/types/database";
import type { ChatCitation, ChatMessage, ConceptVisual } from "@/types/app";
import { safeFetchJson } from "@/lib/http";
import { StudyMarkdown } from "@/components/ui/StudyMarkdown";
import { ConceptVisualCard } from "@/components/chat/ConceptVisualCard";

interface CourseChatPanelProps {
  courseId: string;
  courseName: string;
  documents: CourseDocument[];
  initialSessions: ChatSession[];
}

const STARTER_PROMPTS = [
  "Summarize the core concepts across these PDFs.",
  "List the key definitions and formulas I should memorize.",
  "Explain the trickiest topic in simple terms with an example.",
  "Create a structured exam study outline from these materials.",
];

export function CourseChatPanel({
  courseId,
  courseName,
  documents,
  initialSessions,
}: CourseChatPanelProps) {
  const readyDocs = documents.filter((d) => d.status === "ready");
  const [sessions, setSessions] = useState<ChatSession[]>(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(
    initialSessions[0]?.id ?? null
  );
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [mobileThreadsOpen, setMobileThreadsOpen] = useState(false);

  // Empty array = search ALL ready PDFs in the course
  const [selectedDocIds, setSelectedDocIds] = useState<string[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expandedCitations, setExpandedCitations] = useState<
    Record<string, boolean>
  >({});

  // On-demand visual generation state keyed by message id
  const [visualizingIds, setVisualizingIds] = useState<Record<string, boolean>>(
    {}
  );
  const [visualErrors, setVisualErrors] = useState<Record<string, string>>({});

  const scrollEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!activeSessionId) {
      setMessages([]);
      return;
    }

    let cancelled = false;
    async function loadSessionMessages() {
      setLoadingMessages(true);
      try {
        const res = await fetch(
          `/api/courses/${courseId}/sessions?sessionId=${activeSessionId}`
        );
        if (res.ok && !cancelled) {
          const data = await res.json();
          const loaded: ChatMessage[] = (data.messages ?? []).map(
            (m: {
              id: string;
              session_id: string;
              role: "user" | "assistant";
              content: string;
              citations: ChatCitation[] | null;
              visual?: ConceptVisual | null;
              created_at: string;
            }) => ({
              ...m,
              citations: Array.isArray(m.citations) ? m.citations : [],
              visual:
                m.visual && typeof m.visual === "object" ? m.visual : null,
            })
          );
          setMessages(loaded);
        }
      } finally {
        if (!cancelled) setLoadingMessages(false);
      }
    }

    loadSessionMessages();
    return () => {
      cancelled = true;
    };
  }, [activeSessionId, courseId]);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, streaming]);

  // Auto-resize chat textarea cleanly up to 144px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 144)}px`;
  }, [input]);

  function toggleDocFilter(docId: string) {
    setSelectedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId]
    );
  }

  async function refreshSessions() {
    const res = await fetch(`/api/courses/${courseId}/sessions`);
    if (res.ok) {
      const data = await res.json();
      setSessions(data.sessions ?? []);
    }
  }

  async function handleDeleteSession(id: string) {
    const res = await fetch(
      `/api/courses/${courseId}/sessions?sessionId=${id}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const remaining = sessions.filter((s) => s.id !== id);
      setSessions(remaining);
      if (activeSessionId === id) {
        setActiveSessionId(remaining[0]?.id ?? null);
      }
    }
  }

  async function handleVisualize(msg: ChatMessage, msgIndex: number) {
    if (visualizingIds[msg.id]) return;

    // Grab the preceding user question as helpful topic context
    const precedingUserMsg = [...messages.slice(0, msgIndex)]
      .reverse()
      .find((m) => m.role === "user");

    setVisualizingIds((prev) => ({ ...prev, [msg.id]: true }));
    setVisualErrors((prev) => {
      const next = { ...prev };
      delete next[msg.id];
      return next;
    });

    try {
      const data = await safeFetchJson<{ visual: ConceptVisual }>(
        `/api/courses/${courseId}/chat/visualize`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            messageId: msg.id,
            messageContent: msg.content,
            userQuestion: precedingUserMsg?.content,
          }),
        }
      );

      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id ? { ...m, visual: data.visual } : m
        )
      );
    } catch (err) {
      setVisualErrors((prev) => ({
        ...prev,
        [msg.id]:
          err instanceof Error
            ? err.message
            : "Could not generate visual explainer.",
      }));
    } finally {
      setVisualizingIds((prev) => ({ ...prev, [msg.id]: false }));
    }
  }

  async function sendMessage(overrideText?: string) {
    const text = (overrideText ?? input).trim();
    if (!text || streaming) return;

    setError(null);
    setInput("");
    setStreaming(true);

    const tempUserId = `temp-user-${Date.now()}`;
    const tempAiId = `temp-ai-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      {
        id: tempUserId,
        session_id: activeSessionId ?? "pending",
        role: "user",
        content: text,
        citations: [],
        created_at: new Date().toISOString(),
      },
      {
        id: tempAiId,
        session_id: activeSessionId ?? "pending",
        role: "assistant",
        content: "",
        citations: [],
        visual: null,
        created_at: new Date().toISOString(),
      },
    ]);

    try {
      const res = await fetch(`/api/courses/${courseId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          sessionId: activeSessionId,
          selectedDocumentIds: selectedDocIds.length > 0 ? selectedDocIds : null,
        }),
      });

      if (!res.ok) {
        const rawErr = await res.text();
        let errMessage = `Failed to get AI response (HTTP ${res.status})`;
        if (rawErr.trim()) {
          try {
            const parsed = JSON.parse(rawErr);
            if (typeof parsed.error === "string") errMessage = parsed.error;
          } catch {
            // Keep HTTP status fallback
          }
        }
        throw new Error(errMessage);
      }

      if (!res.body) {
        throw new Error("No response stream returned");
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let resolvedSessionId = activeSessionId;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split("\n\n");
        buffer = frames.pop() ?? "";

        for (const frame of frames) {
          const lines = frame.split("\n");
          let eventType = "message";
          let dataLine = "";
          for (const line of lines) {
            if (line.startsWith("event:")) {
              eventType = line.slice(6).trim();
            } else if (line.startsWith("data:")) {
              dataLine += line.slice(5).trim();
            }
          }
          if (!dataLine) continue;
          const payload = JSON.parse(dataLine);

          if (eventType === "meta") {
            resolvedSessionId = payload.sessionId;
            const cits: ChatCitation[] = payload.citations ?? [];
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId
                  ? { ...m, session_id: payload.sessionId, citations: cits }
                  : m
              )
            );
          } else if (eventType === "delta") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === tempAiId
                  ? { ...m, content: m.content + (payload.text ?? "") }
                  : m
              )
            );
          } else if (eventType === "done") {
            if (payload.messageId) {
              setMessages((prev) =>
                prev.map((m) =>
                  m.id === tempAiId ? { ...m, id: payload.messageId } : m
                )
              );
            }
          } else if (eventType === "error") {
            throw new Error(payload.error || "Streaming error");
          }
        }
      }

      if (resolvedSessionId && resolvedSessionId !== activeSessionId) {
        setActiveSessionId(resolvedSessionId);
      }
      await refreshSessions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to send message";
      setError(msg);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === tempAiId && !m.content
            ? { ...m, content: `⚠️ ${msg}` }
            : m
        )
      );
    } finally {
      setStreaming(false);
    }
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5">
      {/* Mobile Compact Thread Toggle Bar */}
      <div className="lg:hidden rounded-2xl bg-white border border-stone-200/90 overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3.5 py-2.5">
          <button
            type="button"
            onClick={() => setMobileThreadsOpen((o) => !o)}
            className="inline-flex items-center gap-2 text-xs font-semibold text-zinc-700 cursor-pointer"
          >
            <History className="w-4 h-4 text-indigo-600" />
            <span>Chat History ({sessions.length})</span>
            {mobileThreadsOpen ? (
              <ChevronUp className="w-3.5 h-3.5 text-zinc-400" />
            ) : (
              <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveSessionId(null);
              setMessages([]);
              setError(null);
              setMobileThreadsOpen(false);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-700 cursor-pointer"
          >
            <MessageSquarePlus className="w-3.5 h-3.5" />
            <span>New Chat</span>
          </button>
        </div>

        {mobileThreadsOpen && (
          <div className="border-t border-stone-100 max-h-48 overflow-y-auto p-2 space-y-1">
            {sessions.length === 0 ? (
              <p className="px-3 py-3 text-xs text-zinc-400 text-center">
                No saved threads yet.
              </p>
            ) : (
              sessions.map((s) => (
                <div
                  key={s.id}
                  onClick={() => {
                    setActiveSessionId(s.id);
                    setMobileThreadsOpen(false);
                  }}
                  className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs cursor-pointer ${
                    activeSessionId === s.id
                      ? "bg-indigo-50 text-indigo-800 font-medium"
                      : "text-zinc-600 hover:bg-stone-50"
                  }`}
                >
                  <span className="truncate">{s.title}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleDeleteSession(s.id);
                    }}
                    className="rounded p-1 text-zinc-400 hover:text-rose-600 shrink-0"
                    title="Delete chat"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))
            )}
          </div>
        )}
      </div>

      {/* Desktop Thread History Sidebar */}
      <div className="hidden lg:flex lg:col-span-3 rounded-2xl bg-white border border-stone-200/90 flex-col overflow-hidden h-[74vh]">
        <div className="p-3 border-b border-stone-100">
          <button
            type="button"
            onClick={() => {
              setActiveSessionId(null);
              setMessages([]);
              setError(null);
            }}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-medium text-white hover:bg-indigo-700 transition-colors cursor-pointer"
          >
            <MessageSquarePlus className="w-4 h-4" />
            <span>New Chat Thread</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1">
          {sessions.length === 0 ? (
            <p className="px-3 py-6 text-xs text-zinc-400 text-center">
              Your saved chats for {courseName} will appear here.
            </p>
          ) : (
            sessions.map((s) => (
              <div
                key={s.id}
                className={`group flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs transition-colors cursor-pointer ${
                  activeSessionId === s.id
                    ? "bg-indigo-50 text-indigo-800 font-medium"
                    : "text-zinc-600 hover:bg-stone-50"
                }`}
                onClick={() => setActiveSessionId(s.id)}
              >
                <span className="truncate">{s.title}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleDeleteSession(s.id);
                  }}
                  className="opacity-0 group-hover:opacity-100 rounded p-1 text-zinc-400 hover:text-rose-600 cursor-pointer shrink-0"
                  title="Delete chat"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Main Chat Panel */}
      <div className="lg:col-span-9 rounded-2xl bg-white border border-stone-200/90 flex flex-col overflow-hidden h-[calc(100dvh-14rem)] min-h-[460px] lg:h-[74vh]">
        {/* PDF Scope Filter Bar (horizontal scroll on mobile) */}
        <div className="px-3.5 sm:px-4 py-2.5 border-b border-stone-100 bg-stone-50/70 flex items-center gap-2 overflow-x-auto">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 shrink-0">
            Scope:
          </span>
          <button
            type="button"
            onClick={() => setSelectedDocIds([])}
            className={`rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
              selectedDocIds.length === 0
                ? "bg-indigo-600 text-white"
                : "bg-white border border-stone-200 text-zinc-600 hover:bg-stone-100"
            }`}
          >
            All PDFs ({readyDocs.length})
          </button>
          {readyDocs.map((doc) => {
            const active = selectedDocIds.includes(doc.id);
            return (
              <button
                key={doc.id}
                type="button"
                onClick={() => toggleDocFilter(doc.id)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium transition-colors max-w-[165px] shrink-0 cursor-pointer ${
                  active
                    ? "bg-indigo-100 text-indigo-800 border border-indigo-300"
                    : "bg-white border border-stone-200 text-zinc-600 hover:bg-stone-100"
                }`}
              >
                <FileText className="w-3 h-3 shrink-0" />
                <span className="truncate">{doc.title}</span>
              </button>
            );
          })}
        </div>

        {/* Message List */}
        <div className="flex-1 overflow-y-auto px-3.5 sm:px-5 py-4 sm:py-5 space-y-4 sm:space-y-5">
          {loadingMessages ? (
            <div className="flex items-center justify-center py-12 text-sm text-zinc-400 gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Loading conversation...</span>
            </div>
          ) : messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center max-w-lg mx-auto py-6 px-2">
              <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mb-3">
                <Sparkles className="w-6 h-6" />
              </div>
              <h3 className="text-base font-semibold text-zinc-900">
                Ask anything about {courseName}
              </h3>
              <p className="text-xs text-zinc-500 mt-1 mb-5 leading-relaxed">
                {readyDocs.length > 0
                  ? `Grounded in ${readyDocs.length} indexed PDF${readyDocs.length === 1 ? "" : "s"} with compact page citations & on-demand concept visuals.`
                  : "Upload PDFs in the Files tab first so Gemini can ground its answers in your course materials."}
              </p>

              {readyDocs.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 w-full">
                  {STARTER_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => sendMessage(prompt)}
                      className="text-left rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-indigo-50/60 hover:border-indigo-200 px-3.5 py-2.5 text-xs text-zinc-700 leading-relaxed transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((msg, msgIndex) => {
              const isUser = msg.role === "user";
              const uniqueCits = msg.citations ?? [];
              const showCits = expandedCitations[msg.id] ?? false;
              const isStreamingThisMsg =
                streaming && msgIndex === messages.length - 1;
              const isVisualizing = Boolean(visualizingIds[msg.id]);
              const visualError = visualErrors[msg.id];
              const canShowActions =
                !isUser &&
                !isStreamingThisMsg &&
                msg.content.trim().length > 0 &&
                !msg.content.startsWith("⚠️");

              return (
                <div
                  key={msg.id}
                  className={`flex ${isUser ? "justify-end" : "justify-start"}`}
                >
                  <div
                    className={`rounded-2xl px-3.5 sm:px-4 py-3 ${
                      isUser
                        ? "max-w-[90%] sm:max-w-[82%] bg-indigo-600 text-white text-[15px] sm:text-sm"
                        : "max-w-[96%] sm:max-w-[88%] bg-stone-50 border border-stone-200/80 text-zinc-900"
                    }`}
                  >
                    {isUser ? (
                      <p className="whitespace-pre-wrap leading-relaxed break-words">
                        {msg.content}
                      </p>
                    ) : (
                      <>
                        {msg.content ? (
                          <StudyMarkdown
                            content={msg.content}
                            onCitationClick={() =>
                              setExpandedCitations((prev) => ({
                                ...prev,
                                [msg.id]: true,
                              }))
                            }
                          />
                        ) : (
                          <div className="flex items-center gap-2 text-xs text-zinc-400 py-1">
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            <span>Reading course PDFs...</span>
                          </div>
                        )}

                        {/* On-Demand Concept Visual Card */}
                        {isVisualizing && !msg.visual && (
                          <div className="mt-3.5 rounded-2xl bg-white border border-indigo-200/80 px-4 py-5 flex items-center justify-center gap-2.5 text-xs font-medium text-indigo-700">
                            <Loader2 className="w-4 h-4 animate-spin" />
                            <span>Creating visual concept explainer...</span>
                          </div>
                        )}

                        {visualError && !isVisualizing && (
                          <div className="mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900 flex items-center justify-between gap-2">
                            <span>{visualError}</span>
                            <button
                              type="button"
                              onClick={() => handleVisualize(msg, msgIndex)}
                              className="shrink-0 font-semibold text-amber-800 hover:underline cursor-pointer"
                            >
                              Retry
                            </button>
                          </div>
                        )}

                        {msg.visual && (
                          <ConceptVisualCard
                            visual={msg.visual}
                            regenerating={isVisualizing}
                            onRegenerate={() => handleVisualize(msg, msgIndex)}
                          />
                        )}

                        {/* Quick Action Buttons: Visualize & Explain Simpler */}
                        {canShowActions && (
                          <div className="mt-3 pt-2.5 border-t border-stone-200/80 flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              {!msg.visual && (
                                <button
                                  type="button"
                                  disabled={isVisualizing}
                                  onClick={() => handleVisualize(msg, msgIndex)}
                                  className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-indigo-50 border border-indigo-200/90 px-3 py-1 text-xs font-medium text-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
                                >
                                  {isVisualizing ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : (
                                    <Sparkles className="w-3.5 h-3.5" />
                                  )}
                                  <span>Visualize</span>
                                </button>
                              )}

                              <button
                                type="button"
                                disabled={streaming}
                                onClick={() =>
                                  sendMessage(
                                    "Explain your previous answer much more simply, using plain everyday language and an intuitive analogy."
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-full bg-white hover:bg-amber-50 border border-stone-200 hover:border-amber-200 px-3 py-1 text-xs font-medium text-zinc-700 hover:text-amber-800 disabled:opacity-50 transition-colors cursor-pointer"
                              >
                                <Lightbulb className="w-3.5 h-3.5 text-amber-500" />
                                <span>Explain simpler</span>
                              </button>
                            </div>

                            {uniqueCits.length > 0 && (
                              <button
                                type="button"
                                onClick={() =>
                                  setExpandedCitations((prev) => ({
                                    ...prev,
                                    [msg.id]: !showCits,
                                  }))
                                }
                                className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-700 hover:text-indigo-800 cursor-pointer"
                              >
                                <BookOpen className="w-3.5 h-3.5" />
                                <span>
                                  {uniqueCits.length} Source
                                  {uniqueCits.length === 1 ? "" : "s"}
                                </span>
                                {showCits ? (
                                  <ChevronUp className="w-3.5 h-3.5" />
                                ) : (
                                  <ChevronDown className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                          </div>
                        )}

                        {uniqueCits.length > 0 && showCits && (
                          <div className="mt-2.5 space-y-2">
                            {uniqueCits.slice(0, 6).map((c, idx) => (
                              <div
                                key={`${c.documentId}-${c.pageNumber}-${idx}`}
                                className="rounded-xl bg-white border border-stone-200 p-2.5 text-xs"
                              >
                                <div className="flex items-center justify-between gap-2 font-semibold text-zinc-800 mb-1">
                                  <span className="truncate">
                                    {c.documentTitle}
                                  </span>
                                  <span className="shrink-0 rounded-full bg-indigo-50 border border-indigo-200/70 px-2 py-0.5 text-[10px] text-indigo-700">
                                    p. {c.pageNumber}
                                  </span>
                                </div>
                                <p className="text-zinc-500 leading-relaxed line-clamp-3">
                                  {c.excerpt}
                                </p>
                              </div>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
          <div ref={scrollEndRef} />
        </div>

        {/* Bottom Input Composer (spacious, full-width, tap-friendly on mobile) */}
        <div className="p-3 sm:p-4 border-t border-stone-200 bg-white">
          {error && (
            <p className="text-xs text-rose-600 mb-2 px-1">{error}</p>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              sendMessage();
            }}
            className="flex items-end gap-2.5 w-full"
          >
            <textarea
              ref={textareaRef}
              rows={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  sendMessage();
                }
              }}
              placeholder={
                readyDocs.length > 0
                  ? "Ask about your course PDFs..."
                  : "Upload a PDF in the Files tab first..."
              }
              disabled={streaming}
              className="flex-1 min-w-0 min-h-[48px] max-h-36 resize-none rounded-2xl border border-stone-300 bg-stone-50/60 px-4 py-3 text-base sm:text-sm leading-snug text-zinc-900 placeholder:text-zinc-400 focus:bg-white focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            />
            <button
              type="submit"
              disabled={streaming || !input.trim()}
              className="h-12 w-12 inline-flex items-center justify-center rounded-2xl bg-indigo-600 text-white shadow-xs hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer shrink-0"
              title="Send message"
            >
              {streaming ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <Send className="w-5 h-5" />
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

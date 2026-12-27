"use client";

import { useEffect, useRef, useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import {
  Send,
  Sparkles,
  Wrench,
  CheckCircle2,
  XCircle,
  Loader2,
  ChevronDown,
  ChevronUp,
  RotateCcw,
  Info,
} from "lucide-react";
import { streamGenieChat } from "@/lib/api";
import { useAppStore } from "@/store/useAppStore";
import type { Cart, ChatMessage, OrderPreview, ToolTraceEntry } from "@/lib/types";

const SUGGESTED_PROMPTS = [
  "Order something spicy under ₹300 that arrives in 30 minutes",
  "Get me a light veg lunch with high rating",
  "Show my cart",
  "Track my order",
];

function renderFormattedText(text: string) {
  // Safe lightweight markdown renderer for bold, inline code, and bullet lines
  const lines = text.split("\n");
  return lines.map((line, idx) => {
    const isBullet = line.trim().startsWith("- ");
    const content = isBullet ? line.trim().slice(2) : line;
    const parts = content.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
    const rendered = parts.map((p, i) => {
      if (p.startsWith("**") && p.endsWith("**")) {
        return <strong key={i} className="font-semibold text-slate-900">{p.slice(2, -2)}</strong>;
      }
      if (p.startsWith("`") && p.endsWith("`")) {
        return (
          <code key={i} className="px-1.5 py-0.5 rounded bg-orange-50 text-orange-700 font-mono text-[11px]">
            {p.slice(1, -1)}
          </code>
        );
      }
      return <span key={i}>{p}</span>;
    });

    if (isBullet) {
      return (
        <div key={idx} className="flex items-start gap-2 ml-1 my-0.5">
          <span className="text-orange-500 mt-1.5 w-1.5 h-1.5 rounded-full bg-orange-500 shrink-0" />
          <span>{rendered}</span>
        </div>
      );
    }
    if (line.trim() === "") return <div key={idx} className="h-2" />;
    return <p key={idx} className="leading-relaxed">{rendered}</p>;
  });
}

function ToolTraceBlock({ trace }: { trace: ToolTraceEntry[] }) {
  const [open, setOpen] = useState(false);
  if (!trace || trace.length === 0) return null;

  return (
    <div className="mb-2.5 rounded-2xl bg-[#FFF8F1] border border-[#F1E6DA] overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-3.5 py-2 flex items-center justify-between text-left hover:bg-orange-50/50 transition"
      >
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-700">
          <Wrench className="w-3.5 h-3.5 text-orange-500" />
          <span>
            {trace.length} MCP tool call{trace.length > 1 ? "s" : ""}
          </span>
          <div className="flex items-center gap-1">
            {trace.map((t, i) => (
              <span
                key={i}
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                  t.status === "success"
                    ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                    : t.status === "error"
                    ? "bg-red-50 text-red-700 border border-red-200"
                    : "bg-amber-50 text-amber-700 border border-amber-200"
                }`}
              >
                {t.tool}
              </span>
            ))}
          </div>
        </div>
        {open ? (
          <ChevronUp className="w-3.5 h-3.5 text-slate-400" />
        ) : (
          <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
        )}
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            className="border-t border-[#F1E6DA] divide-y divide-[#F1E6DA]"
          >
            {trace.map((t, i) => (
              <div key={i} className="px-3.5 py-2.5 text-[11px]">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 font-mono font-semibold text-slate-800">
                    {t.status === "success" ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : t.status === "error" ? (
                      <XCircle className="w-3.5 h-3.5 text-red-600" />
                    ) : (
                      <Loader2 className="w-3.5 h-3.5 text-amber-600 animate-spin" />
                    )}
                    {t.tool}
                  </div>
                  {t.duration_ms !== undefined && (
                    <span className="text-slate-400">{t.duration_ms}ms</span>
                  )}
                </div>
                {t.summary && (
                  <p className="mt-1 text-slate-600 font-medium">{t.summary}</p>
                )}
                {Object.keys(t.args || {}).length > 0 && (
                  <pre className="mt-1.5 p-2 rounded-lg bg-white border border-slate-100 text-[10px] text-slate-600 overflow-x-auto">
                    {JSON.stringify(t.args, null, 2)}
                  </pre>
                )}
              </div>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function ChatView() {
  const {
    user,
    messages,
    activeSessionId,
    setMessages,
    refreshSessions,
    refreshOrders,
    setCart,
    setPreview,
    showToast,
  } = useAppStore();

  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [liveTrace, setLiveTrace] = useState<ToolTraceEntry[]>([]);
  const [liveText, setLiveText] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [lastFailedPrompt, setLastFailedPrompt] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, liveText, liveTrace, streaming]);

  const sendMessage = async (rawText: string) => {
    const text = rawText.trim();
    if (!text || streaming) return;

    setInput("");
    setErrorMsg(null);
    setLastFailedPrompt(null);
    setStreaming(true);
    setLiveTrace([]);
    setLiveText("");

    const userMsg: ChatMessage = {
      id: `local-u-${Date.now()}`,
      role: "user",
      content: text,
      created_at: new Date().toISOString(),
    };
    setMessages([...messages, userMsg]);

    let finalSessionId = activeSessionId;
    const accumulatedTrace: ToolTraceEntry[] = [];
    let accumulatedText = "";

    try {
      await streamGenieChat(
        { message: text, session_id: activeSessionId },
        (ev, data) => {
          if (ev === "session" && typeof data.session_id === "string") {
            finalSessionId = data.session_id;
            useAppStore.setState({ activeSessionId: finalSessionId });
          } else if (ev === "tool_start") {
            const entry: ToolTraceEntry = {
              tool: String(data.tool || "tool"),
              args: (data.args as Record<string, unknown>) || {},
              status: "running",
            };
            accumulatedTrace.push(entry);
            setLiveTrace([...accumulatedTrace]);
          } else if (ev === "tool_end") {
            const entry: ToolTraceEntry = {
              tool: String(data.tool || "tool"),
              args: (data.args as Record<string, unknown>) || {},
              status: data.status === "error" ? "error" : "success",
              duration_ms: typeof data.duration_ms === "number" ? data.duration_ms : undefined,
              summary: typeof data.summary === "string" ? data.summary : undefined,
              result: data.result as Record<string, unknown> | undefined,
            };
            const idx = accumulatedTrace.findIndex(
              (t) => t.tool === entry.tool && t.status === "running"
            );
            if (idx >= 0) accumulatedTrace[idx] = entry;
            else accumulatedTrace.push(entry);
            setLiveTrace([...accumulatedTrace]);
          } else if (ev === "token" && typeof data.text === "string") {
            accumulatedText += data.text;
            setLiveText(accumulatedText);
          } else if (ev === "cart_update") {
            if (Array.isArray(data.items)) {
              setCart(data as unknown as Cart);
            }
          } else if (ev === "preview") {
            setPreview(data as unknown as OrderPreview);
          } else if (ev === "error") {
            throw new Error(String(data.message || "Agent error"));
          } else if (ev === "done") {
            const content = String(data.content || accumulatedText);
            const trace = (data.tool_trace as ToolTraceEntry[]) || accumulatedTrace;
            const meta = (data.metadata as Record<string, unknown>) || {};
            if (typeof data.mode === "string") meta.mode = data.mode;
            if (typeof data.notice === "string") meta.notice = data.notice;

            const assistantMsg: ChatMessage = {
              id: `local-a-${Date.now()}`,
              role: "assistant",
              content,
              tool_trace: trace,
              metadata: meta,
              created_at: new Date().toISOString(),
            };
            setMessages([...useAppStore.getState().messages, assistantMsg]);
            if (meta.order_id) {
              void refreshOrders();
              showToast("success", `Order ${String(meta.order_id)} placed!`);
            }
          }
        }
      );
      void refreshSessions();
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Failed to reach Genie";
      setErrorMsg(msg);
      setLastFailedPrompt(text);
    } finally {
      setStreaming(false);
      setLiveTrace([]);
      setLiveText("");
    }
  };

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="px-6 py-4 border-b border-[#F1E6DA] bg-white/80 backdrop-blur-sm flex items-center justify-between">
        <div>
          <h1 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-orange-500" />
            Genie AI Assistant
          </h1>
          <p className="text-xs text-slate-500">
            Profile active: <span className="font-semibold text-slate-700 capitalize">{user?.diet}</span>
            {" • "}
            {user?.city}
            {user?.allergens && user.allergens.length > 0
              ? ` • Blocking: ${user.allergens.join(", ")}`
              : " • No allergens set"}
            {` • Budget ₹${user?.default_budget?.toFixed(0)}`}
          </p>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-6 space-y-5">
        {messages.length === 0 && !streaming ? (
          <div className="max-w-2xl mx-auto pt-8 sm:pt-14 text-center">
            <div className="w-16 h-16 mx-auto rounded-3xl bg-gradient-to-br from-orange-500 to-rose-500 text-white flex items-center justify-center shadow-card mb-5">
              <Sparkles className="w-8 h-8" />
            </div>
            <h2 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              What are you craving, {user?.name?.split(" ")[0] || "foodie"}?
            </h2>
            <p className="text-sm text-slate-500 mt-2 max-w-md mx-auto">
              I use real MCP tools to search safe restaurants, inspect menus, manage your cart, and verify every order before placing it.
            </p>

            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3 text-left">
              {SUGGESTED_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => sendMessage(prompt)}
                  className="p-4 rounded-2xl bg-white border border-[#F1E6DA] hover:border-orange-300 hover:shadow-card transition text-left group"
                >
                  <p className="text-sm font-medium text-slate-800 group-hover:text-orange-700 transition">
                    “{prompt}”
                  </p>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="max-w-3xl mx-auto space-y-5">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[88%] sm:max-w-[80%] ${
                    m.role === "user"
                      ? "bg-gradient-to-r from-orange-500 to-orange-600 text-white rounded-2xl rounded-br-md px-4 py-3 shadow-sm text-sm"
                      : "w-full sm:w-auto"
                  }`}
                >
                  {m.role === "assistant" ? (
                    <div>
                      {m.tool_trace && m.tool_trace.length > 0 && (
                        <ToolTraceBlock trace={m.tool_trace} />
                      )}
                      <div className="bg-white border border-[#F1E6DA] rounded-2xl rounded-bl-md px-4 py-3.5 shadow-soft text-sm text-slate-700">
                        {renderFormattedText(m.content)}
                      </div>
                      {m.metadata?.notice && (
                        <div className="mt-1.5 flex items-start gap-1.5 text-[10px] text-slate-500 px-1">
                          <Info className="w-3 h-3 mt-0.5 shrink-0 text-orange-400" />
                          <span>{String(m.metadata.notice)}</span>
                        </div>
                      )}
                    </div>
                  ) : (
                    <span>{m.content}</span>
                  )}
                </div>
              </div>
            ))}

            {streaming && (
              <div className="flex justify-start">
                <div className="max-w-[88%] sm:max-w-[80%]">
                  {liveTrace.length > 0 && <ToolTraceBlock trace={liveTrace} />}
                  <div className="bg-white border border-[#F1E6DA] rounded-2xl rounded-bl-md px-4 py-3.5 shadow-soft text-sm text-slate-700">
                    {liveText ? (
                      renderFormattedText(liveText)
                    ) : (
                      <div className="flex items-center gap-2 text-slate-500">
                        <Loader2 className="w-4 h-4 animate-spin text-orange-500" />
                        <span>Genie is thinking & checking MCP tools…</span>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {errorMsg && (
              <div className="p-3.5 rounded-2xl bg-red-50 border border-red-200 flex items-center justify-between gap-3">
                <p className="text-xs text-red-700 font-medium">{errorMsg}</p>
                {lastFailedPrompt && (
                  <button
                    onClick={() => sendMessage(lastFailedPrompt)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-100"
                  >
                    <RotateCcw className="w-3 h-3" />
                    Retry
                  </button>
                )}
              </div>
            )}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Composer */}
      <div className="px-4 sm:px-6 py-4 border-t border-[#F1E6DA] bg-white">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="max-w-3xl mx-auto flex items-center gap-2.5"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Genie: e.g. Spicy veg under ₹300 in 30 min, or reply YES to confirm…"
            disabled={streaming}
            className="flex-1 px-4 py-3 rounded-2xl bg-[#FFFBF7] border border-[#E7D8C9] focus:border-orange-500 focus:ring-2 focus:ring-orange-100 outline-none text-sm disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={streaming || !input.trim()}
            className="w-11 h-11 rounded-2xl bg-gradient-to-r from-orange-500 to-orange-600 hover:from-orange-600 hover:to-orange-700 text-white flex items-center justify-center shadow-md shadow-orange-500/20 disabled:opacity-50 transition shrink-0"
          >
            {streaming ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          </button>
        </form>
      </div>
    </div>
  );
}

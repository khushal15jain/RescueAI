import React, { useState } from "react";
import {
  Bot,
  Send,
  Languages,
  ShieldAlert,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useRouter } from "@/lib/router";

interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  method?: string;
  modelLabel?: string;
  urgentOfficialHelpRecommended?: boolean;
  suggestedSos?: {
    category: string;
    description: string;
    affectedPeople: number;
    priority: string;
  };
}

export function AssistantPage() {
  const { navigate } = useRouter();
  const [language, setLanguage] = useState<"en" | "te">("en");
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: "welcome",
      sender: "assistant",
      text: "Hello! I am the RescueGrid AI Emergency Assistant (English & తెలుగు). Describe your emergency to prepare an SOS draft, ask for disaster safety steps, or request English ↔ Telugu emergency phrase translation.",
    },
  ]);

  const sendMessage = async (textOverride?: string) => {
    const content = (textOverride ?? input).trim();
    if (!content || sending) return;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: content,
    };
    setMessages((prev) => [...prev, userMsg]);
    if (!textOverride) setInput("");
    setSending(true);

    try {
      const res = await apiFetch<{
        reply: string;
        language: "en" | "te";
        method: string;
        modelLabel: string;
        urgentOfficialHelpRecommended: boolean;
        suggestedSos?: ChatMessage["suggestedSos"];
      }>("/api/ai/chat", {
        method: "POST",
        body: JSON.stringify({ message: content, language }),
      });

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          sender: "assistant",
          text: res.reply,
          method: res.method,
          modelLabel: res.modelLabel,
          urgentOfficialHelpRecommended: res.urgentOfficialHelpRecommended,
          suggestedSos: res.suggestedSos,
        },
      ]);
    } catch (err: any) {
      setMessages((prev) => [
        ...prev,
        {
          id: `e-${Date.now()}`,
          sender: "assistant",
          text: `Error: ${err.message || "Could not reach assistant."}`,
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const quickPrompts =
    language === "te"
      ? [
          "మా ఇంట్లోకి వరద నీరు వస్తోంది, నలుగురు చిక్కుకున్నారు",
          "వరద భద్రతా సూచనలు చెప్పండి",
          "అత్యవసర వాక్యాలను English ↔ తెలుగు అనువాదం చేయండి",
        ]
      : [
          "My street is flooded and 4 family members need boat evacuation",
          "Give me flood safety instructions",
          "Translate emergency rescue phrases to Telugu",
          "Earthquake safety steps",
        ];

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <Bot className="w-6 h-6 text-cyan-600" />
            Multilingual AI Emergency Assistant
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Supports English & Telugu (తెలుగు) — SOS drafting, safety guidance,
            and emergency translation.
          </p>
        </div>

        {/* Language Switcher */}
        <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-200 self-start">
          <button
            onClick={() => setLanguage("en")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              language === "en"
                ? "bg-[#0B192C] text-white"
                : "text-slate-700 hover:bg-slate-300/60"
            }`}
          >
            <span className="inline-flex items-center gap-1">
              <Languages className="w-3.5 h-3.5" /> English
            </span>
          </button>
          <button
            onClick={() => setLanguage("te")}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
              language === "te"
                ? "bg-[#0B192C] text-white"
                : "text-slate-700 hover:bg-slate-300/60"
            }`}
          >
            తెలుగు (Telugu)
          </button>
        </div>
      </div>

      {/* Quick Prompts */}
      <div className="flex flex-wrap gap-2">
        {quickPrompts.map((p) => (
          <button
            key={p}
            onClick={() => sendMessage(p)}
            className="text-xs px-3 py-1.5 rounded-full bg-white border border-slate-200 hover:border-cyan-500 text-slate-700 font-medium shadow-2xs cursor-pointer"
          >
            {p}
          </button>
        ))}
      </div>

      {/* Chat Window */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm flex flex-col h-[500px] overflow-hidden">
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4 bg-slate-50">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.sender === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[85%] rounded-2xl p-4 text-sm whitespace-pre-line ${
                  m.sender === "user"
                    ? "bg-[#0B192C] text-white rounded-br-none"
                    : "bg-white border border-slate-200 text-slate-800 rounded-bl-none shadow-2xs"
                }`}
              >
                {m.text}

                {m.urgentOfficialHelpRecommended && (
                  <div className="mt-3 p-2.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-800 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                    <span>
                      This looks urgent. Please seek immediate official local
                      emergency assistance in addition to logging an SOS here.
                    </span>
                  </div>
                )}

                {m.suggestedSos && (
                  <div className="mt-3 p-3 rounded-xl bg-cyan-50 border border-cyan-200 text-xs space-y-2">
                    <p className="font-bold text-cyan-950">
                      Prepared SOS Draft: {m.suggestedSos.category} (
                      {m.suggestedSos.priority} • {m.suggestedSos.affectedPeople}{" "}
                      affected)
                    </p>
                    <button
                      onClick={() => {
                        const q = new URLSearchParams({
                          cat: m.suggestedSos!.category,
                          desc: m.suggestedSos!.description,
                          people: String(m.suggestedSos!.affectedPeople),
                        });
                        navigate(`/sos?${q.toString()}`);
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white font-bold cursor-pointer"
                    >
                      <ShieldAlert className="w-3.5 h-3.5" />
                      Pre-fill SOS Form
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                {m.modelLabel && (
                  <p className="text-[10px] text-slate-400 mt-2">
                    Source: {m.modelLabel}
                  </p>
                )}
              </div>
            </div>
          ))}
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage();
          }}
          className="p-3 bg-white border-t border-slate-200 flex items-center gap-2"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              language === "te"
                ? "మీ అత్యవసర పరిస్థితి లేదా ప్రశ్నను తెలుగులో లేదా ఇంగ్లీష్‌లో టైప్ చేయండి..."
                : "Describe an emergency, ask for safety tips, or ask to translate..."
            }
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-cyan-500"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-50 text-[#0B192C] font-bold text-sm inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
}

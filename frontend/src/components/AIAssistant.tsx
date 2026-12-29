import React, { useEffect, useRef, useState } from "react";
import {
  Send,
  X,
  Loader2,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  RotateCcw,
  Maximize2,
  Minimize2,
  SlidersHorizontal,
  Square,
} from "lucide-react";
import api from "../api";
import { useNavigate } from "react-router-dom";
import LinhoMascot, { type LinhoState } from "./LinhoMascot";
import "./AIAssistant.css";

type QuickAction = {
  label: string;
  type: "route" | "hint";
  value: string;
};

type LinhoMessage = {
  role: "user" | "bot";
  text: string;
  actions?: QuickAction[];
};

const INITIAL_GREETING =
  "Bonjour ! Je suis Linho, ton assistant intelligent. Je suis là pour t'accompagner dans l'utilisation de cette application. Tu peux me poser tes questions, me demander de t'expliquer une fonctionnalité ou simplement me dire ce que tu souhaites faire. Je peux te guider, rechercher des informations et t'aider à réaliser tes opérations. Alors, que pouvons-nous faire ensemble ?";

export default function AIAssistant() {
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [showVoiceSettings, setShowVoiceSettings] = useState(false);

  const [messages, setMessages] = useState<LinhoMessage[]>([
    { role: "bot", text: INITIAL_GREETING },
  ]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [mascotState, setMascotState] = useState<LinhoState>("idle");
  const [suggestions, setSuggestions] = useState<string[]>([]);
  const [dynamicSuggestions, setDynamicSuggestions] = useState<string[]>([]);

  // Voix (STT + TTS gratuits natifs du navigateur)
  const [voiceEnabled, setVoiceEnabled] = useState(true);
  const [isListening, setIsListening] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceRate, setVoiceRate] = useState(1);
  const [voiceVolume, setVoiceVolume] = useState(1);

  const recognitionRef = useRef<any>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const loadSuggestions = async () => {
      try {
        const res = await api.get("/ai/suggestions");
        setSuggestions(Array.isArray(res.data?.suggestions) ? res.data.suggestions : []);
      } catch {
        setSuggestions([]);
      }
    };
    loadSuggestions();
  }, []);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const stopSpeaking = () => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
    setMascotState((prev) => (prev === "speaking" ? "idle" : prev));
  };

  const cleanTextForSpeech = (raw: string): string => {
    return raw
      .replace(/https?:\/\/\S+/g, "")
      .replace(/\*\*(.*?)\*\*/g, "$1")
      .replace(/\*(.*?)\*/g, "$1")
      .replace(/`([^`]*)`/g, "$1")
      .replace(/[→•#*_~]/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  };

  const pickMaleFrenchVoice = (): SpeechSynthesisVoice | null => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
    const voices = window.speechSynthesis.getVoices() || [];
    const frVoices = voices.filter((v) => v.lang.toLowerCase().startsWith("fr"));
    if (frVoices.length === 0) return null;
    const maleHints = [
      "thomas",
      "paul",
      "henri",
      "daniel",
      "antoine",
      "nicolas",
      "pierre",
      "frédéric",
      "frederic",
      "bernard",
      "remy",
      "rémy",
      "mathieu",
      "claude",
      "male",
      "homme",
    ];
    const preferred = frVoices.find((v) =>
      maleHints.some((hint) => v.name.toLowerCase().includes(hint))
    );
    return preferred || frVoices[0];
  };

  const speakText = (text: string) => {
    if (!voiceEnabled) return;
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    const spoken = cleanTextForSpeech(text);
    if (!spoken) return;
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(spoken);
      utterance.lang = "fr-FR";
      const maleVoice = pickMaleFrenchVoice();
      if (maleVoice) utterance.voice = maleVoice;
      utterance.pitch = 0.88;
      utterance.rate = voiceRate;
      utterance.volume = voiceVolume;
      utterance.onstart = () => {
        setIsSpeaking(true);
        setMascotState("speaking");
      };
      utterance.onend = () => {
        setIsSpeaking(false);
        setMascotState("idle");
      };
      utterance.onerror = () => {
        setIsSpeaking(false);
        setMascotState("idle");
      };
      window.speechSynthesis.speak(utterance);
    } catch {
      setIsSpeaking(false);
    }
  };

  const sendMessage = async (rawText: string) => {
    const userMsg = rawText.trim();
    if (!userMsg || loading) return;
    stopSpeaking();
    setInput("");
    setMessages((prev) => [...prev, { role: "user", text: userMsg }]);
    setLoading(true);
    setMascotState("thinking");

    try {
      const history = messages
        .filter((m) => m.text?.trim())
        .slice(-8)
        .map((m) => ({
          role: m.role === "bot" ? "assistant" : "user",
          content: m.text,
        }));
      const res = await api.post("/ai/chat", {
        message: userMsg,
        history,
        conversation_id: conversationId || undefined,
      });
      if (res.data?.conversation_id) {
        setConversationId(String(res.data.conversation_id));
      }
      const actions = Array.isArray(res.data?.quick_actions) ? res.data.quick_actions : [];
      const nextSuggestions = Array.isArray(res.data?.suggestions) ? res.data.suggestions : [];
      if (nextSuggestions.length > 0) setDynamicSuggestions(nextSuggestions);

      const botText =
        res.data?.response ||
        res.data?.reply ||
        "Je n'ai pas compris, peux-tu reformuler ?";

      setMessages((prev) => [
        ...prev,
        { role: "bot", text: botText, actions },
      ]);
      setMascotState("success");
      if (res.data?.auto_navigate) {
        setTimeout(() => navigate(res.data.auto_navigate), 350);
      }
      setTimeout(() => {
        if (voiceEnabled) speakText(botText);
        else setMascotState("idle");
      }, 150);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "bot",
          text: "Je rencontre un souci de connexion pour le moment. Réessaie dans un instant.",
        },
      ]);
      setMascotState("error");
      setTimeout(() => setMascotState("idle"), 2000);
    } finally {
      setLoading(false);
    }
  };

  const toggleListening = () => {
    if (typeof window === "undefined") return;
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setMessages((prev) => [
        ...prev,
        {
          role: "bot",
          text: "La reconnaissance vocale n'est pas prise en charge par ce navigateur. Utilise Chrome ou Edge, ou écris ton message.",
        },
      ]);
      return;
    }

    if (isListening && recognitionRef.current) {
      recognitionRef.current.stop();
      setIsListening(false);
      setMascotState("idle");
      return;
    }

    stopSpeaking();
    const recognition = new SpeechRecognition();
    recognition.lang = "fr-FR";
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;

    recognition.onstart = () => {
      setIsListening(true);
      setMascotState("listening");
    };
    recognition.onresult = (event: any) => {
      const transcript = event?.results?.[0]?.[0]?.transcript || "";
      setIsListening(false);
      if (transcript.trim()) {
        sendMessage(transcript);
      } else {
        setMascotState("idle");
      }
    };
    recognition.onerror = () => {
      setIsListening(false);
      setMascotState("error");
      setTimeout(() => setMascotState("idle"), 1500);
    };
    recognition.onend = () => {
      setIsListening(false);
      setMascotState((prev) => (prev === "listening" ? "idle" : prev));
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const startNewConversation = () => {
    stopSpeaking();
    setConversationId(null);
    setDynamicSuggestions([]);
    setMessages([{ role: "bot", text: INITIAL_GREETING }]);
    setMascotState("idle");
  };

  const activeSuggestions =
    dynamicSuggestions.length > 0 ? dynamicSuggestions : suggestions;

  return (
    <>
      <button
        type="button"
        className={`linho-fab state-${mascotState}`}
        onClick={() => setIsOpen((o) => !o)}
        aria-label="Ouvrir Linho"
        title="Parler avec Linho"
      >
        <LinhoMascot state={mascotState} size={46} />
      </button>

      {isOpen && (
        <div className={`linho-window ${isExpanded ? "expanded" : ""}`}>
          <header className="linho-header">
            <div className="linho-header-id">
              <LinhoMascot state={mascotState} size={36} />
              <div>
                <h4>Linho</h4>
                <span>
                  {mascotState === "listening"
                    ? "À l'écoute..."
                    : mascotState === "thinking"
                    ? "Réfléchit..."
                    : mascotState === "speaking"
                    ? "Parle..."
                    : mascotState === "error"
                    ? "Problème détecté"
                    : "Assistant intelligent"}
                </span>
              </div>
            </div>
            <div className="linho-header-tools">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceEnabled;
                  setVoiceEnabled(next);
                  if (!next) stopSpeaking();
                }}
                title={voiceEnabled ? "Désactiver la voix" : "Activer la voix"}
              >
                {voiceEnabled ? <Volume2 size={17} /> : <VolumeX size={17} />}
              </button>
              <button
                type="button"
                onClick={() => setShowVoiceSettings((s) => !s)}
                title="Réglages vocaux"
              >
                <SlidersHorizontal size={16} />
              </button>
              <button
                type="button"
                onClick={startNewConversation}
                title="Nouvelle conversation"
              >
                <RotateCcw size={16} />
              </button>
              <button
                type="button"
                onClick={() => setIsExpanded((e) => !e)}
                title={isExpanded ? "Réduire" : "Agrandir"}
              >
                {isExpanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              </button>
              <button type="button" onClick={() => setIsOpen(false)} title="Fermer">
                <X size={18} />
              </button>
            </div>
          </header>

          {showVoiceSettings && (
            <div className="linho-voice-panel">
              <label>
                <span>Vitesse ({voiceRate.toFixed(1)}x)</span>
                <input
                  type="range"
                  min={0.7}
                  max={1.5}
                  step={0.1}
                  value={voiceRate}
                  onChange={(e) => setVoiceRate(parseFloat(e.target.value))}
                />
              </label>
              <label>
                <span>Volume ({Math.round(voiceVolume * 100)}%)</span>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.1}
                  value={voiceVolume}
                  onChange={(e) => setVoiceVolume(parseFloat(e.target.value))}
                />
              </label>
            </div>
          )}

          <main className="linho-messages">
            {messages.length <= 1 && activeSuggestions.length > 0 && (
              <div className="linho-suggestions">
                {activeSuggestions.map((s) => (
                  <button
                    key={s}
                    type="button"
                    className="linho-suggestion"
                    onClick={() => sendMessage(s)}
                  >
                    {s}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m, i) => (
              <React.Fragment key={i}>
                <div className={`linho-bubble ${m.role}`}>{m.text}</div>
                {m.role === "bot" && m.actions && m.actions.length > 0 && (
                  <div className="linho-actions">
                    {m.actions.map((a, idx) => (
                      <button
                        key={`${a.label}-${idx}`}
                        type="button"
                        className="linho-action-btn"
                        onClick={() => {
                          if (a.type === "route") navigate(a.value);
                        }}
                      >
                        {a.label}
                      </button>
                    ))}
                  </div>
                )}
              </React.Fragment>
            ))}

            {loading && (
              <div className="linho-bubble bot linho-typing">
                <Loader2 size={15} className="linho-spin" /> Je réfléchis...
              </div>
            )}
            <div ref={messagesEndRef} />
          </main>

          <footer className="linho-input-bar">
            {isSpeaking && (
              <button
                type="button"
                className="linho-tool-btn stop"
                onClick={stopSpeaking}
                title="Arrêter la lecture"
              >
                <Square size={14} fill="currentColor" />
              </button>
            )}
            <button
              type="button"
              className={`linho-tool-btn mic ${isListening ? "active" : ""}`}
              onClick={toggleListening}
              title={isListening ? "Arrêter l'écoute" : "Parler à Linho"}
            >
              {isListening ? <MicOff size={17} /> : <Mic size={17} />}
            </button>
            <input
              id="linho-chat-input"
              name="linho_message"
              type="text"
              placeholder={isListening ? "Je t'écoute..." : "Écris ou parle à Linho..."}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") sendMessage(input);
              }}
            />
            <button
              type="button"
              className="linho-send-btn"
              onClick={() => sendMessage(input)}
              disabled={loading || !input.trim()}
              title="Envoyer"
            >
              <Send size={16} />
            </button>
          </footer>
        </div>
      )}
    </>
  );
}

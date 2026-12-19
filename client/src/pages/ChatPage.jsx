import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, ChevronDown, Feather, Phone, PenSquare, RotateCcw, Sparkles, SlidersHorizontal, Sprout, X } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { apiFetch, describeError } from "../api";
import { useAuth } from "../context/AuthContext";
import ConfirmDialog from "../components/ConfirmDialog";
import { EntryModalById } from "../components/EntryModal";
import FirstTimeTip from "../components/FirstTimeTip";
import MicButton from "../components/MicButton";
import VoiceChatOverlay from "../components/VoiceChatOverlay";
import VoiceNotePlayer from "../components/VoiceNotePlayer";
import VoiceRecorder from "../components/VoiceRecorder";
import useDialogA11y from "../hooks/useDialogA11y";
import usePrefersReducedMotion from "../hooks/usePrefersReducedMotion";
import useSpeechToText from "../hooks/useSpeechToText";
import { suggestMoodFromText } from "../utils/moodSuggestion";
import { MOODS as moodOptions, moodDotStyle } from "../utils/moodColors";

// Quick-journal draft autosave -- same pattern JournalPage's composer uses
// (see DRAFT_KEY there), so switching away from Chat mid-thought doesn't
// silently lose whatever was typed in the sidebar composer. Separate key
// from Write's own draft since these are two independent composers.
const CHAT_DRAFT_KEY = "equoria-chat-quickjournal-draft";

// Plain-language read on what a conversation has touched on so far, built
// from the same `focus` category each turn already returns (previously only
// used to tint the message pane's background, never surfaced as text) --
// the "what happened after the conversation" summary AI journaling apps like
// Rosebud/Mindsera show, instead of leaving the transcript as the only
// artifact of a session.
const FOCUS_LABEL = {
  emotional_safety: "some heavier feelings",
  positive_state: "what's been going well",
  relationships: "a relationship",
  general_reflection: "general reflection",
};

// Same stagger/entrance pattern the rest of the redesigned pages use --
// previously Chat rendered with a hard instant cut, the one page in regular
// daily use (alongside Settings) that never picked this up.
const pageVariants = { hidden: { opacity: 0, y: 10 }, visible: { opacity: 1, y: 0, transition: { duration: 0.4, ease: [0.16, 1, 0.3, 1] } } };
const staticPageVariants = { hidden: { opacity: 1, y: 0 }, visible: { opacity: 1, y: 0 } };

// Previously used emoji (☀️🍃🌿) here while Dashboard and Journal used
// colored dots for the exact same six moods -- two different visual
// languages for the same concept. Unified to the colored-dot style below.
const moodMeta = {
  happy: { label: "Happy" },
  calm: { label: "Calm" },
  reflective: { label: "Reflective" },
  sad: { label: "Sad" },
  stressed: { label: "Stressed" },
  angry: { label: "Angry" },
};
const personas = [
  { id: "gentle", label: "Gentle listener", detail: "Warm, soft, validating -- emotion first." },
  { id: "stoic", label: "Stoic challenger", detail: "Calmer and more direct -- what's in your control vs. not." },
  { id: "cbt", label: "CBT reframer", detail: "Gently reframes all-or-nothing thinking before the question." },
];
const quickPrompts = [
  "Quick emotional check-in",
  "I feel stuck today",
  "Help me reflect on relationships",
  "I am feeling grateful",
];
// Previously reflective/sad used different, muted olive-green hexes here
// (#a7b899 / #7f8b74) that don't exist anywhere else in the app's mood
// palette -- they rendered as grey-green dots instead of the purple tones
// (#a989b2 / #84689d) used on Dashboard, the mood calendar, and the memory
// globe for those exact two moods. Now pulled from the same shared
// utils/moodColors.js every other page uses, one source of truth.
// (moodDotStyle imported above -- inline style, not a runtime-built Tailwind
// class string, since Tailwind can't generate CSS for classes assembled at
// runtime.)
export default function ChatPage() {
  const { user } = useAuth();
  const location = useLocation();
  const [message, setMessage] = useState(location.state?.prefill || "");
  // Same voice-input hook as JournalPage's composer -- see
  // hooks/useSpeechToText.js. Appends onto whatever's already typed rather
  // than replacing it.
  const speech = useSpeechToText({
    onResult: (text) =>
      setMessage((m) => (m && !/\s$/.test(m) ? `${m} ${text}` : `${m}${text}`)),
  });
  const [turns, setTurns] = useState([]);
  const [sessionLoadError, setSessionLoadError] = useState(false);
  // True only until the initial /api/chat/session fetch settles. Without
  // this, a returning user with real history saw the "Start with anything"
  // empty-chat placeholder for a beat (turns.length === 0 while the fetch
  // was in flight) before their actual thread popped in -- same
  // flash-of-wrong-content bug as Dashboard/Retrospect/Health had.
  const [sessionLoading, setSessionLoading] = useState(true);
  const [loading, setLoading] = useState(false);
  const [quickEntry, setQuickEntry] = useState("");
  const [quickEntryStatus, setQuickEntryStatus] = useState("");
  const [savingQuickEntry, setSavingQuickEntry] = useState(false);
  const [mood, setMood] = useState("calm");
  const [isKeepsake, setIsKeepsake] = useState(false);
  const [writingMode] = useState("focus");
  const [ambientOn] = useState(true);
  const [recentEntries, setRecentEntries] = useState([]);
  const [selectedEntryId, setSelectedEntryId] = useState(null);
  const [activeEvidenceEntryId, setActiveEvidenceEntryId] = useState(null);
  const [confirmNewChatOpen, setConfirmNewChatOpen] = useState(false);
  const [smartPrompt, setSmartPrompt] = useState("");
  const [meta, setMeta] = useState({ readiness: { score: 0, label: "Low" }, confidence: 0 });
  const [chatMode, setChatMode] = useState("conversational");
  const [learnedContext, setLearnedContext] = useState({
    activeTopics: [],
    topics: [],
    keyObservations: [],
    lastActiveMood: null,
    topicsCount: 0,
    turnsCount: 0,
  });
  const [showLearnedModal, setShowLearnedModal] = useState(false);
  const [persona, setPersona] = useState("gentle");
  const [responseStyle, setResponseStyle] = useState(50);
  const [useMemory, setUseMemory] = useState(true);
  const [statusText, setStatusText] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [voiceRecordingPhase, setVoiceRecordingPhase] = useState("idle");
  // Full hands-free voice conversation mode (see VoiceChatOverlay.jsx) --
  // separate from the WhatsApp-style voice NOTE feature (VoiceRecorder):
  // that records and sends one message; this is a continuous spoken
  // back-and-forth that keeps listening/speaking turn after turn until
  // closed.
  const [voiceChatOpen, setVoiceChatOpen] = useState(false);
  const voiceChatSupported =
    typeof window !== "undefined" &&
    Boolean(window.SpeechRecognition || window.webkitSpeechRecognition) &&
    Boolean(window.speechSynthesis) &&
    Boolean(navigator.mediaDevices?.getUserMedia);
  const [resettingChat, setResettingChat] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const hydratedDraft = useRef(false);
  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  const listRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    if (location.state?.prefill) {
      setMessage(location.state.prefill);
    }
  }, [location.state?.prefill]);

  // Restore an unsaved quick-journal draft, same reasoning as JournalPage's
  // composer: a refresh or accidental navigation away from Chat previously
  // lost whatever was typed in the sidebar with zero warning.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(CHAT_DRAFT_KEY);
      if (raw) {
        const draft = JSON.parse(raw);
        if (draft?.content) {
          setQuickEntry(draft.content);
          setMood(draft.mood || "calm");
          // Same class of gap just fixed on JournalPage's draft (isCapsule
          // wasn't restored there either): the Keepsake toggle wasn't saved
          // to this draft at all, so a crashed/reloaded tab silently
          // dropped that flag even though the note content itself survived.
          setIsKeepsake(draft.isKeepsake === true);
        }
      }
    } catch {
      // ignore -- worst case the draft just doesn't restore
    }
    hydratedDraft.current = true;
  }, []);

  useEffect(() => {
    if (!hydratedDraft.current) return;
    try {
      if (quickEntry.trim()) {
        localStorage.setItem(CHAT_DRAFT_KEY, JSON.stringify({ content: quickEntry, mood, isKeepsake }));
      } else {
        localStorage.removeItem(CHAT_DRAFT_KEY);
      }
    } catch {
      // ignore
    }
  }, [quickEntry, mood, isKeepsake]);

  const suggestedQuickMood = useMemo(() => suggestMoodFromText(quickEntry), [quickEntry]);

  useEffect(() => {
    // Previously swallowed entirely -- a failed load here rendered the
    // exact same empty state as "no prior conversation yet," so a real
    // outage looked identical to a brand-new chat and someone's actual
    // history could appear to have silently vanished. Now distinguishable:
    // see the turns.length === 0 block below.
    apiFetch("/api/chat/session")
      .then((data) => {
        setTurns(data.turns || []);
        if (data.learnedContext) {
          setLearnedContext((prev) => ({ ...prev, ...data.learnedContext }));
        } else if (data.flags) {
          setLearnedContext((prev) => ({ ...prev, activeTopics: data.flags, topicsCount: data.flags.length }));
        }
      })
      .catch(() => setSessionLoadError(true))
      .finally(() => setSessionLoading(false));
    apiFetch("/api/journal/recent")
      .then((data) => {
        const entries = data.entries || [];
        setRecentEntries(entries);
        setSelectedEntryId(entries[0]?._id || null);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns, loading]);

  useEffect(() => {
    if (!recentEntries.length) {
      setSmartPrompt("Your story starts here. What is on your mind today?");
      return;
    }
    const counts = recentEntries.reduce((acc, entry) => {
      acc[entry.mood] = (acc[entry.mood] || 0) + 1;
      return acc;
    }, {});
    const topMood = Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0];
    const promptByMood = {
      happy: "You have sounded positive lately. Want to capture what is working well?",
      calm: "Your entries feel steady. Want to reflect on what is helping you stay grounded?",
      reflective: "You are in a reflective phase. Want a deeper prompt to explore it?",
      sad: "You have mentioned heavier emotions. Want to write gently about what feels hardest?",
      stressed: "Stress has appeared often this week. Want a quick unpack prompt?",
      angry: "I noticed stronger intensity lately. Want to map what triggers it most?",
    };
    setSmartPrompt(promptByMood[topMood] || "What feels most important to write about right now?");
  }, [recentEntries]);

  // Plain-language "what this touched on" summary built from each turn's
  // existing `focus` field -- previously that data only ever drove a
  // background tint, and the transcript itself was the only artifact of a
  // conversation. Only shown once there's enough of a conversation for a
  // summary to mean anything.
  const conversationTopics = useMemo(() => {
    if (turns.length < 2) return [];
    const seen = new Set();
    const ordered = [];
    for (const t of turns) {
      const label = FOCUS_LABEL[t.focus] || FOCUS_LABEL.general_reflection;
      if (!seen.has(label)) {
        seen.add(label);
        ordered.push(label);
      }
    }
    return ordered;
  }, [turns]);

  // Clears both the visible thread and the server-side memory context (see
  // DELETE /api/chat/session) -- previously there was no way to start over
  // without the old thread reappearing on next load.
  function newChat() {
    if (resettingChat) return;
    if (turns.length > 0) {
      setConfirmNewChatOpen(true);
      return;
    }
    executeNewChat();
  }

  async function executeNewChat() {
    setResettingChat(true);
    try {
      await apiFetch("/api/chat/session", { method: "DELETE" });
      setTurns([]);
      setMeta({ readiness: { score: 0, label: "Low" }, confidence: 0 });
      setConfirmNewChatOpen(false);
    } catch {
      // best-effort -- if the request fails the old thread just stays
    } finally {
      setResettingChat(false);
    }
  }

  // Shared by the normal text composer and the voice-note Send button --
  // both end up posting one turn to POST /api/chat/message, differing only
  // in whether `extra` carries a voiceNote reference. Pulled out of
  // sendMessage (which used to be the only caller) so the voice-note flow
  // doesn't duplicate the whole request/optimistic-turn/error-handling
  // block.
  async function postChatMessage(userMsg, extra = {}) {
    if (loading) return;
    setLoading(true);
    setStatusText(chatMode === "analysis" ? "Analyzing patterns..." : "Thinking...");
    const startedAt = Date.now();
    try {
      const data = await apiFetch("/api/chat/message", {
        method: "POST",
        body: JSON.stringify({
          message: userMsg,
          settings: {
            mode: chatMode,
            responseStyle,
            useMemory,
            persona,
          },
          ...(extra.voiceNote ? { voiceNote: extra.voiceNote } : {}),
        }),
      });
      const complexityBoost = Math.min(1000, Math.floor(userMsg.trim().length * 18));
      const minHumanDelay = 280 + complexityBoost;
      const elapsed = Date.now() - startedAt;
      if (elapsed < minHumanDelay) {
        await sleep(minHumanDelay - elapsed);
      }
      // Previously only `data.payload.question` was shown as the bot's
      // message -- `data.payload.insight` (the empathetic/validating line
      // the prompt explicitly asks the model to lead with, e.g. "That
      // sounds draining." or "I hear you.") was generated on every turn and
      // then silently discarded here, never rendered anywhere in the UI.
      // That's very likely the whole "sounds too stern and only
      // questioning" complaint: the warmth was always being produced, it
      // just never reached the screen -- every reply landed as a bare
      // question with nothing softening it first. The server now combines
      // and persists these as `payload.aiResponse` (see processChatTurn in
      // server/src/modules/chat/service.js) so a page reload shows the same
      // text a live reply did; the local join here is just a safety net in
      // case an older cached response shape shows up mid-rollout.
      const aiResponse =
        data.payload.aiResponse || [data.payload.insight, data.payload.question].filter(Boolean).join(" ").trim();
      const next = {
        userMessage: userMsg,
        aiResponse: aiResponse || data.payload.question,
        evidence: data.payload.evidence,
        confidence: data.payload.confidence,
        fallback: data.payload.fallback,
        reasoning: data.payload.reasoning,
        focus: data.payload.currentFocus || "general_reflection",
        // Client-only fields (never sent to/read from the server as such) --
        // voiceNote is the same { id, durationSec, mimeType } reference the
        // server stored; localUrl/localBars let this device's own bubble
        // play back instantly without re-fetching audio it just uploaded
        // (see VoiceNotePlayer.jsx).
        voiceNote: extra.voiceNote || null,
        localUrl: extra.localUrl || null,
        localBars: extra.localBars || null,
      };
      setTurns((prev) => [...prev, next]);
      setMeta({ readiness: data.readiness, confidence: data.payload.confidence });
      if (data.learnedContext) {
        setLearnedContext((prev) => ({ ...prev, ...data.learnedContext }));
      } else if (data.payload?.flags) {
        setLearnedContext((prev) => {
          const combined = Array.from(new Set([...(prev.activeTopics || []), ...(data.payload.flags || [])]));
          return { ...prev, activeTopics: combined, topicsCount: combined.length };
        });
      }
    } catch (error) {
      const friendlyError =
        error?.message?.includes("Connection issue")
          ? "I am having a brief connection issue. Please try sending that again in a moment."
          : "I missed that because of a temporary issue. Could you send it one more time?";
      setTurns((prev) => [
        ...prev,
        {
          userMessage: userMsg,
          aiResponse: friendlyError,
          evidence: [],
          confidence: 0,
          fallback: true,
          reasoning: `Request failed before the chatbot could respond safely: ${error?.message || "unknown_error"}.`,
          focus: "general_reflection",
          voiceNote: extra.voiceNote || null,
          localUrl: extra.localUrl || null,
          localBars: extra.localBars || null,
        },
      ]);
    } finally {
      setLoading(false);
      setStatusText("");
    }
  }

  async function sendMessage(e) {
    e.preventDefault();
    // `loading` guard here, not just the disabled Send button -- the same
    // double-submit class of bug already fixed for journal saves (see
    // JournalPage's save()). The button's disabled state is set from
    // `loading`, but that only takes effect after React commits the
    // re-render; a fast Enter-key repeat (or Enter immediately followed by
    // a Send click) can call sendMessage a second time before that commit
    // happens, firing two POST /api/chat/message for what was meant to be
    // one message and appending two turns to the transcript.
    if (loading || !message.trim()) return;
    const userMsg = message;
    setMessage("");
    await postChatMessage(userMsg);
  }

  // Called by VoiceRecorder once a note has finished uploading -- `transcript`
  // is whatever Web Speech API produced (editable by the user in the
  // recorder's preview step before sending), falling back to a plain label
  // so the AI backend (which only ever reads `message`) still has something
  // to respond to even in a browser with no speech recognition at all.
  async function sendVoiceNote({ voiceNote, transcript, localUrl, localBars }) {
    const userMsg = transcript?.trim() || "(voice note)";
    await postChatMessage(userMsg, { voiceNote, localUrl, localBars });
  }

  async function saveQuickEntry() {
    if (!quickEntry.trim() || savingQuickEntry) return;
    setSavingQuickEntry(true);
    setQuickEntryStatus("");
    try {
      const saved = await apiFetch("/api/journal/quick-entry", {
        method: "POST",
        body: JSON.stringify({ content: quickEntry, mood, isKeepsake }),
      });
      setRecentEntries((prev) => [saved, ...prev].slice(0, 30));
      setSelectedEntryId(saved._id);
      setQuickEntry("");
      setIsKeepsake(false);
      setQuickEntryStatus(isKeepsake ? "Saved as a Keepsake" : "Saved");
      try {
        localStorage.removeItem(CHAT_DRAFT_KEY);
      } catch {
        // ignore
      }
    } catch (err) {
      // Previously this had no try/catch at all: a failure here was a silent
      // unhandled promise rejection -- no status shown, nothing cleared, the
      // user could easily believe a note saved when it didn't.
      setQuickEntryStatus(describeError(err));
    } finally {
      setSavingQuickEntry(false);
    }
  }

  function useQuickPrompt(prompt) {
    setMessage(prompt);
  }

  function onComposerKeyDown(event) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      if (!loading && message.trim()) {
        sendMessage(event);
      }
    }
  }

  const selectedEntry = recentEntries.find((e) => e._id === selectedEntryId) || null;
  const heroGreeting = new Date().getHours() < 16 ? "Good day" : "Good evening";
  const latestFocus = turns[turns.length - 1]?.focus || "general_reflection";
  const lastUserThread = turns
    .slice()
    .reverse()
    .find((t) => String(t.userMessage || "").trim().length > 10)?.userMessage;
  const focusAccentClass =
    latestFocus === "emotional_safety"
      ? "border-t-2 border-t-ember/60"
      : latestFocus === "positive_state"
        ? "border-t-2 border-t-signal/60"
        : latestFocus === "relationships"
          ? "border-t-2 border-t-signal-soft/70"
          : "";

  const activeModeLabel = {
    conversational: "Normal Talking",
    reflection: "Socratic Reflection",
    quick: "Quick chat",
    deep: "Deep reflection",
    analysis: "Pattern analysis",
  }[chatMode] || "Normal Talking";
  const activePersonaLabel = personas.find((p) => p.id === persona)?.label || "Gentle listener";
  const learnedTopics = useMemo(
    () => Array.from(new Set([...(learnedContext.activeTopics || []), ...(learnedContext.topics || [])])),
    [learnedContext.activeTopics, learnedContext.topics],
  );
  const learnedObservations = learnedContext.keyObservations || [];
  const hasLearnedData = learnedTopics.length > 0 || learnedObservations.length > 0;

  return (
    <div className={`text-ink flex flex-col ${ambientOn ? "living-bg" : ""}`}>
      <main className="p-3 md:p-6">
        <motion.div
          // Was CSS Grid with an implicit auto row -- an item that asks to
          // fill its row via h-full (the chat section) still gets the ROW
          // sized to the tallest column's natural content height first
          // (the sidebar, easily 1000px+ with a full emotional-timeline
          // list), THEN stretches to match -- so the "fixed height" section
          // was actually inheriting the sidebar's full content height and
          // rendering ~1800px tall with the composer pushed off past the
          // bottom of the visible page, invisible and unreachable. Flexbox
          // doesn't have that content-driven row-sizing step: a flex
          // container with a definite height stretches its children to
          // exactly that height, full stop. Fixed height (and therefore
          // internal scrolling) is xl+ only -- below that the two columns
          // stack and behave like a normal page instead of fighting a
          // forced viewport height on a narrow screen.
          className="max-w-7xl mx-auto flex flex-col xl:flex-row gap-4 xl:h-[calc(100vh-3.5rem)]"
          variants={reducedMotion ? staticPageVariants : pageVariants}
          initial="hidden"
          animate="visible"
        >
          {/* Was min-h-[70vh] -- a FLOOR, not a ceiling, so the section just
              kept growing taller as the transcript grew instead of ever
              actually using its own scrollbar. A long-running conversation
              (the "I had like a hundred chats with the bot and then I
              could not scroll it" case) turned the whole page into one
              enormous column, with the composer drifting further and
              further down instead of staying put. Now a real chat-app
              layout: this pane is height-capped to the viewport and
              overflow-hidden, so only the transcript below scrolls --
              header and composer stay fixed in place no matter how long
              the conversation gets. */}
          <section className={`ui-card flex flex-col overflow-hidden xl:h-full xl:flex-1 xl:min-w-0 ${focusAccentClass}`}>
            <div className="p-4 md:p-5 border-b border-ink/10 flex items-center justify-between gap-3">
              <div>
                <p className="text-base text-ink/85">{heroGreeting}, {user?.name}</p>
                <p className="text-sm text-ink/60 mt-1">{smartPrompt}</p>
              </div>
              <div className="flex items-center gap-2 flex-wrap justify-end">
                {/* Direct mode switch: Normal Talking vs Socratic Reflection */}
                <div className="flex items-center gap-1 p-0.5 bg-ink/5 rounded-xl border border-ink/10">
                  <button
                    type="button"
                    onClick={() => setChatMode("conversational")}
                    className={`text-xs px-3 py-1.5 rounded-lg font-medium transition flex items-center gap-1.5 ${
                      chatMode === "conversational"
                        ? "bg-paper text-ink shadow-sm border border-ink/10 font-semibold"
                        : "text-ink/60 hover:text-ink"
                    }`}
                  >
                    💬 Normal Talking
                  </button>
                  <button
                    type="button"
                    onClick={() => setChatMode("reflection")}
                    className={`text-xs px-3 py-1.5 rounded-lg font-medium transition flex items-center gap-1.5 ${
                      chatMode === "reflection"
                        ? "bg-paper text-ink shadow-sm border border-ink/10 font-semibold"
                        : "text-ink/60 hover:text-ink"
                    }`}
                  >
                    🪞 Reflection
                  </button>
                </div>

                {/* Growing Companion Badge */}
                {hasLearnedData && (
                  <button
                    type="button"
                    onClick={() => setShowLearnedModal((v) => !v)}
                    aria-expanded={showLearnedModal}
                    aria-haspopup="dialog"
                    title="View topics and observations your companion has learned from you"
                    className="text-xs px-2.5 py-1.5 rounded-xl bg-signal/15 text-signal border border-signal/30 font-medium inline-flex items-center gap-1.5 hover:bg-signal/25 transition"
                  >
                    <Sprout size={13} />
                    <span>Growing Companion</span>
                    <span className="font-semibold">· {learnedTopics.length} learned</span>
                  </button>
                )}

                {turns.length > 0 && (
                  <button
                    type="button"
                    onClick={newChat}
                    disabled={resettingChat}
                    title="Clear this conversation and start fresh"
                    className="text-xs px-3 py-1.5 rounded-xl bg-ink/5 border border-ink/10 hover:bg-ink/10 inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <RotateCcw size={11} />
                    New chat
                  </button>
                )}
                {/* Only offered when this browser genuinely supports all
                    three pieces it needs (speech recognition, speech
                    synthesis, mic access) -- hidden rather than shown
                    disabled, same graceful-degradation pattern as the
                    dictation mic and voice-note recorder elsewhere in this
                    app. */}
                {voiceChatSupported && (
                  <button
                    type="button"
                    onClick={() => setVoiceChatOpen(true)}
                    title="Start a hands-free voice conversation"
                    className="text-xs px-3 py-1 rounded-full bg-ink/5 border border-ink/10 hover:bg-ink/10 inline-flex items-center gap-1.5"
                  >
                    <Phone size={11} />
                    Voice chat
                  </button>
                )}
                <Link to="/dashboard" className="text-xs px-3 py-1 rounded-full bg-ink/5 border border-ink/10 hover:bg-ink/10">
                  Home
                </Link>
              </div>
            </div>
            {/* Consolidated into one compact row (always-visible summary +
                a toggle) instead of three stacked rows of pills that used to
                sit above the composer before a single message was even
                sent. Expanding reveals the exact same controls this used to
                show unconditionally. */}
            <div className="px-4 md:px-5 py-2.5 border-b border-ink/10">
              <button
                type="button"
                onClick={() => setSettingsOpen((v) => !v)}
                aria-expanded={settingsOpen}
                className="w-full flex items-center justify-between gap-2 text-sm text-ink/75 hover:text-ink transition"
              >
                <span className="inline-flex items-center gap-2">
                  <SlidersHorizontal size={14} className="text-ink/55" />
                  {activeModeLabel} · {activePersonaLabel}
                </span>
                <ChevronDown size={14} className={`text-ink/55 transition-transform ${settingsOpen ? "rotate-180" : ""}`} />
              </button>

              <AnimatePresence initial={false}>
              {settingsOpen && (
                <motion.div
                  initial={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
                  className="overflow-hidden"
                >
                <div className="mt-3 space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {[
                      { id: "quick", label: "Quick chat" },
                      { id: "deep", label: "Deep reflection" },
                      { id: "analysis", label: "Pattern analysis" },
                    ].map((item) => (
                      <motion.button
                        key={item.id}
                        type="button"
                        onClick={() => setChatMode(item.id)}
                        aria-pressed={chatMode === item.id}
                        whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                        className={`text-sm px-3 py-2 rounded-full border ${
                          chatMode === item.id
                            ? "bg-signal/30 border-ember-soft"
                            : "bg-ink/5 border-ink/10 hover:bg-ink/10"
                        }`}
                      >
                        {item.label}
                      </motion.button>
                    ))}
                  </div>
                  {/* Distinct coaching voices (see the persona rules block in
                      chat/service.js's prompt) -- previously Chat only ever
                      spoke in one fixed voice regardless of what kind of
                      reflection someone actually wanted right now. */}
                  <div className="flex flex-wrap gap-2">
                    {personas.map((p) => (
                      <motion.button
                        key={p.id}
                        type="button"
                        onClick={() => setPersona(p.id)}
                        aria-pressed={persona === p.id}
                        title={p.detail}
                        whileTap={reducedMotion ? undefined : { scale: 0.94 }}
                        className={`text-sm px-3 py-2 rounded-full border ${
                          persona === p.id
                            ? "bg-[#a989b2]/25 border-[#a989b2]/60"
                            : "bg-ink/5 border-ink/10 hover:bg-ink/10"
                        }`}
                      >
                        {p.label}
                      </motion.button>
                    ))}
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-[auto_1fr] gap-3 items-center">
                    <label className="text-sm text-ink/70 flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={useMemory}
                        onChange={(e) => setUseMemory(e.target.checked)}
                        className="accent-signal"
                      />
                      Use journal memory
                    </label>
                    <label className="text-sm text-ink/70 flex items-center gap-2">
                      <span className="shrink-0">Response style</span>
                      <input
                        className="w-full"
                        type="range"
                        min={0}
                        max={100}
                        value={responseStyle}
                        onChange={(e) => setResponseStyle(Number(e.target.value))}
                      />
                      <span className="text-xs text-ink/55 shrink-0">
                        {responseStyle < 35 ? "Very gentle" : responseStyle < 70 ? "Balanced" : "Analytical"}
                      </span>
                    </label>
                  </div>
                </div>
                </motion.div>
              )}
              </AnimatePresence>
            </div>

            {/* "What this touched on" -- see FOCUS_LABEL/conversationTopics
                above. Sits right under the controls so it reads as a summary
                of the conversation so far rather than competing with any
                single message. */}
            {conversationTopics.length > 0 && (
              <div className="px-4 md:px-5 py-2 border-b border-ink/10">
                <p className="text-xs text-ink/60">
                  So far: <span className="text-ink/70">{conversationTopics.join(", ")}</span>
                </p>
              </div>
            )}

            {lastUserThread && (
              <div className="px-4 md:px-5 pt-3">
                <button
                  type="button"
                  onClick={() => setMessage(lastUserThread)}
                  className="w-full text-left text-sm rounded-xl px-3 py-2 bg-ink/5 border border-ink/10 hover:bg-ink/10"
                >
                  Continue thread: “{lastUserThread.slice(0, 90)}{lastUserThread.length > 90 ? "…" : ""}”
                </button>
              </div>
            )}

            <div ref={listRef} className="flex-1 overflow-y-auto scroll-area p-4 md:p-6 space-y-4">
              {sessionLoading && (
                <div className="space-y-4">
                  <div className="rounded-xl p-3 max-w-2xl ml-auto bg-signal/12 border border-signal/25 w-2/3 space-y-2">
                    <div className="skeleton h-2.5 w-10" />
                    <div className="skeleton h-3 w-full" />
                  </div>
                  <div className="rounded-xl bg-paper-sunken border border-ink/10 p-4 max-w-2xl space-y-2">
                    <div className="skeleton h-2.5 w-16" />
                    <div className="skeleton h-3 w-full" />
                    <div className="skeleton h-3 w-4/5" />
                  </div>
                </div>
              )}

              {!sessionLoading && turns.length === 0 && sessionLoadError && (
                <div className="text-[15px] leading-7 text-ink/80 bg-ember/10 rounded-xl p-4 max-w-2xl border border-ember/30">
                  <p>Couldn't load your previous conversation. This may just be empty, or the connection dropped.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSessionLoadError(false);
                      apiFetch("/api/chat/session")
                        .then((data) => setTurns(data.turns || []))
                        .catch(() => setSessionLoadError(true));
                    }}
                    className="mt-2 text-sm text-signal hover:text-signal-soft font-medium"
                  >
                    Try again
                  </button>
                </div>
              )}

              {!sessionLoading && turns.length === 0 && !sessionLoadError && (
                <div className="text-[15px] leading-7 text-ink/75 bg-paper-sunken border border-ink/10 rounded-xl p-4 max-w-2xl">
                  Start with anything. ReflectAI will respond like a normal chat and adapt as your topic changes.
                </div>
              )}

              {turns.map((turn, idx) => (
                <motion.div
                  key={idx}
                  initial={reducedMotion ? undefined : { opacity: 0, y: 14 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.35, ease: [0.16, 1, 0.3, 1] }}
                  className="space-y-2"
                >
                  <div className="rounded-xl p-3.5 max-w-2xl ml-auto bg-signal/12 border border-signal/25">
                    <p className="text-xs font-medium text-signal mb-1">You</p>
                    {turn.voiceNote ? (
                      <div className="space-y-1.5">
                        <VoiceNotePlayer voiceNote={turn.voiceNote} localUrl={turn.localUrl} localBars={turn.localBars} />
                        {/* Transcript caption underneath the player, same as
                            WhatsApp's own voice-message transcription
                            feature -- turn.userMessage IS the transcript
                            (that's what the AI actually read to respond),
                            just also shown here so a played-back voice note
                            reads the same way a typed one would. */}
                        {turn.userMessage && turn.userMessage !== "(voice note)" && (
                          <p className="text-[13px] leading-6 text-ink/60 italic">{turn.userMessage}</p>
                        )}
                      </div>
                    ) : (
                      <p className="text-[15px] leading-7">{turn.userMessage}</p>
                    )}
                  </div>
                  <div className="rounded-xl bg-paper-sunken border border-ink/10 p-4 max-w-2xl">
                    <p className="text-xs font-medium text-signal mb-1">ReflectAI</p>
                    <p className="text-[15px] leading-7">{turn.aiResponse}</p>
                    {turn.evidence?.length > 0 && (
                      <details className="mt-3 rounded-lg bg-paper-raised p-2.5 border border-ink/10 text-sm">
                        <summary className="cursor-pointer text-signal font-medium flex items-center justify-between gap-2">
                          <span>
                            Why this response ({turn.evidence.length})
                          </span>
                          {turn.confidence > 0 && (
                            <span className="text-[11px] font-normal text-ink/55">
                              {confidenceLabel(turn.confidence)}
                            </span>
                          )}
                        </summary>
                        <div className="mt-2 grid gap-2">
                          {turn.evidence.map((ev, i) => {
                            const entryId = ev.journalId ? String(ev.journalId) : null;
                            const dateLabel = ev.date ? new Date(ev.date).toDateString() : "Journal evidence";
                            if (entryId) {
                              return (
                                <button
                                  key={ev.journalId || i}
                                  type="button"
                                  onClick={() => setActiveEvidenceEntryId(entryId)}
                                  className="group w-full text-left rounded-lg bg-paper-sunken p-2.5 border border-ink/10 hover:border-signal/40 hover:bg-signal/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-signal/40 transition"
                                >
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-signal text-xs font-medium">{dateLabel}</span>
                                    <span className="inline-flex items-center gap-1 text-[11px] text-ink/50 group-hover:text-signal transition">
                                      Open entry
                                      <ArrowUpRight size={12} />
                                    </span>
                                  </div>
                                  <p className="text-ink/80 mt-1">{ev.quote || "Related journal reference."}</p>
                                </button>
                              );
                            }
                            return (
                              <div key={i} className="rounded-lg bg-paper-sunken p-2.5 border border-ink/10">
                                <p className="text-signal text-xs font-medium">{dateLabel}</p>
                                <p className="text-ink/80 mt-1">{ev.quote || "Related journal reference."}</p>
                              </div>
                            );
                          })}
                        </div>
                      </details>
                    )}
                  </div>
                </motion.div>
              ))}
              {loading && (
                <div className="rounded-xl bg-paper-sunken border border-ink/10 p-3.5 max-w-2xl">
                  <p className="text-xs font-medium text-signal mb-1">ReflectAI</p>
                  {/* Was a static "Thinking..." line -- an animated indicator
                      reads as more alive while an actual response is being
                      generated. */}
                  <div className="flex items-center gap-2">
                    <span className="text-sm text-ink/70">{statusText || "Thinking"}</span>
                    <span className="flex items-center gap-1">
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-signal" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-signal" />
                      <span className="typing-dot h-1.5 w-1.5 rounded-full bg-signal" />
                    </span>
                  </div>
                </div>
              )}
              <div ref={endRef} />
            </div>

            <div className="border-t border-ink/10 p-4 md:p-5 space-y-3">
              <div className="flex flex-wrap gap-2">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => useQuickPrompt(prompt)}
                    className="text-sm px-3 py-2 rounded-full bg-ink/5 border border-ink/10 hover:bg-signal/20"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              {/* Same swap WhatsApp itself does: an empty composer shows the
                  voice-note mic in the send button's slot; typing anything
                  swaps it back to the normal text form. Once a recording
                  starts, VoiceRecorder expands to fill this whole row on its
                  own (see its "recording"/"preview" phases) rather than
                  sitting next to a form someone could still type into --
                  matches WhatsApp's own behavior of the input being fully
                  replaced while recording. */}
              {voiceRecordingPhase !== "idle" ? (
                <div className="flex gap-2 items-end justify-end w-full">
                  <VoiceRecorder onSend={sendVoiceNote} onPhaseChange={setVoiceRecordingPhase} />
                </div>
              ) : (
                <form onSubmit={sendMessage} className="flex gap-2 items-end">
                  <div className="relative flex-1">
                    <textarea
                      rows={2}
                      className={`ui-input w-full resize-none min-h-11 ${
                        speech.supported ? "pr-11" : ""
                      } ${writingMode === "typewriter" ? "text-lg leading-8" : ""}`}
                      placeholder="Message ReflectAI... (Enter to send, Shift+Enter for new line)"
                      value={message}
                      onChange={(e) => setMessage(e.target.value)}
                      onKeyDown={onComposerKeyDown}
                    />
                    <MicButton speech={speech} className="absolute top-2 right-2" />
                  </div>
                  <VoiceRecorder onSend={sendVoiceNote} onPhaseChange={setVoiceRecordingPhase} />
                  {Boolean(message.trim() || loading) && (
                    <motion.button
                      type="submit"
                      whileTap={reducedMotion || loading || !message.trim() ? undefined : { scale: 0.94 }}
                      className="px-5 min-h-11 ui-button-primary shrink-0"
                      disabled={loading || !message.trim()}
                    >
                      Send
                    </motion.button>
                  )}
                </form>
              )}
              {/* Live "ghost" caption of what's currently being heard -- the
                  textarea here is only 2 rows, too short to overlay interim
                  text inside it the way JournalPage's much taller composer
                  does, so it renders as its own line instead. */}
              {speech.interimText && <p className="text-xs italic text-ink/50">"{speech.interimText}"</p>}
              {speech.error && <p className="text-xs text-ember">{speech.error}</p>}
              <p className="text-xs text-ink/60">
                ReflectAI supports self-reflection and is not a medical service.
              </p>
            </div>
          </section>

          {/* Own independent scroll, same as the section -- previously
              sticky/h-fit (fine when the page scrolled normally, but that
              was the whole problem). At xl this is a fixed-width column
              that scrolls internally rather than pushing the section's
              height around. */}
          <aside className="ui-card p-4 md:p-5 space-y-4 xl:w-80 xl:shrink-0 xl:h-full xl:overflow-y-auto scroll-area">
            <div className="flex items-center gap-2">
              <PenSquare size={16} className="text-ink/50" />
              <h3 className="font-medium">Quick journal</h3>
            </div>
            <FirstTimeTip id="chat-quickjournal-keepsake">
              This composer now supports Keepsakes too -- flag an entry here the same way you can from Write.
            </FirstTimeTip>
            <textarea
              className="ui-input min-h-24"
              value={quickEntry}
              onChange={(e) => setQuickEntry(e.target.value)}
              placeholder="How are you feeling today?"
            />
            {/* Same local, keyword-based suggestion Write's composer uses
                (see ../utils/moodSuggestion) -- a dismissible suggestion
                someone can accept, never an auto-applied mood. */}
            {suggestedQuickMood && suggestedQuickMood !== mood && (
              <button
                type="button"
                onClick={() => setMood(suggestedQuickMood)}
                className="w-full text-left text-sm rounded-lg px-3 py-2 bg-ink/5 border border-ink/10 hover:bg-ink/10 text-ink/70"
              >
                This reads as <span className="capitalize text-ink">{suggestedQuickMood}</span> to me. Use it?
              </button>
            )}
            {/* Compact circle row instead of a 2-col grid of full-width
                labeled buttons -- same "row of circles" language as
                Dashboard's weekly streak row, and takes a third of the
                vertical space so the composer above doesn't get pushed down
                by six stacked buttons. Label only shows for the selected
                mood, right below the row, instead of on every button. */}
            <div>
              <div className="flex justify-between">
                {moodOptions.map((m) => (
                  <button
                    type="button"
                    key={m}
                    onClick={() => setMood(m)}
                    aria-pressed={mood === m}
                    title={moodMeta[m]?.label || m}
                    style={moodDotStyle(m, 0.8)}
                    className={`h-9 w-9 rounded-full flex items-center justify-center border-2 transition ${
                      mood === m ? "border-ink/70 scale-110" : "border-transparent opacity-70 hover:opacity-100"
                    }`}
                  />
                ))}
              </div>
              <p className="text-sm text-ink/65 text-center mt-2 capitalize">{moodMeta[mood]?.label || mood}</p>
            </div>
            {/* Same opt-in Keepsake flag Write's composer has -- previously
                saving from here always produced a plain entry with no way
                to flag it, a real capability gap versus the Write page. */}
            <button
              type="button"
              onClick={() => setIsKeepsake((v) => !v)}
              aria-pressed={isKeepsake}
              className={`w-full inline-flex items-center justify-center gap-2 px-3 py-2 rounded-xl border text-sm transition ${
                isKeepsake
                  ? "border-[#e8ab5f]/60 bg-[#e8ab5f]/15 text-ink"
                  : "border-ink/15 bg-ink/5 text-ink/60 hover:border-ink/25 hover:text-ink/85"
              }`}
            >
              <Sparkles size={12} className={isKeepsake ? "text-[#e8ab5f]" : "text-ink/55"} />
              {isKeepsake ? "Saving as a Keepsake" : "Save as a Keepsake"}
            </button>
            <button
              type="button"
              className="w-full px-4 py-3 min-h-11 ui-button-primary"
              onClick={saveQuickEntry}
              disabled={savingQuickEntry || !quickEntry.trim()}
            >
              {savingQuickEntry ? "Saving..." : "Save journal entry"}
            </button>
            {quickEntryStatus && (
              <p
                role={quickEntryStatus.startsWith("Saved") ? "status" : "alert"}
                className={`text-sm font-medium ${quickEntryStatus.startsWith("Saved") ? "text-signal" : "text-ember"}`}
              >
                {quickEntryStatus}
              </p>
            )}

            <div className="border-t border-ink/10 pt-4 space-y-3">
              <div className="flex items-center gap-2">
                <Feather size={16} className="text-ink/50" />
                <h3 className="font-medium">Emotional timeline</h3>
              </div>
              {/* One horizontal scrollable strip instead of two separate
                  elements (a bar-chart sparkline, then a whole separate
                  scrolling list below it) showing the same entries twice.
                  Each chip is just a date with a small mood-color dot --
                  color used as a functional indicator (like a status dot),
                  not a full tinted icon badge. */}
              <div className="flex gap-1 overflow-x-auto scroll-area pb-1 -mx-1 px-1">
                {recentEntries.map((entry) => {
                  const active = selectedEntryId === entry._id;
                  return (
                    <button
                      key={entry._id}
                      type="button"
                      title={`${new Date(entry.createdAt).toDateString()} • ${entry.mood}`}
                      onClick={() => setSelectedEntryId(entry._id)}
                      className={`shrink-0 flex flex-col items-center gap-1.5 rounded-lg px-2.5 py-2 transition ${
                        active ? "bg-ink/10" : "hover:bg-ink/5"
                      }`}
                    >
                      <span className="h-1.5 w-1.5 rounded-full" style={moodDotStyle(entry.mood, 0.8)} />
                      <span className="text-xs text-ink/55 whitespace-nowrap">
                        {new Date(entry.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}
                      </span>
                    </button>
                  );
                })}
                {recentEntries.length === 0 && (
                  <p className="text-sm text-ink/55 py-2 italic">Nothing here yet -- your first entry will show up as a chip.</p>
                )}
              </div>
              {selectedEntry && (
                <div className="rounded-xl p-3 bg-paper-sunken border border-ink/10">
                  <p className="text-xs text-signal">
                    {new Date(selectedEntry.createdAt).toDateString()} • {selectedEntry.mood}
                  </p>
                  <p className="text-sm text-ink/85 mt-1">{selectedEntry.content}</p>
                </div>
              )}
            </div>
          </aside>
        </motion.div>
      </main>
      <AnimatePresence>
        {voiceChatOpen && (
          <VoiceChatOverlay turns={turns} onSubmit={postChatMessage} onClose={() => setVoiceChatOpen(false)} />
        )}
      </AnimatePresence>
      <AnimatePresence>
        {showLearnedModal && (
          <GrowingCompanionModal
            topics={learnedTopics}
            observations={learnedObservations}
            turnsCount={learnedContext.turnsCount || turns.length}
            lastActiveMood={learnedContext.lastActiveMood}
            reducedMotion={reducedMotion}
            onSelectTopic={(topicLabel) => {
              setMessage(`Let's reflect on ${topicLabel}`);
              setShowLearnedModal(false);
            }}
            onClose={() => setShowLearnedModal(false)}
          />
        )}
      </AnimatePresence>
      {activeEvidenceEntryId && (
        <EntryModalById
          entryId={activeEvidenceEntryId}
          onClose={() => setActiveEvidenceEntryId(null)}
          onUpdated={(updated) =>
            setRecentEntries((prev) => prev.map((e) => (e._id === updated._id ? updated : e)))
          }
          onDeleted={(deletedId) => {
            setRecentEntries((prev) => prev.filter((e) => e._id !== deletedId));
            setSelectedEntryId((curr) => (curr === deletedId ? null : curr));
          }}
        />
      )}
      <ConfirmDialog
        open={confirmNewChatOpen}
        title="Start a new chat?"
        message="This clears the current conversation and starts a fresh thread."
        confirmLabel="Start new chat"
        danger
        busy={resettingChat}
        onConfirm={executeNewChat}
        onCancel={() => setConfirmNewChatOpen(false)}
      />
    </div>
  );
}

function formatTopicLabel(raw) {
  const text = String(raw || "").replace(/[_-]+/g, " ").trim();
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function GrowingCompanionModal({
  topics,
  observations,
  turnsCount,
  lastActiveMood,
  reducedMotion,
  onSelectTopic,
  onClose,
}) {
  const dialogRef = useDialogA11y(onClose);

  return (
    <motion.div
      initial={reducedMotion ? undefined : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reducedMotion ? undefined : { opacity: 0 }}
      transition={{ duration: 0.18 }}
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
    >
      <motion.div
        ref={dialogRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="growing-companion-title"
        initial={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reducedMotion ? undefined : { opacity: 0, scale: 0.96, y: 8 }}
        transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="ui-card w-full max-w-lg max-h-[82vh] overflow-y-auto scroll-area p-5 md:p-6 space-y-5 outline-none shadow-2xl"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="ui-kicker inline-flex items-center gap-1.5 text-signal">
              <Sprout size={13} />
              Companion memory
            </p>
            <h2 id="growing-companion-title" className="font-serif text-xl text-ink">
              Growing Companion
            </h2>
            <p className="text-sm text-ink/65">
              Themes and observations ReflectAI has picked up across your conversations.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Growing Companion"
            className="p-2 rounded-lg text-ink/60 hover:text-ink hover:bg-ink/10 transition shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2.5">
          <div className="rounded-xl bg-paper-sunken border border-ink/10 p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink/55">Topics</p>
            <p className="text-lg font-semibold text-ink mt-0.5">{topics.length}</p>
          </div>
          <div className="rounded-xl bg-paper-sunken border border-ink/10 p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink/55">Observations</p>
            <p className="text-lg font-semibold text-ink mt-0.5">{observations.length}</p>
          </div>
          <div className="rounded-xl bg-paper-sunken border border-ink/10 p-3">
            <p className="text-[11px] uppercase tracking-wider text-ink/55">Turns</p>
            <p className="text-lg font-semibold text-ink mt-0.5">{turnsCount}</p>
          </div>
        </div>

        {lastActiveMood && (
          <div className="flex items-center justify-between rounded-xl bg-paper-sunken border border-ink/10 px-3.5 py-2.5">
            <span className="text-xs text-ink/60">Last noticed mood</span>
            <span className="inline-flex items-center gap-2 text-xs font-medium text-ink capitalize">
              <span className="h-2 w-2 rounded-full" style={moodDotStyle(lastActiveMood, 0.9)} />
              {moodMeta[lastActiveMood]?.label || lastActiveMood}
            </span>
          </div>
        )}

        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/60">Learned topics</h3>
            {topics.length > 0 && (
              <span className="text-[11px] text-ink/50">Click any topic to reflect on it</span>
            )}
          </div>
          {topics.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {topics.map((topic) => {
                const label = formatTopicLabel(topic);
                return (
                  <button
                    key={topic}
                    type="button"
                    onClick={() => onSelectTopic(label.toLowerCase())}
                    className="text-xs px-3 py-1.5 rounded-full bg-signal/12 text-signal border border-signal/25 hover:bg-signal/20 transition font-medium"
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          ) : (
            <p className="text-sm text-ink/55 italic">No recurring topics captured yet.</p>
          )}
        </div>

        <div className="space-y-2.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-ink/60">Key observations</h3>
          {observations.length > 0 ? (
            <ul className="space-y-2">
              {observations.map((obs, index) => (
                <li
                  key={index}
                  className="rounded-xl bg-paper-sunken border border-ink/10 p-3 text-sm text-ink/85 leading-relaxed flex items-start gap-2.5"
                >
                  <Sparkles size={14} className="text-signal shrink-0 mt-0.5" />
                  <span>{obs}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-ink/55 italic">
              As you keep chatting, key takeaways and recurring patterns will appear here.
            </p>
          )}
        </div>

        <div className="pt-2 border-t border-ink/10 flex items-center justify-between gap-3">
          <p className="text-xs text-ink/50">Stored privately with your chat session.</p>
          <button type="button" onClick={onClose} className="ui-button-ghost text-sm px-4 py-2">
            Close
          </button>
        </div>
      </motion.div>
    </motion.div>
  );
}

function confidenceLabel(confidence) {
  if (confidence >= 0.7) return "Grounded in your entries";
  if (confidence >= 0.4) return "Partially grounded";
  return "General reflection";
}


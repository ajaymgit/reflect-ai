import { useEffect, useMemo, useRef, useState } from "react";
import { BookMarked, CalendarClock, Flame, PenTool, Plus, Sparkles, Trash2, X } from "lucide-react";
import { MOOD_HEX } from "../utils/moodColors";

const NOTEBOOKS_KEY = "equoria-journal-notebooks";
const STREAK_MODE_KEY = "equoria-journal-streak-mode";

const DEFAULT_NOTEBOOKS = [
  { id: "personal", name: "Personal", color: "#3d4fd1" },
  { id: "gratitude", name: "Gratitude", color: "#8eb184" },
  { id: "ideas", name: "Ideas", color: "#e8ab5f" },
  { id: "travel", name: "Travel", color: "#a989b2" },
];

const NOTEBOOK_SWATCHES = ["#3d4fd1", "#8eb184", "#e8ab5f", "#a989b2", "#da8b5b", "#529b85"];

function readJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function writeJSON(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage errors
  }
}

// ---------------------------------------------------------------------------
// 1. iOS 27 Journal Insights Strip (Daily vs. Weekly Streak Mode)
// ---------------------------------------------------------------------------

export function JournalInsightsStrip({ entries = [] }) {
  const [streakMode, setStreakMode] = useState(() => readJSON(STREAK_MODE_KEY, "weekly"));

  useEffect(() => {
    writeJSON(STREAK_MODE_KEY, streakMode);
  }, [streakMode]);

  const stats = useMemo(() => {
    const valid = (entries || []).filter((e) => e?.createdAt);
    const totalWords = valid.reduce((sum, e) => {
      const words = (e.content || "").trim().split(/\s+/).filter(Boolean).length;
      return sum + words;
    }, 0);

    // Daily streak
    const daySet = new Set(valid.map((e) => new Date(e.createdAt).toISOString().slice(0, 10)));
    let dailyStreak = 0;
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    if (!daySet.has(d.toISOString().slice(0, 10))) {
      d.setDate(d.getDate() - 1);
    }
    while (daySet.has(d.toISOString().slice(0, 10))) {
      dailyStreak++;
      d.setDate(d.getDate() - 1);
    }

    // Weekly streak (at least 1 entry per ISO week)
    const weekKey = (date) => {
      const dt = new Date(date);
      dt.setHours(0, 0, 0, 0);
      const day = dt.getDay() || 7;
      dt.setDate(dt.getDate() + 4 - day);
      const yearStart = new Date(dt.getFullYear(), 0, 1);
      const weekNo = Math.ceil(((dt - yearStart) / 86400000 + 1) / 7);
      return `${dt.getFullYear()}-W${weekNo}`;
    };
    const weekSet = new Set(valid.map((e) => weekKey(e.createdAt)));
    let weeklyStreak = 0;
    const w = new Date();
    if (!weekSet.has(weekKey(w))) {
      w.setDate(w.getDate() - 7);
    }
    while (weekSet.has(weekKey(w))) {
      weeklyStreak++;
      w.setDate(w.getDate() - 7);
    }

    return {
      count: valid.length,
      totalWords,
      dailyStreak,
      weeklyStreak,
    };
  }, [entries]);

  const activeStreak = streakMode === "daily" ? stats.dailyStreak : stats.weeklyStreak;
  const activeUnit = streakMode === "daily" ? (activeStreak === 1 ? "day" : "days") : activeStreak === 1 ? "week" : "weeks";

  return (
    <div className="ui-card rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-wrap items-center gap-5">
        <div className="flex items-center gap-2">
          <Flame className="w-4 h-4 text-[#e8ab5f]" />
          <div>
            <p className="text-sm font-semibold text-ink leading-none">
              {activeStreak} {activeUnit}
            </p>
            <p className="text-[10px] text-ink/55 mt-0.5 uppercase tracking-wide">
              {streakMode === "daily" ? "Daily streak" : "Weekly streak"}
            </p>
          </div>
        </div>

        <div className="border-l border-ink/10 pl-5">
          <p className="text-sm font-semibold text-ink leading-none">{stats.count}</p>
          <p className="text-[10px] text-ink/55 mt-0.5 uppercase tracking-wide">Recent entries</p>
        </div>

        <div className="border-l border-ink/10 pl-5">
          <p className="text-sm font-semibold text-ink leading-none">{stats.totalWords.toLocaleString()}</p>
          <p className="text-[10px] text-ink/55 mt-0.5 uppercase tracking-wide">Words logged</p>
        </div>
      </div>

      <div className="inline-flex items-center gap-1 rounded-full bg-ink/5 p-1 text-[11px]" role="group" aria-label="Streak counting mode">
        <button
          type="button"
          onClick={() => setStreakMode("daily")}
          className={`px-2.5 py-1 rounded-full transition ${
            streakMode === "daily" ? "bg-paper-raised text-ink font-medium shadow-sm" : "text-ink/60 hover:text-ink"
          }`}
        >
          Daily
        </button>
        <button
          type="button"
          onClick={() => setStreakMode("weekly")}
          className={`px-2.5 py-1 rounded-full transition ${
            streakMode === "weekly" ? "bg-paper-raised text-ink font-medium shadow-sm" : "text-ink/60 hover:text-ink"
          }`}
        >
          Weekly
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Multiple Journals Selector (iOS 26/27 Topical Notebooks)
// ---------------------------------------------------------------------------

export function MultiJournalSelector({ selectedIds, onChange }) {
  const [notebooks, setNotebooks] = useState(() => readJSON(NOTEBOOKS_KEY, DEFAULT_NOTEBOOKS));
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState(NOTEBOOK_SWATCHES[0]);

  useEffect(() => {
    writeJSON(NOTEBOOKS_KEY, notebooks);
  }, [notebooks]);

  function toggleNotebook(nb) {
    const exists = selectedIds.includes(nb.id);
    if (exists) {
      onChange(selectedIds.filter((id) => id !== nb.id), notebooks);
    } else {
      onChange([...selectedIds, nb.id], notebooks);
    }
  }

  function createNotebook(e) {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    const id = clean.toLowerCase().replace(/[^a-z0-9]+/g, "-") + "-" + Date.now().toString(36);
    const created = { id, name: clean, color: newColor };
    const next = [...notebooks, created];
    setNotebooks(next);
    onChange([...selectedIds, created.id], next);
    setNewName("");
    setAdding(false);
  }

  const activeNotebooks = notebooks.filter((n) => selectedIds.includes(n.id));
  const summaryLabel = activeNotebooks.length
    ? activeNotebooks.map((n) => n.name).join(", ")
    : "Choose journal";

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={`inline-flex items-center gap-1.5 text-[11px] px-2.5 py-1 rounded-lg border transition ${
          open
            ? "border-signal/50 bg-signal/12 text-ink font-medium"
            : "border-ink/12 bg-ink/5 text-ink/65 hover:text-ink"
        }`}
        title="Assign this entry to one or more topical journals"
      >
        <BookMarked className="w-3.5 h-3.5 text-signal" />
        <span className="max-w-[160px] truncate">{summaryLabel}</span>
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-ink/15 bg-paper-raised p-3 space-y-2.5 shadow-sm">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] text-ink/55">Pick one or more journals</span>
            <div className="flex items-center gap-2">
              {!adding && (
                <button
                  type="button"
                  onClick={() => setAdding(true)}
                  className="text-[11px] text-signal hover:text-signal-soft inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3 h-3" /> New
                </button>
              )}
              <button type="button" onClick={() => setOpen(false)} className="text-[11px] text-ink/55 hover:text-ink">
                Done
              </button>
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {notebooks.map((nb) => {
              const active = selectedIds.includes(nb.id);
              return (
                <button
                  key={nb.id}
                  type="button"
                  onClick={() => toggleNotebook(nb)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition ${
                    active ? "border-ink/35 bg-ink/10 text-ink font-medium" : "border-ink/12 bg-ink/5 text-ink/60 hover:text-ink"
                  }`}
                >
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: nb.color }} />
                  {nb.name}
                </button>
              );
            })}
          </div>

          {adding && (
            <form onSubmit={createNotebook} className="flex flex-wrap items-center gap-2 pt-1">
              <input
                className="ui-input py-1 px-2.5 text-xs w-40"
                placeholder="Journal name..."
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
              />
              <div className="flex items-center gap-1">
                {NOTEBOOK_SWATCHES.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setNewColor(c)}
                    className={`w-4 h-4 rounded-full transition ${newColor === c ? "ring-2 ring-offset-1 ring-ink/60" : ""}`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select color ${c}`}
                  />
                ))}
              </div>
              <button type="submit" className="text-xs px-2.5 py-1 rounded-lg bg-signal text-white">
                Add
              </button>
              <button type="button" onClick={() => setAdding(false)} className="text-xs text-ink/55 hover:text-ink">
                Cancel
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export function getNotebookNamesByIds(ids) {
  const notebooks = readJSON(NOTEBOOKS_KEY, DEFAULT_NOTEBOOKS);
  const byId = new Map(notebooks.map((n) => [n.id, n.name]));
  return (ids || []).map((id) => byId.get(id)).filter(Boolean);
}

// ---------------------------------------------------------------------------
// 3. iOS 27 Moment Timestamp Picker
// ---------------------------------------------------------------------------

export function MomentTimestampControl({ value, onChange }) {
  const [editing, setEditing] = useState(false);

  const display = useMemo(() => {
    const dt = value ? new Date(value) : new Date();
    if (Number.isNaN(dt.getTime())) return "Now";
    return dt.toLocaleString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "2-digit",
    });
  }, [value]);

  return (
    <div className="flex items-center gap-2 flex-wrap">
      <button
        type="button"
        onClick={() => setEditing((v) => !v)}
        className="inline-flex items-center gap-1.5 text-[11px] text-ink/60 hover:text-ink px-2.5 py-1 rounded-lg border border-ink/12 bg-ink/5"
        title="Set the exact moment date and time for this entry"
      >
        <CalendarClock className="w-3.5 h-3.5 text-signal" />
        <span>{display}</span>
      </button>
      {editing && (
        <div className="flex items-center gap-1.5">
          <input
            type="datetime-local"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="ui-input py-1 px-2 text-xs w-auto"
          />
          <button type="button" onClick={() => setEditing(false)} className="text-xs text-signal hover:underline">
            Done
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. iOS 27 Contextual Writing Prompts ("Reflect with Prompts")
// ---------------------------------------------------------------------------

function buildContextualPrompts(text, mood) {
  const lower = (text || "").toLowerCase();
  const prompts = [];

  if (/\b(work|boss|meeting|deadline|project|office|job|code|client)\b/.test(lower)) {
    prompts.push("Which part of work drained your energy today, and which part felt genuinely rewarding?");
  }
  if (/\b(friend|family|mom|dad|partner|talked|met|dinner|call)\b/.test(lower)) {
    prompts.push("What's one thing from that conversation you want to remember a month from now?");
  }
  if (/\b(tired|sleep|exhausted|energy|walk|gym|run|workout)\b/.test(lower)) {
    prompts.push("How did your body feel before vs. after, and what does it need tonight?");
  }
  if (/\b(worried|anxious|stressed|overwhelmed|stuck|hard)\b/.test(lower)) {
    prompts.push("What is one small piece of this that's actually within your control tomorrow?");
  }
  if (/\b(happy|grateful|proud|excited|win|good|love)\b/.test(lower)) {
    prompts.push("What made this moment stand out — and how can you create more of it this week?");
  }

  const fallbacks = [
    mood === "stressed"
      ? "If you zoomed out 6 months from today, how big would this moment feel?"
      : "What detail from today would you miss if you didn't write it down right now?",
    "What surprised you most about how you reacted today?",
    "What's one honest sentence that sums up how this chapter feels?",
  ];

  for (const fb of fallbacks) {
    if (prompts.length >= 3) break;
    if (!prompts.includes(fb)) prompts.push(fb);
  }
  return prompts.slice(0, 3);
}

export function ContextualPromptBar({ content, mood, onInsertPrompt }) {
  const [open, setOpen] = useState(false);
  const prompts = useMemo(() => buildContextualPrompts(content, mood), [content, mood]);

  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition ${
          open
            ? "border-signal/50 bg-signal/12 text-ink font-medium"
            : "border-ink/15 bg-ink/5 text-ink/70 hover:bg-ink/10 hover:text-ink"
        }`}
      >
        <Sparkles className="w-3.5 h-3.5 text-signal" />
        {open ? "Hide reflection nudges" : "Reflect on this entry"}
      </button>

      {open && (
        <div className="rounded-xl border border-signal/20 bg-paper-sunken/50 p-3 space-y-2">
          <p className="text-[11px] text-ink/55">
            Tailored to what you've written so far — click any prompt to continue with it:
          </p>
          <div className="space-y-1.5">
            {prompts.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  onInsertPrompt(p);
                  setOpen(false);
                }}
                className="w-full text-left text-xs px-3 py-2 rounded-lg border border-ink/10 bg-paper-raised hover:border-signal/40 transition text-ink/85"
              >
                {p}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. iOS 26/27 Inline Sketch / Handwriting Pad
// ---------------------------------------------------------------------------

const PEN_COLORS = ["#17140f", "#3d4fd1", MOOD_HEX.calm, MOOD_HEX.angry, MOOD_HEX.happy, "#a989b2"];

export function InlineSketchPad({ onAttachSketch }) {
  const [open, setOpen] = useState(false);
  const [penColor, setPenColor] = useState(PEN_COLORS[0]);
  const [lineWidth, setLineWidth] = useState(3);
  const [hasStrokes, setHasStrokes] = useState(false);
  const canvasRef = useRef(null);
  const drawingRef = useRef(false);

  function getPoint(e) {
    const canvas = canvasRef.current;
    const rect = canvas.getBoundingClientRect();
    const clientX = e.touches ? e.touches[0].clientX : e.clientX;
    const clientY = e.touches ? e.touches[0].clientY : e.clientY;
    return {
      x: ((clientX - rect.left) / rect.width) * canvas.width,
      y: ((clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  function startDraw(e) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    const pt = getPoint(e);
    drawingRef.current = true;
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    ctx.strokeStyle = penColor;
    ctx.lineWidth = lineWidth;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    setHasStrokes(true);
  }

  function moveDraw(e) {
    if (!drawingRef.current) return;
    e.preventDefault();
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    const pt = getPoint(e);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }

  function endDraw() {
    drawingRef.current = false;
  }

  function clearCanvas() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasStrokes(false);
  }

  function attachSketch() {
    const canvas = canvasRef.current;
    if (!canvas || !hasStrokes) return;
    // Composite onto warm paper background so it looks clean in both light & dark themes
    const out = document.createElement("canvas");
    out.width = canvas.width;
    out.height = canvas.height;
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#faf7f0";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(canvas, 0, 0);
    const dataUrl = out.toDataURL("image/png");
    onAttachSketch({
      type: "image",
      url: dataUrl,
      name: `sketch-${new Date().toISOString().slice(11, 19).replace(/:/g, "")}.png`,
    });
    clearCanvas();
    setOpen(false);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-ink/15 bg-ink/5 text-xs text-ink/70 hover:bg-ink/10 hover:text-ink transition"
      >
        <PenTool className="w-3.5 h-3.5 text-signal" />
        Add sketch / handwriting
      </button>
    );
  }

  return (
    <div className="rounded-xl border border-ink/15 bg-paper-sunken/50 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-ink">Sketch pad</span>
          <div className="flex items-center gap-1">
            {PEN_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setPenColor(c)}
                className={`w-4 h-4 rounded-full border border-white/60 ${penColor === c ? "ring-2 ring-signal" : ""}`}
                style={{ backgroundColor: c }}
                aria-label={`Pen color ${c}`}
              />
            ))}
          </div>
          <select
            value={lineWidth}
            onChange={(e) => setLineWidth(Number(e.target.value))}
            className="text-[11px] rounded-md border border-ink/15 bg-paper-raised px-1.5 py-0.5 text-ink"
            aria-label="Pen thickness"
          >
            <option value={2}>Fine</option>
            <option value={4}>Medium</option>
            <option value={7}>Bold</option>
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={clearCanvas} className="text-xs text-ink/55 hover:text-ink inline-flex items-center gap-1">
            <Trash2 className="w-3 h-3" /> Clear
          </button>
          <button
            type="button"
            onClick={attachSketch}
            disabled={!hasStrokes}
            className="text-xs px-2.5 py-1 rounded-lg bg-signal text-white disabled:opacity-45"
          >
            Attach to entry
          </button>
          <button type="button" onClick={() => setOpen(false)} className="p-1 text-ink/50 hover:text-ink" aria-label="Close sketch pad">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <canvas
        ref={canvasRef}
        width={720}
        height={240}
        onMouseDown={startDraw}
        onMouseMove={moveDraw}
        onMouseUp={endDraw}
        onMouseLeave={endDraw}
        onTouchStart={startDraw}
        onTouchMove={moveDraw}
        onTouchEnd={endDraw}
        className="w-full h-44 rounded-lg border border-ink/15 bg-[#faf7f0] cursor-crosshair touch-none"
      />
    </div>
  );
}

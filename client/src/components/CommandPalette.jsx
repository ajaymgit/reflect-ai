import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { AnimatePresence, motion } from "framer-motion";
import {
  BookOpen,
  HeartPulse,
  Home,
  LineChart,
  MessageCircle,
  Palette,
  PartyPopper,
  PenSquare,
  Search,
  Settings,
  Sparkles,
  X,
} from "lucide-react";
import { apiFetch } from "../api";
import { EntryModalById } from "./EntryModal";
import useDialogA11y from "../hooks/useDialogA11y";
import usePrefersReducedMotion from "../hooks/usePrefersReducedMotion";
import { applyStoredTheme } from "../utils/theme";
import { moodDotStyle } from "../utils/moodColors";

const NAV_COMMANDS = [
  { id: "nav-home", group: "Navigate", label: "Home", hint: "Dashboard & overview", to: "/dashboard", Icon: Home, keywords: "dashboard home overview" },
  { id: "nav-write", group: "Navigate", label: "Write journal entry", hint: "New entry or Time Capsule", to: "/journal/new", Icon: PenSquare, keywords: "write journal new entry compose" },
  { id: "nav-history", group: "Navigate", label: "Journal archive", hint: "Browse & search past entries", to: "/journal/new?view=history", Icon: BookOpen, keywords: "history archive past entries search" },
  { id: "nav-chat", group: "Navigate", label: "ReflectAI Chat", hint: "Talk with your AI companion", to: "/chat", Icon: MessageCircle, keywords: "chat reflectai ai companion talk" },
  { id: "nav-retrospect", group: "Navigate", label: "Retrospect", hint: "Patterns, loops & mind-body insights", to: "/retrospect", Icon: LineChart, keywords: "retrospect insights patterns analytics" },
  { id: "nav-year", group: "Navigate", label: "Year in Review", hint: "Annual highlights & story", to: "/year-in-review", Icon: PartyPopper, keywords: "year review wrapped summary" },
  { id: "nav-health", group: "Navigate", label: "Health & habits", hint: "Sleep, steps, stress & habit tracker", to: "/health", Icon: HeartPulse, keywords: "health sleep steps stress habits" },
  { id: "nav-settings", group: "Navigate", label: "Settings", hint: "Theme, lock PIN, exports & account", to: "/settings", Icon: Settings, keywords: "settings preferences theme export pin" },
];

const THEME_COMMANDS = [
  { id: "theme-daylight", group: "Theme", label: "Switch to Daylight theme", hint: "Warm paper light", themeMode: "daylight", keywords: "theme light daylight bright" },
  { id: "theme-midnight", group: "Theme", label: "Switch to Midnight theme", hint: "Deep dark indigo", themeMode: "midnight", keywords: "theme dark midnight night" },
  { id: "theme-organic-light", group: "Theme", label: "Switch to Organic Light theme", hint: "Soft botanical light", themeMode: "organic-light", keywords: "theme organic light green botanical" },
  { id: "theme-organic-dark", group: "Theme", label: "Switch to Organic Dark theme", hint: "Forest evening dark", themeMode: "organic-dark", keywords: "theme organic dark forest" },
];

function setThemeMode(themeMode) {
  try {
    const raw = localStorage.getItem("equoria-settings");
    const parsed = raw ? JSON.parse(raw) : {};
    localStorage.setItem("equoria-settings", JSON.stringify({ ...parsed, themeMode }));
  } catch {
    // ignore storage failures
  }
  applyStoredTheme();
}

export default function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const reducedMotion = usePrefersReducedMotion();
  const dialogRef = useDialogA11y(onClose, { active: open });
  const inputRef = useRef(null);

  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentEntries, setRecentEntries] = useState([]);
  const [openEntryId, setOpenEntryId] = useState(null);

  // Reset search and fetch recent entries whenever the palette opens
  useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => inputRef.current?.focus());

    let cancelled = false;
    apiFetch("/api/journal/entries?page=1&limit=8")
      .then((data) => {
        if (!cancelled) setRecentEntries(data?.entries || []);
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [open]);

  const items = useMemo(() => {
    const q = query.trim().toLowerCase();

    const quickAction = {
      id: "action-reflect-today",
      group: "Quick actions",
      label: "Reflect on today with ReflectAI",
      hint: "Open chat with a check-in prompt",
      Icon: Sparkles,
      keywords: "reflect checkin prompt chat ai",
      run: () => navigate("/chat", { state: { prefill: "Help me reflect on how today went." } }),
    };

    const navItems = NAV_COMMANDS.map((cmd) => ({
      ...cmd,
      run: () => navigate(cmd.to),
    }));

    const themeItems = THEME_COMMANDS.map((cmd) => ({
      ...cmd,
      Icon: Palette,
      run: () => setThemeMode(cmd.themeMode),
    }));

    const entryItems = recentEntries.map((entry) => ({
      id: `entry-${entry._id}`,
      group: "Recent entries",
      label: entry.title || (entry.content ? `${entry.content.slice(0, 56)}${entry.content.length > 56 ? "…" : ""}` : "Untitled entry"),
      hint: `${new Date(entry.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })} · ${entry.mood}`,
      mood: entry.mood,
      keywords: `${entry.title || ""} ${entry.content || ""} ${entry.mood || ""} ${(entry.tags || []).join(" ")}`,
      run: () => setOpenEntryId(entry._id),
    }));

    const all = [quickAction, ...navItems, ...entryItems, ...themeItems];
    if (!q) return all;

    return all.filter((item) => {
      const haystack = `${item.label} ${item.hint || ""} ${item.keywords || ""}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [query, recentEntries, navigate]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  function executeItem(item) {
    if (!item) return;
    onClose();
    item.run();
  }

  function handleKeyDown(e) {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev + 1) % items.length : 0));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex((prev) => (items.length ? (prev - 1 + items.length) % items.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (items[activeIndex]) executeItem(items[activeIndex]);
    }
  }

  // Group items while preserving their flat index for keyboard navigation
  const grouped = useMemo(() => {
    const map = new Map();
    items.forEach((item, flatIndex) => {
      if (!map.has(item.group)) map.set(item.group, []);
      map.get(item.group).push({ ...item, flatIndex });
    });
    return Array.from(map.entries());
  }, [items]);

  return (
    <>
      {createPortal(
        <AnimatePresence>
          {open && (
            <motion.div
              initial={reducedMotion ? undefined : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={{ duration: 0.14 }}
              onClick={onClose}
              className="fixed inset-0 z-[210] bg-black/60 backdrop-blur-sm flex items-start justify-center pt-[12vh] px-4"
            >
              <motion.div
                ref={dialogRef}
                role="dialog"
                aria-modal="true"
                aria-label="Quick jump command palette"
                tabIndex={-1}
                initial={reducedMotion ? undefined : { opacity: 0, scale: 0.97, y: -6 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={reducedMotion ? undefined : { opacity: 0, scale: 0.97, y: -6 }}
                transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                onClick={(e) => e.stopPropagation()}
                onKeyDown={handleKeyDown}
                className="ui-card w-full max-w-xl rounded-2xl overflow-hidden shadow-2xl outline-none border border-ink/15"
              >
                <div className="flex items-center gap-2.5 px-4 py-3 border-b border-ink/10">
                  <Search size={16} className="text-ink/50 shrink-0" />
                  <input
                    ref={inputRef}
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Jump to a page, recent entry, or theme…"
                    aria-label="Search commands and recent entries"
                    className="w-full bg-transparent text-sm text-ink placeholder:text-ink/45 outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => setQuery("")}
                      aria-label="Clear search"
                      className="p-1 rounded-md text-ink/50 hover:text-ink hover:bg-ink/10 transition"
                    >
                      <X size={14} />
                    </button>
                  )}
                  <kbd className="hidden sm:inline-flex items-center px-1.5 py-0.5 rounded border border-ink/15 bg-ink/5 text-[10px] ui-mono text-ink/55">
                    ESC
                  </kbd>
                </div>

                <div className="max-h-[56vh] overflow-y-auto scroll-area p-2 space-y-3">
                  {grouped.length === 0 ? (
                    <p className="text-sm text-ink/55 text-center py-8">
                      No matching pages, entries, or actions.
                    </p>
                  ) : (
                    grouped.map(([groupName, groupItems]) => (
                      <div key={groupName}>
                        <p className="ui-kicker px-2.5 py-1 text-ink/50">{groupName}</p>
                        <div className="space-y-0.5">
                          {groupItems.map((item) => {
                            const isSelected = item.flatIndex === activeIndex;
                            const Icon = item.Icon;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                onMouseEnter={() => setActiveIndex(item.flatIndex)}
                                onClick={() => executeItem(item)}
                                className={`w-full flex items-center justify-between gap-3 px-2.5 py-2 rounded-xl text-left transition ${
                                  isSelected
                                    ? "bg-signal/15 text-ink"
                                    : "text-ink/80 hover:bg-ink/5"
                                }`}
                              >
                                <span className="flex items-center gap-2.5 min-w-0">
                                  {Icon ? (
                                    <Icon size={15} className={isSelected ? "text-signal shrink-0" : "text-ink/50 shrink-0"} />
                                  ) : (
                                    <span
                                      className="h-2.5 w-2.5 rounded-full shrink-0 ml-0.5"
                                      style={moodDotStyle(item.mood, 0.9)}
                                    />
                                  )}
                                  <span className="text-sm font-medium truncate">{item.label}</span>
                                </span>
                                {item.hint && (
                                  <span className="text-xs text-ink/50 shrink-0 truncate max-w-[45%]">
                                    {item.hint}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>

                <div className="px-4 py-2 border-t border-ink/10 bg-paper-sunken/60 flex items-center justify-between text-[11px] text-ink/50">
                  <span>↑↓ to navigate · ↵ to open</span>
                  <span className="ui-mono">⌘K / Ctrl+K</span>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        document.body,
      )}

      {openEntryId && (
        <EntryModalById
          entryId={openEntryId}
          onClose={() => setOpenEntryId(null)}
          onUpdated={(updated) =>
            setRecentEntries((prev) => prev.map((e) => (e._id === updated._id ? { ...e, ...updated } : e)))
          }
          onDeleted={(deletedId) =>
            setRecentEntries((prev) => prev.filter((e) => e._id !== deletedId))
          }
        />
      )}
    </>
  );
}

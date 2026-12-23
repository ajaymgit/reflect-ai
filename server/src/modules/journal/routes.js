import { Router } from "express";
import mongoose from "mongoose";
import JournalEntry from "../../models/JournalEntry.js";
import { requireAuth } from "../../shared/middleware/auth.js";
import { validateRequest } from "../../shared/middleware/validateRequest.js";
import { quickJournalSchema, updateJournalSchema, renameTagSchema } from "../../shared/validators/chatSchemas.js";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { extractThemes, isGenericThemeWord } from "../../shared/utils/extractThemes.js";
import { embedJournalEntry, findSemanticMatches } from "../../shared/services/embeddings.js";
import { logError } from "../../shared/utils/logger.js";
import { visibleJournalFilter as visibleFilter } from "../../shared/utils/visibleJournal.js";

const router = Router();

// /entries' ?mood filter (below) previously assigned req.query.mood straight
// onto the Mongoose filter object with no validation. Express's query parser
// (qs) turns ?mood[$ne]=null into { mood: { $ne: "null" } } -- so an
// attacker could inject a Mongo operator into their own query (e.g.
// mood[$exists]=false, mood[$regex]=...) instead of a plain string. Scoped
// by userId already, so this couldn't reach another user's data, but it
// could still let someone bypass the mood filter or attempt a blind-NoSQL
// probe. Restricted to the same 6 values JournalEntry's own schema enum
// allows, matching the ALLOWED_RANGES pattern dashboard/routes.js already
// uses for the same class of problem.
const ALLOWED_MOODS = new Set(["happy", "calm", "reflective", "sad", "stressed", "angry"]);

function truncateAtWord(text, maxLen) {
  if (text.length <= maxLen) return text;
  const slice = text.slice(0, maxLen);
  const lastSpace = slice.lastIndexOf(" ");
  const clean = lastSpace > 0 ? slice.slice(0, lastSpace) : slice;
  return `${clean}…`;
}

const SEARCH_STOPWORDS = new Set([
  "a", "an", "and", "are", "as", "at", "be", "but", "by", "for", "from",
  "had", "has", "have", "i", "in", "is", "it", "me", "my", "of", "on", "or",
  "so", "that", "the", "this", "to", "was", "we", "were", "what", "when",
  "where", "who", "why", "with", "you", "your",
]);

function findKeywordMatches(journals, queryText, limit = 8) {
  const lowerQuery = String(queryText || "").trim().toLowerCase();
  if (!lowerQuery) return [];
  const rawTokens = lowerQuery.split(/[^a-z0-9]+/).filter((t) => t.length >= 2);
  const meaningful = rawTokens.filter((t) => !SEARCH_STOPWORDS.has(t));
  const tokens = meaningful.length ? meaningful : rawTokens;
  if (!tokens.length) return [];

  const scored = [];
  for (const journal of journals) {
    const title = String(journal.title || "").toLowerCase();
    const content = String(journal.content || "").toLowerCase();
    const tags = Array.isArray(journal.tags) ? journal.tags.join(" ").toLowerCase() : "";
    const themes = Array.isArray(journal.themes) ? journal.themes.join(" ").toLowerCase() : "";
    const mood = String(journal.mood || "").toLowerCase();
    const haystack = `${title} ${tags} ${themes} ${mood} ${content}`;

    let hits = 0;
    let bonus = 0;
    if (lowerQuery.length >= 3 && haystack.includes(lowerQuery)) {
      bonus += 0.35;
    }
    for (const tok of tokens) {
      if (title.includes(tok) || tags.includes(tok) || themes.includes(tok)) {
        hits += 1;
        bonus += 0.15;
      } else if (content.includes(tok) || mood === tok) {
        hits += 1;
      }
    }
    if (hits === 0 && bonus === 0) continue;

    const coverage = hits / tokens.length;
    const score = Math.min(0.99, Math.max(0.35, coverage * 0.65 + bonus));
    scored.push({ journal, score });
  }

  return scored
    .sort((a, b) => b.score - a.score || new Date(b.journal.createdAt) - new Date(a.journal.createdAt))
    .slice(0, limit);
}

// Meaning-based recall over a user's own journal entries -- e.g. "what did I
// say about my thesis advisor" can surface an entry that never uses those
// exact words, unlike a plain text-contains search. When semantic embeddings
// aren't available (e.g. Ollama offline/not pulled) or return no hits above
// threshold, falls back to smart keyword/theme/tag matching so clicking theme
// chips or searching entries always returns real matches instead of a false
// "No closely related entries found."
router.get(
  "/search",
  requireAuth,
  asyncHandler(async (req, res) => {
    const q = String(req.query.q || "").trim();
    if (!q) return res.json({ mode: "empty_query", results: [] });

    const journals = await JournalEntry.find(visibleFilter({ userId: req.user._id }))
      .sort({ createdAt: -1 })
      .select("+embedding content mood title tags themes createdAt")
      .limit(200);
    const semanticMatches = await findSemanticMatches(journals, q, { limit: 8, minScore: 0.45 });

    let mode = "semantic";
    let matches = semanticMatches;
    if (!matches.length) {
      const keywordMatches = findKeywordMatches(journals, q, 8);
      if (keywordMatches.length) {
        mode = "keyword";
        matches = keywordMatches;
      } else {
        mode = "no_match";
      }
    }

    res.json({
      mode,
      results: matches.map(({ journal, score }) => ({
        id: journal._id,
        title: journal.title || "",
        excerpt: truncateAtWord(journal.content, 160),
        mood: journal.mood,
        createdAt: journal.createdAt,
        score: Number(score.toFixed(3)),
      })),
    });
  }),
);

router.get(
  "/recent",
  requireAuth,
  asyncHandler(async (req, res) => {
    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id }))
      .sort({ createdAt: -1 })
      .limit(30)
      .select("_id content mood title tags media isKeepsake createdAt");
    res.json({ entries });
  }),
);

// Backs the actual "browse and read my past entries" archive page --
// previously the only ways to see an old entry anywhere in the app were a
// title-only Dashboard card, a 3-line-clamped calendar-day preview, or
// /recent's unpaginated last-30 window with no client page that rendered it
// as a real list. This is real pagination (not just a bigger limit) since a
// long-running journal can have hundreds of entries, and returns full
// `content` per entry (unlike /search's excerpt-only results) so a client
// can open one and read the whole thing.
router.get(
  "/entries",
  requireAuth,
  asyncHandler(async (req, res) => {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 12));
    const filter = visibleFilter({ userId: req.user._id });
    const rawMood = String(req.query.mood || "");
    if (ALLOWED_MOODS.has(rawMood)) filter.mood = rawMood;
    // isKeepsake is a plain unencrypted boolean (unlike tags below), so this
    // filters at the DB level same as mood -- no separate JS-side pass
    // needed, and it composes cleanly with either the mood-only or
    // tag-filter branch below since both start from this same `filter`
    // object. Previously the archive had no way to browse "just my
    // Keepsakes" at all -- the only place they were ever visible together
    // was Dashboard's small globe launcher, which doesn't page or filter.
    if (String(req.query.keepsake || "") === "true") filter.isKeepsake = true;
    const tagFilter = req.query.tag ? String(req.query.tag).trim().toLowerCase() : null;

    // Mood is a plain unencrypted enum field, so it filters at the DB level
    // (fast, and pagination happens in the query itself). Tags are stored as
    // one encrypted JSON blob per entry (see models/JournalEntry.js) -- Mongo
    // has no way to match inside that ciphertext, so a tag filter has to
    // decrypt-then-filter in the app instead. Fine at this app's scale (a
    // single user's journal), not something that would hold up at real
    // multi-tenant volume.
    if (!tagFilter) {
      const [entries, total] = await Promise.all([
        JournalEntry.find(filter)
          .sort({ createdAt: -1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .select("_id content mood title tags media isKeepsake createdAt"),
        JournalEntry.countDocuments(filter),
      ]);
      return res.json({ entries, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) });
    }

    const all = await JournalEntry.find(filter)
      .sort({ createdAt: -1 })
      .select("_id content mood title tags media isKeepsake createdAt");
    const matched = all.filter((e) => (e.tags || []).some((t) => String(t).trim().toLowerCase() === tagFilter));
    const total = matched.length;
    const start = (page - 1) * limit;
    res.json({
      entries: matched.slice(start, start + limit),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    });
  }),
);

// Powers the tag filter chips on the journal archive page -- previously the
// only filter available was mood; tags (which the user actually writes
// themselves, e.g. "work", "family") had no way to browse by at all. Counts
// let the client show the most-used tags first instead of an arbitrary
// order.
router.get(
  "/tags",
  requireAuth,
  asyncHandler(async (req, res) => {
    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id })).select("tags");
    const counts = new Map();
    for (const entry of entries) {
      for (const rawTag of entry.tags || []) {
        const tag = String(rawTag).trim().toLowerCase();
        if (!tag) continue;
        counts.set(tag, (counts.get(tag) || 0) + 1);
      }
    }
    const tags = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([tag, count]) => ({ tag, count }));
    res.json({ tags });
  }),
);

// Previously the only way to fix a typo'd tag ("wrok" instead of "work") or
// retire one you no longer want was to open every single entry that has it
// and hand-edit the comma-separated tags field, one entry at a time -- for
// anyone with more than a handful of tagged entries, effectively unfixable.
// This rewrites every occurrence of `from` across this user's own entries in
// one call. An empty/omitted `to` removes the tag entirely rather than
// renaming it (see renameTagSchema) -- same underlying operation either way.
// If `to` already exists on a given entry (a genuine merge, e.g. renaming
// "wrok" into an existing "work"), the duplicate is dropped rather than
// creating a repeated tag.
//
// tags is one JSON-encrypted blob per entry (see models/JournalEntry.js), so
// this can't be a single Mongo update -- same "fetch, decrypt via getters,
// mutate in JS, re-save" approach /recompute-themes below already uses, and
// same reasoning: fine at this app's single-user scale, not something that
// would hold up at real multi-tenant volume. Scoped through visibleFilter so
// a sealed time capsule's tags can't be bulk-edited before its reveal date
// either, same as the single-entry PATCH /:id route.
router.patch(
  "/tags/rename",
  requireAuth,
  validateRequest(renameTagSchema),
  asyncHandler(async (req, res) => {
    const from = req.validated.body.from.toLowerCase();
    const to = req.validated.body.to.toLowerCase();

    // Only tags are read or written here -- .select("tags") skips loading
    // (and decrypting) every entry's full content/embedding just to check a
    // tags array, which matters once someone has hundreds of entries. Saving
    // a partially-selected document is safe in Mongoose: only the paths you
    // actually assign (tags, below) get written back.
    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id })).select("tags");
    let changed = 0;
    for (const entry of entries) {
      const current = (entry.tags || []).map((t) => String(t).trim());
      if (!current.some((t) => t.toLowerCase() === from)) continue;

      const next = [];
      const seen = new Set();
      for (const t of current) {
        const replacement = t.toLowerCase() === from ? to : t;
        if (!replacement) continue; // dropping the tag entirely (to === "")
        const key = replacement.toLowerCase();
        if (seen.has(key)) continue; // merge dedupe
        seen.add(key);
        next.push(replacement);
      }

      entry.tags = next;
      await entry.save();
      changed += 1;
    }

    res.json({ ok: true, changed });
  }),
);

// Backs the Write page's theme cloud (client/src/pages/JournalPage.jsx) --
// word-frequency counts across every extracted theme (see
// shared/utils/extractThemes.js, run automatically on every saved entry)
// from this user's ENTIRE history, not just recent entries. Deliberately a
// different data source than Retrospect's `recurringThemes` (which is
// scoped to the last 20 entries, for "what's going on lately") -- this is
// "what you tend to write about, period," meant as writing fuel while
// composing a new entry, not a duplicate of the same recency-scoped list.
router.get(
  "/theme-cloud",
  requireAuth,
  asyncHandler(async (req, res) => {
    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id })).select("themes");
    const counts = new Map();
    for (const entry of entries) {
      for (const rawTheme of entry.themes || []) {
        const theme = String(rawTheme).trim().toLowerCase();
        if (!theme || isGenericThemeWord(theme)) continue;
        counts.set(theme, (counts.get(theme) || 0) + 1);
      }
    }
    const themes = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 24)
      .map(([theme, count]) => ({ theme, count }));
    res.json({ themes });
  }),
);

// Backs the Dashboard mood-calendar heatmap and the Health/Retrospect chart
// "click a day to see what you wrote" drill-down -- both need to look up
// whatever journal entry exists for one specific calendar day. If someone
// wrote more than once that day, the most recent entry wins (same
// most-recent-entry convention /dashboard/summary already uses for
// "todaysMood").
router.get(
  "/by-date",
  requireAuth,
  asyncHandler(async (req, res) => {
    const raw = String(req.query.date || "");
    const parsed = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? new Date(`${raw}T00:00:00`) : null;
    if (!parsed || Number.isNaN(parsed.getTime())) {
      return res.json({ entry: null });
    }
    const dayStart = new Date(parsed);
    dayStart.setHours(0, 0, 0, 0);
    const dayEnd = new Date(dayStart);
    dayEnd.setDate(dayEnd.getDate() + 1);

    const entry = await JournalEntry.findOne(
      visibleFilter({
        userId: req.user._id,
        createdAt: { $gte: dayStart, $lt: dayEnd },
      }),
    )
      .sort({ createdAt: -1 })
      .select("_id content mood title tags media isKeepsake createdAt");
    res.json({ entry });
  }),
);

// "On This Day" -- entries written on today's month/day in any past year.
// This is Day One's single most-cited feature for a reason: it's real
// perspective on your own life with zero setup, backed by data the app
// already has, not a generated "insight." Deliberately NOT month/day-fuzzy
// (no "within a few days") -- the exact-date anchor is what makes it feel
// like a genuine coincidence worth noticing rather than an arbitrary nearby
// entry. Fetches this user's full history rather than a capped window (same
// "fine at this app's single-user scale" tradeoff already made by /entries'
// tag filter) since there's no way to know in advance which years might
// have a match.
router.get(
  "/on-this-day",
  requireAuth,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const month = now.getMonth();
    const day = now.getDate();
    const currentYear = now.getFullYear();

    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id }))
      .select("_id content mood title tags media isKeepsake createdAt")
      .sort({ createdAt: -1 });

    const matches = entries
      .filter((e) => {
        const d = new Date(e.createdAt);
        return d.getMonth() === month && d.getDate() === day && d.getFullYear() !== currentYear;
      })
      .map((e) => ({
        _id: e._id,
        title: e.title,
        content: e.content,
        mood: e.mood,
        tags: e.tags,
        media: e.media || [],
        isKeepsake: e.isKeepsake,
        createdAt: e.createdAt,
        yearsAgo: currentYear - new Date(e.createdAt).getFullYear(),
      }))
      .sort((a, b) => a.yearsAgo - b.yearsAgo);

    res.json({ entries: matches });
  }),
);

// "A memory from your past" -- On This Day only ever has something to show
// on the handful of days each year that line up with an exact past
// anniversary, so most days it's empty and the Write page's sidebar just
// has nothing in that slot. This is the fallback: one genuinely random past
// entry (never today's own, so it can't just echo whatever you're about to
// write), re-rollable on demand. Deliberately implemented as
// countDocuments + a random skip on a real find() -- NOT a $sample
// aggregation -- because content/title/tags/themes are encrypted at rest
// (see models/JournalEntry.js) and only decrypt through Mongoose's own
// document getters; an aggregation pipeline returns raw plain objects that
// bypass those getters entirely and would leak ciphertext to the client.
router.get(
  "/random-memory",
  requireAuth,
  asyncHandler(async (req, res) => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const filter = visibleFilter({ userId: req.user._id, createdAt: { $lt: startOfToday } });

    const total = await JournalEntry.countDocuments(filter);
    if (total === 0) return res.json({ entry: null, total: 0 });

    const skip = Math.floor(Math.random() * total);
    const entry = await JournalEntry.findOne(filter)
      .sort({ createdAt: 1 })
      .skip(skip)
      .select("_id content mood title tags media isKeepsake createdAt");

    res.json({ entry, total });
  }),
);

// "Then vs. now" -- the one thing nobody else in the category can do (see
// docs/competitive-brief-2026-08.md's positioning analysis: pattern
// detection + health correlation + Time Capsule + annual recap together is
// the actual whitespace, not any single feature). FutureMe can deliver a
// letter; only Equoria can also tell you, honestly and from real data,
// whether the mood/themes in that letter still match who you are now.
// Deliberately computed the same way heuristicAnalysis() in
// retrospect/service.js works -- real counts from real entries, zero AI
// call -- so this never fabricates a comparison and stays fast/free on
// every /capsules fetch. Returns null (not a guess) when there isn't at
// least one other visible entry to compare against.
function topThemesFrom(entries) {
  const counts = {};
  for (const e of entries) {
    for (const rawT of e.themes || []) {
      const t = String(rawT || "").trim().toLowerCase();
      if (!t || isGenericThemeWord(t)) continue;
      counts[t] = (counts[t] || 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([t]) => t);
}

function buildThenVsNow(entry, recentPool) {
  if (!recentPool.length) return null;
  const moodCounts = recentPool.reduce((acc, e) => {
    acc[e.mood] = (acc[e.mood] || 0) + 1;
    return acc;
  }, {});
  const [moodNow] = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0];
  const themesThen = (entry.themes || []).slice(0, 3);
  const themesNow = topThemesFrom(recentPool);
  const stillTrue = themesThen.filter((t) => themesNow.includes(t));
  return {
    moodThen: entry.mood,
    moodNow,
    sameMood: entry.mood === moodNow,
    themesThen,
    themesNow,
    stillTrue,
    daysSince: Math.max(0, Math.round((Date.now() - new Date(entry.createdAt).getTime()) / 86400000)),
  };
}

// Time capsules -- letters to a future version of yourself (see
// JournalEntry.revealAt). Split into two lists: `waiting` capsules only ever
// expose mood/createdAt/revealAt -- never title or content, since the whole
// point is that even the sender can't peek early through this endpoint --
// and `ready` capsules (revealAt has passed) get the real entry, same as
// any other now-visible entry. Ordered soonest-to-open first within each
// list, since "how much longer" is the actual question someone has about a
// waiting capsule.
router.get(
  "/capsules",
  requireAuth,
  asyncHandler(async (req, res) => {
    const now = new Date();
    const entries = await JournalEntry.find({ userId: req.user._id, revealAt: { $ne: null } })
      .select("_id content mood title tags themes media isKeepsake createdAt revealAt")
      .sort({ revealAt: 1 });

    const waiting = [];
    const ready = [];
    for (const e of entries) {
      if (new Date(e.revealAt) > now) {
        waiting.push({ _id: e._id, mood: e.mood, createdAt: e.createdAt, revealAt: e.revealAt });
      } else {
        ready.push({
          _id: e._id,
          title: e.title,
          content: e.content,
          mood: e.mood,
          tags: e.tags,
          themes: e.themes,
          media: e.media || [],
          isKeepsake: e.isKeepsake,
          createdAt: e.createdAt,
          revealAt: e.revealAt,
        });
      }
    }

    // One shared "now" baseline for every ready capsule in this response
    // (not one query per capsule) -- ordinary recent writing, explicitly
    // excluding every time-capsule entry (including already-opened ones),
    // since a capsule's mood/themes reflect the day it was sealed, not
    // organic "how have I been lately" data.
    let thenVsNowById = new Map();
    if (ready.length) {
      const recentPool = await JournalEntry.find({
        userId: req.user._id,
        revealAt: null,
      })
        .select("mood themes createdAt")
        .sort({ createdAt: -1 })
        .limit(10);
      for (const e of ready) {
        thenVsNowById.set(String(e._id), buildThenVsNow(e, recentPool));
      }
    }

    res.json({
      waiting,
      ready: ready.map((e) => ({ ...e, thenVsNow: thenVsNowById.get(String(e._id)) || null })),
    });
  }),
);

// Single full-entry lookup by id -- backs Dashboard's "click a recent entry
// to read it" modal (see client/src/components/EntryModal.jsx), which only
// ever has the 110-character excerpt from /dashboard/summary until it needs
// the real thing. Registered after every literal GET route above (/search,
// /recent, /entries, /tags, /by-date, /on-this-day, /capsules) -- Express
// matches routes in registration order, and a param route like "/:id"
// placed earlier would shadow those literal paths (a request to /search
// would match here first, with id="search").
router.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ code: "INVALID_ID", message: "Not a valid entry id." });
    }
    // Scoped to req.user._id in the query itself (not checked after the
    // fact) so one user can never fetch another user's entry by guessing or
    // incrementing an id -- a mismatched id/userId pair just looks identical
    // to a nonexistent entry.
    const entry = await JournalEntry.findOne(
      visibleFilter({ _id: req.params.id, userId: req.user._id }),
    ).select("_id content mood title tags media isKeepsake createdAt");
    if (!entry) return res.status(404).json({ code: "NOT_FOUND", message: "Entry not found." });
    res.json({ entry });
  }),
);

// Editing an already-saved entry -- previously there was no way to fix a
// typo, correct a misjudged mood, or retag an entry after the fact anywhere
// in the app; content str could only ever be created, never changed. Scoped
// to the caller's own entry via the query itself (same pattern as GET /:id
// above), so a mismatched id/userId pair looks identical to a nonexistent
// entry rather than leaking whether some other user's id exists.
router.patch(
  "/:id",
  requireAuth,
  validateRequest(updateJournalSchema),
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ code: "INVALID_ID", message: "Not a valid entry id." });
    }
    // visibleFilter here means a sealed, not-yet-due time capsule 404s on
    // edit just like it does everywhere else -- without it, this route would
    // both let someone silently tamper with a capsule before its reveal date
    // AND leak the capsule's real content back in the `res.json({ entry })`
    // response below, defeating the "even the sender can't peek early"
    // guarantee via a completely different door than the read routes.
    const entry = await JournalEntry.findOne(visibleFilter({ _id: req.params.id, userId: req.user._id }));
    if (!entry) return res.status(404).json({ code: "NOT_FOUND", message: "Entry not found." });

    const { content, mood, title, tags, isKeepsake, media } = req.validated.body;

    // themes/embedding only get recomputed when content actually changed --
    // both are pure derivatives of it (see extractThemes/embedJournalEntry),
    // so re-running them on a request that only touched e.g. mood would be
    // wasted work (and, for the embedding call, a pointless network round
    // trip to Ollama/the embedding provider).
    let contentChanged = false;
    if (content !== undefined) {
      const trimmed = content.trim();
      if (trimmed !== entry.content) {
        entry.content = trimmed;
        entry.themes = extractThemes(trimmed);
        contentChanged = true;
      }
    }
    if (title !== undefined) entry.title = title;
    if (mood !== undefined) entry.mood = mood;
    if (tags !== undefined) entry.tags = tags;
    if (isKeepsake !== undefined) entry.isKeepsake = isKeepsake;
    if (media !== undefined) entry.media = media;

    await entry.save();

    if (contentChanged) {
      // Fire-and-forget, same as quick-entry's create path below -- the
      // response above already reflects the saved edit, so a slow/
      // unavailable embedding call never adds latency to editing or blocks
      // it on a feature that's a pure enhancement.
      embedJournalEntry(entry).catch((error) => {
        logError("Failed to re-embed edited journal entry", {
          entryId: String(entry._id),
          error: error?.message || String(error),
        });
      });
    }

    res.json({ entry });
  }),
);

// Scoped to the caller's own entry the same way every other id-based route
// in this file is -- findOneAndDelete's filter (not a separate
// find-then-check-ownership-then-delete) means there's no window where an
// existence check and the delete itself could disagree about which entry is
// being touched.
router.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ code: "INVALID_ID", message: "Not a valid entry id." });
    }
    const entry = await JournalEntry.findOneAndDelete({ _id: req.params.id, userId: req.user._id });
    if (!entry) return res.status(404).json({ code: "NOT_FOUND", message: "Entry not found." });
    res.json({ ok: true });
  }),
);

router.post(
  "/quick-entry",
  requireAuth,
  validateRequest(quickJournalSchema),
  asyncHandler(async (req, res) => {
    // Previously this route never set `themes` at all, so recurringThemes on
    // the Retrospect page could never be non-empty for any entry created
    // through the real app (only server/src/seed.js's demo data ever
    // populated it). This computes real, deterministic keywords from the
    // entry's own content -- no AI call, no new dependency.
    //
    // revealAt is re-validated here, not just trusted from the client's own
    // "must be a future date" input constraint -- only actually stored if
    // it's still strictly in the future by the time this request lands,
    // otherwise this would just be a normal entry (a "time capsule" set for
    // the past makes no sense).
    const revealAt =
      req.validated.body.revealAt && new Date(req.validated.body.revealAt) > new Date()
        ? new Date(req.validated.body.revealAt)
        : null;
    const entry = await JournalEntry.create({
      userId: req.user._id,
      content: req.validated.body.content,
      mood: req.validated.body.mood,
      title: req.validated.body.title || "",
      tags: req.validated.body.tags || [],
      media: req.validated.body.media || [],
      themes: extractThemes(req.validated.body.content),
      isKeepsake: req.validated.body.isKeepsake === true,
      revealAt,
    });
    // Fire-and-forget: the entry is already saved and responded with above,
    // so a slow/unavailable Ollama embedding call never adds latency to
    // journal saving or blocks it on a feature that's a pure enhancement.
    embedJournalEntry(entry).catch((error) => {
      logError("Failed to embed new journal entry", {
        entryId: String(entry._id),
        error: error?.message || String(error),
      });
    });
    res.status(201).json(entry);
  }),
);

// Backfill route, scoped to the caller's own entries only. extractThemes's
// STOPWORDS list has grown since entries in this account were first written
// (it was missing common filler words like "actually"/"instead"/"like",
// which then won the per-entry top-3 over real topics), and `themes` is only
// ever computed once at write time -- older entries keep serving whatever
// extractThemes said back then until something recomputes them. Idempotent
// and safe to call repeatedly; only touches entries whose recomputed value
// actually differs from what's stored.
router.post(
  "/recompute-themes",
  requireAuth,
  asyncHandler(async (req, res) => {
    // visibleFilter here for the same reason PATCH /:id above uses it: a
    // sealed, not-yet-due time capsule shouldn't be read and re-saved by
    // this route either. This never returned content or themes to the
    // caller, so there was no direct leak, but it did quietly touch a
    // capsule's stored document (recomputing themes from its decrypted
    // content) before its reveal date -- the same class of "tampering with
    // a sealed capsule" this app's other routes explicitly guard against.
    const entries = await JournalEntry.find(visibleFilter({ userId: req.user._id }));
    let changed = 0;
    for (const entry of entries) {
      const next = extractThemes(entry.content);
      const prev = Array.isArray(entry.themes) ? entry.themes : [];
      const same = prev.length === next.length && prev.every((t, i) => t === next[i]);
      if (!same) {
        entry.themes = next;
        await entry.save();
        changed += 1;
      }
    }
    res.json({ scanned: entries.length, changed });
  }),
);

export default router;


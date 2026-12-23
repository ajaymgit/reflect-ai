import { Router } from "express";
import Habit from "../../models/Habit.js";
import HabitLog from "../../models/HabitLog.js";
import HealthData from "../../models/HealthData.js";
import JournalEntry from "../../models/JournalEntry.js";
import { requireAuth } from "../../shared/middleware/auth.js";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { computeHealthMoodCorrelations } from "../../shared/utils/correlation.js";
import { isGenericThemeWord } from "../../shared/utils/extractThemes.js";
import { visibleJournalFilter } from "../../shared/utils/visibleJournal.js";

const router = Router();

// Same score mapping used by Retrospect's chart/correlation util -- kept as
// a local duplicate (not imported) for the same reason chat/service.js and
// retrospect/service.js duplicate their own Ollama config: this module
// evolves independently of correlation.js's own MOOD_SCORE, and a shared
// mutable import would silently couple them.
const MOOD_SCORE = { happy: 5, calm: 4, reflective: 3, sad: 2, stressed: 1, angry: 0 };

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

function dayKey(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function countWords(text) {
  return String(text || "").trim().split(/\s+/).filter(Boolean).length;
}

function makeExcerpt(text, maxLen = 170) {
  const clean = String(text || "").replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(" ");
  return `${(lastSpace > maxLen * 0.6 ? sliced.slice(0, lastSpace) : sliced).trim()}…`;
}

function timeOfDayBucket(date) {
  const hour = new Date(date).getHours();
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 21) return "Evening";
  return "Late night";
}

function dominantMood(entryList) {
  const counts = {};
  for (const e of entryList) {
    if (e.mood) counts[e.mood] = (counts[e.mood] || 0) + 1;
  }
  return Object.entries(counts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

// A "wrapped"-style retrospective built entirely from data this app already
// has (journal entries, health readings, habit logs) -- no new data
// collection, no AI call required for the core numbers (the one AI-adjacent
// piece, the health correlation highlight, reuses the same real
// Pearson-correlation util the Health/Retrospect pages already use, not a
// fresh LLM guess). Looks back 365 days from today; `hasData:false` lets
// the client show an honest empty state instead of a page full of zeroes
// for a brand-new account.
router.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const userId = req.user._id;
    const now = new Date();
    const yearAgo = new Date(now);
    yearAgo.setFullYear(yearAgo.getFullYear() - 1);

    // visibleJournalFilter excludes time-capsule entries not yet due -- without
    // it, a sealed capsule's content/mood would be folded into this year's
    // aggregate stats (mood counts, word totals, streaks, correlation
    // highlight) and `memberSince` could even resolve to a still-sealed
    // capsule's date, all before its reveal date.
    // Deliberately NOT run through visibleJournalFilter -- a sealed capsule's
    // content/mood must stay hidden until its reveal date, but the fact that
    // one exists is not a secret (the Journal page's own capsules sidebar
    // already tells the sender "you have N sealed"). Counting them here (no
    // .select, so nothing but the _id needed for a count actually loads)
    // just ties that same fact into the year's overall story instead of
    // leaving Time Capsule as the one feature with zero presence anywhere
    // outside the Journal page it was created on.
    const [entries, healthRows, firstEverEntry, capsulesSealed, habits, habitLogs] = await Promise.all([
      JournalEntry.find(visibleJournalFilter({ userId, createdAt: { $gte: yearAgo } })).sort({ createdAt: 1 }),
      HealthData.find({ userId, date: { $gte: yearAgo } }).sort({ date: 1 }),
      JournalEntry.findOne(visibleJournalFilter({ userId })).sort({ createdAt: 1 }).select("createdAt"),
      JournalEntry.countDocuments({ userId, createdAt: { $gte: yearAgo }, revealAt: { $ne: null } }),
      Habit.find({ userId }),
      HabitLog.find({ userId, date: { $gte: yearAgo } }),
    ]);

    if (entries.length === 0) {
      return res.json({ hasData: false });
    }

    const moodCounts = {};
    let totalWords = 0;
    const themeCounts = new Map();
    const uniqueDays = new Set();
    const monthlyScores = new Map();
    const timeOfDayCounts = {};
    const weekdayCounts = {};
    let longestEntry = null;
    let longestEntryWords = 0;
    const keepsakeEntries = [];

    for (const entry of entries) {
      moodCounts[entry.mood] = (moodCounts[entry.mood] || 0) + 1;
      const words = countWords(entry.content);
      totalWords += words;

      if (words > longestEntryWords) {
        longestEntryWords = words;
        longestEntry = entry;
      }
      if (entry.isKeepsake) {
        keepsakeEntries.push(entry);
      }

      const tod = timeOfDayBucket(entry.createdAt);
      timeOfDayCounts[tod] = (timeOfDayCounts[tod] || 0) + 1;

      const weekday = WEEKDAY_NAMES[new Date(entry.createdAt).getDay()];
      weekdayCounts[weekday] = (weekdayCounts[weekday] || 0) + 1;

      for (const rawTheme of entry.themes || []) {
        const theme = String(rawTheme || "").trim().toLowerCase();
        if (!theme || isGenericThemeWord(theme)) continue;
        themeCounts.set(theme, (themeCounts.get(theme) || 0) + 1);
      }
      const key = dayKey(entry.createdAt);
      uniqueDays.add(key);

      const monthKey = key.slice(0, 7);
      const score = MOOD_SCORE[entry.mood] ?? 3;
      const bucket = monthlyScores.get(monthKey) || { sum: 0, count: 0 };
      bucket.sum += score;
      bucket.count += 1;
      monthlyScores.set(monthKey, bucket);
    }

    const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const topThemes = Array.from(themeCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5)
      .map(([theme, count]) => ({ theme, count }));

    // Longest run of consecutive journaled days -- distinct from the
    // dashboard's "current streak" (which only ever counts backward from
    // today); this is the best run at any point across the whole window,
    // the actual "wrapped"-style highlight worth celebrating.
    const sortedDays = Array.from(uniqueDays).sort();
    let longestStreak = 0;
    let currentRun = 0;
    let prevDate = null;
    for (const key of sortedDays) {
      const d = new Date(`${key}T00:00:00`);
      currentRun = prevDate && Math.round((d - prevDate) / 86400000) === 1 ? currentRun + 1 : 1;
      longestStreak = Math.max(longestStreak, currentRun);
      prevDate = d;
    }

    const monthNames = [
      "January", "February", "March", "April", "May", "June",
      "July", "August", "September", "October", "November", "December",
    ];
    function labelMonth(monthKey) {
      if (!monthKey) return null;
      const [y, m] = monthKey.split("-").map(Number);
      return `${monthNames[m - 1]} ${y}`;
    }
    const monthlyAvgs = Array.from(monthlyScores.entries())
      // A single-entry month swinging the "best/hardest month" title off one
      // data point would be misleading -- require at least 3 entries logged
      // that month before it's eligible.
      .filter(([, v]) => v.count >= 3)
      .map(([month, v]) => ({ month, avg: v.sum / v.count, count: v.count }));
    const bestMonth = monthlyAvgs.length ? monthlyAvgs.slice().sort((a, b) => b.avg - a.avg)[0] : null;
    const hardestMonth = monthlyAvgs.length ? monthlyAvgs.slice().sort((a, b) => a.avg - b.avg)[0] : null;

    // monthlyAvgs above was already being computed for bestMonth/hardestMonth
    // and then discarded -- only the two extremes ever reached the client.
    // Re-derived here (from monthlyScores directly, not monthlyAvgs, so
    // lower-count months still show up as a real but low-confidence point
    // instead of a gap) as a full chronological trajectory so the client can
    // draw a "shape of the year" chart, not just its peak and trough.
    // monthlyScores is a Map built while iterating `entries` in ascending
    // createdAt order, so insertion order already IS chronological order --
    // no separate sort needed.
    const monthlyMood = Array.from(monthlyScores.entries()).map(([month, v]) => ({
      month,
      shortLabel: monthNames[Number(month.slice(5, 7)) - 1].slice(0, 3),
      avg: v.sum / v.count,
      count: v.count,
      eligible: v.count >= 3,
    }));

    // Writing rhythm -- when the user naturally turns to the page, and how
    // deeply they write. Book pages uses the standard ~250 words/page figure.
    const topTimeEntry = Object.entries(timeOfDayCounts).sort((a, b) => b[1] - a[1])[0];
    const topWeekdayEntry = Object.entries(weekdayCounts).sort((a, b) => b[1] - a[1])[0];
    const writingRhythm = {
      avgWordsPerEntry: Math.round(totalWords / entries.length),
      bookPagesEquivalent: Math.max(1, Math.round(totalWords / 250)),
      favoriteTimeOfDay: topTimeEntry
        ? {
            label: topTimeEntry[0],
            count: topTimeEntry[1],
            pct: Math.round((topTimeEntry[1] / entries.length) * 100),
          }
        : null,
      favoriteWeekday: topWeekdayEntry
        ? {
            label: topWeekdayEntry[0],
            count: topWeekdayEntry[1],
          }
        : null,
    };

    // Emotional shift: compare first half vs second half of the year's entries
    // once there are enough data points (>= 6) to avoid noisy swings.
    let emotionalShift = null;
    if (entries.length >= 6) {
      const mid = Math.floor(entries.length / 2);
      const firstHalf = entries.slice(0, mid);
      const secondHalf = entries.slice(mid);
      const avgOf = (list) => list.reduce((s, e) => s + (MOOD_SCORE[e.mood] ?? 3), 0) / list.length;
      const firstHalfAvg = Number(avgOf(firstHalf).toFixed(2));
      const secondHalfAvg = Number(avgOf(secondHalf).toFixed(2));
      const delta = Number((secondHalfAvg - firstHalfAvg).toFixed(2));
      const direction = delta >= 0.3 ? "brighter" : delta <= -0.3 ? "heavier" : "steady";
      const summary =
        direction === "brighter"
          ? "The second half of your year felt noticeably lighter than the first."
          : direction === "heavier"
            ? "The second half of your year carried more weight than the first — and you kept showing up to write through it."
            : "Your emotional baseline stayed remarkably steady across the year.";
      emotionalShift = {
        firstHalfAvg,
        secondHalfAvg,
        delta,
        direction,
        firstHalfTopMood: dominantMood(firstHalf),
        secondHalfTopMood: dominantMood(secondHalf),
        summary,
      };
    }

    // Deepest reflection: the longest single entry of the year (>= 15 words so
    // a one-line test entry isn't elevated into a "deepest reflection").
    const deepestReflection =
      longestEntry && longestEntryWords >= 15
        ? {
            id: String(longestEntry._id),
            title: longestEntry.title || "",
            excerpt: makeExcerpt(longestEntry.content, 200),
            wordCount: longestEntryWords,
            mood: longestEntry.mood,
            createdAt: longestEntry.createdAt,
          }
        : null;

    // Moments the user explicitly marked as Keepsakes during the year.
    const keepsakes =
      keepsakeEntries.length > 0
        ? {
            count: keepsakeEntries.length,
            items: keepsakeEntries
              .slice(-3)
              .reverse()
              .map((entry) => ({
                id: String(entry._id),
                title: entry.title || "",
                excerpt: makeExcerpt(entry.content, 130),
                mood: entry.mood,
                createdAt: entry.createdAt,
              })),
          }
        : null;

    // Physical health highlights across the year (only when >= 3 days tracked).
    let bodySummary = null;
    if (healthRows.length >= 3) {
      let totalSteps = 0;
      let stepDays = 0;
      let mostActiveDay = null;
      let sleepSum = 0;
      let sleepDays = 0;
      let stressSum = 0;
      let stressDays = 0;
      let hrSum = 0;
      let hrDays = 0;

      for (const row of healthRows) {
        if (Number.isFinite(row.steps) && row.steps > 0) {
          totalSteps += row.steps;
          stepDays += 1;
          if (!mostActiveDay || row.steps > mostActiveDay.steps) {
            mostActiveDay = { date: row.date, steps: Math.round(row.steps) };
          }
        }
        if (Number.isFinite(row.sleepHours) && row.sleepHours > 0) {
          sleepSum += row.sleepHours;
          sleepDays += 1;
        }
        if (Number.isFinite(row.stressScore) && row.stressScore >= 0) {
          stressSum += row.stressScore;
          stressDays += 1;
        }
        if (Number.isFinite(row.restingHeartRate) && row.restingHeartRate > 0) {
          hrSum += row.restingHeartRate;
          hrDays += 1;
        }
      }

      if (stepDays > 0 || sleepDays > 0 || stressDays > 0) {
        bodySummary = {
          daysTracked: healthRows.length,
          totalSteps: stepDays > 0 ? Math.round(totalSteps) : null,
          approxKm: stepDays > 0 ? Math.round(totalSteps * 0.00076) : null,
          avgSleepHours: sleepDays > 0 ? Number((sleepSum / sleepDays).toFixed(1)) : null,
          avgStressScore: stressDays > 0 ? Math.round(stressSum / stressDays) : null,
          avgRestingHeartRate: hrDays > 0 ? Math.round(hrSum / hrDays) : null,
          mostActiveDay,
        };
      }
    }

    // Habit consistency over the past year (only when real check-ins exist).
    let habitSummary = null;
    if (habitLogs.length > 0) {
      const habitById = new Map(habits.map((h) => [String(h._id), h]));
      const countsByHabit = new Map();
      for (const log of habitLogs) {
        const hid = String(log.habitId);
        countsByHabit.set(hid, (countsByHabit.get(hid) || 0) + 1);
      }
      const ranked = Array.from(countsByHabit.entries())
        .map(([hid, count]) => ({ name: habitById.get(hid)?.name || null, count }))
        .filter((item) => item.name)
        .sort((a, b) => b.count - a.count);

      habitSummary = {
        totalCheckIns: habitLogs.length,
        activeHabitsCount: countsByHabit.size,
        topHabit: ranked[0] || null,
      };
    }

    let correlationHighlight = null;
    try {
      const correlations = computeHealthMoodCorrelations({ healthRows, journalRows: entries });
      correlationHighlight = correlations?.description || null;
    } catch {
      correlationHighlight = null;
    }

    res.json({
      hasData: true,
      memberSince: firstEverEntry?.createdAt || entries[0].createdAt,
      totalEntries: entries.length,
      daysJournaled: uniqueDays.size,
      totalWords,
      longestStreak,
      topMood,
      moodCounts,
      topThemes,
      bestMonth: bestMonth ? { label: labelMonth(bestMonth.month), avg: bestMonth.avg, count: bestMonth.count } : null,
      hardestMonth: hardestMonth
        ? { label: labelMonth(hardestMonth.month), avg: hardestMonth.avg, count: hardestMonth.count }
        : null,
      monthlyMood,
      capsulesSealed,
      writingRhythm,
      emotionalShift,
      deepestReflection,
      keepsakes,
      bodySummary,
      habitSummary,
      correlationHighlight,
    });
  }),
);

export default router;

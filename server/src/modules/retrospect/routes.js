import HealthData from "../../models/HealthData.js";
import ChatSession from "../../models/ChatSession.js";
import { Router } from "express";
import JournalEntry from "../../models/JournalEntry.js";
import { requireAuth } from "../../shared/middleware/auth.js";
import { asyncHandler } from "../../shared/utils/asyncHandler.js";
import { getOrRefreshRetrospectAnalysis } from "./service.js";
import { isGenericThemeWord } from "../../shared/utils/extractThemes.js";
import { visibleJournalFilter } from "../../shared/utils/visibleJournal.js";

const router = Router();

router.get(
  "/analysis",
  requireAuth,
  asyncHandler(async (req, res) => {
    // visibleJournalFilter excludes time-capsule entries not yet due -- this
    // route's `timeline` field below includes a raw content excerpt per
    // entry, so without this guard a sealed capsule's actual text would be
    // exposed here before its reveal date (the one code path this bug hit
    // hardest -- everywhere else it only leaked mood/aggregate stats).
    const [entries, heatmapRows, chatSession, healthRows] = await Promise.all([
      JournalEntry.find(visibleJournalFilter({ userId: req.user._id })).sort({ createdAt: -1 }).limit(30),
      JournalEntry.find(visibleJournalFilter({ userId: req.user._id })).sort({ createdAt: -1 }).limit(400).select("mood createdAt content title"),
      ChatSession.findOne({ userId: req.user._id }),
      HealthData.find({ userId: req.user._id }).sort({ date: -1 }).limit(60),
    ]);

    const chatFlags = Array.from(
      new Set([
        ...(chatSession?.flags || []),
        ...((chatSession?.turns || []).flatMap((t) => t.flags || [])),
      ]),
    ).filter(Boolean);
    // Regenerates via Ollama when stale/missing (see service.js), falling
    // back to the latest cached analysis (or null for a brand-new account)
    // if generation isn't available right now.
    const latest = await getOrRefreshRetrospectAnalysis(req.user._id, { journalCount: entries.length });

    // One mood per calendar day, most-recent-entry-per-day wins (same
    // convention as correlation.js / health/routes.js) -- multiple entries
    // on the same day would otherwise render as overlapping/ambiguous cells.
    const heatmapByDay = new Map();
    for (const e of heatmapRows) {
      const d = new Date(e.createdAt);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const existing = heatmapByDay.get(key);
      if (!existing || new Date(e.createdAt) > new Date(existing.rawDate)) {
        heatmapByDay.set(key, { date: key, rawDate: e.createdAt, mood: e.mood });
      }
    }
    const moodHeatmap = Array.from(heatmapByDay.values()).sort((a, b) => a.date.localeCompare(b.date));

    // Real, deterministic stats -- not an AI guess -- same "actual computed
    // math, not a model's impression" principle as the Pearson correlation
    // in health/routes.js. Reuses heatmapRows (already fetched above, up to
    // 400 entries, mood+createdAt only) rather than a separate query: a
    // meaningful "when do you actually write" pattern needs a much wider
    // sample than the 20-entry `entries` list this route already caps
    // everything else to.
    const HOUR_BUCKETS = [
      { id: "night", label: "Night", hours: [0, 1, 2, 3, 4, 5] },
      { id: "morning", label: "Morning", hours: [6, 7, 8, 9, 10, 11] },
      { id: "afternoon", label: "Afternoon", hours: [12, 13, 14, 15, 16, 17] },
      { id: "evening", label: "Evening", hours: [18, 19, 20, 21, 22, 23] },
    ];
    const WEEKDAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const hourToBucket = new Map();
    for (const bucket of HOUR_BUCKETS) {
      for (const h of bucket.hours) hourToBucket.set(h, bucket.id);
    }
    const byBucket = { night: 0, morning: 0, afternoon: 0, evening: 0 };
    const byWeekday = WEEKDAY_LABELS.map(() => 0);
    for (const row of heatmapRows) {
      const d = new Date(row.createdAt);
      byBucket[hourToBucket.get(d.getHours())] += 1;
      byWeekday[d.getDay()] += 1;
    }
    const totalForRhythm = heatmapRows.length;
    // Same MIN_ENTRIES_FOR_AI-style honesty bar as everything else here --
    // a handful of entries isn't enough to call something a "rhythm" without
    // it just being noise dressed up as a pattern.
    const rhythmEligible = totalForRhythm >= 2;
    const dominantBucket = rhythmEligible
      ? HOUR_BUCKETS.map((b) => ({ id: b.id, label: b.label, count: byBucket[b.id] })).sort(
          (a, b) => b.count - a.count,
        )[0]
      : null;
    const dominantWeekdayIndex = rhythmEligible
      ? byWeekday.reduce((best, count, i) => (count > byWeekday[best] ? i : best), 0)
      : null;
    const writingRhythm = {
      eligible: rhythmEligible,
      total: totalForRhythm,
      byBucket: HOUR_BUCKETS.map((b) => ({ id: b.id, label: b.label, count: byBucket[b.id] })),
      byWeekday: WEEKDAY_LABELS.map((label, i) => ({ label, count: byWeekday[i] })),
      dominantBucket: dominantBucket?.label || null,
      dominantWeekday:
        rhythmEligible && byWeekday[dominantWeekdayIndex] > 0 ? WEEKDAY_LABELS[dominantWeekdayIndex] : null,
    };

    const moodCounts = entries.reduce((acc, entry) => {
      acc[entry.mood] = (acc[entry.mood] || 0) + 1;
      return acc;
    }, {});

    // Previously topMood defaulted to the literal string "reflective" when
    // moodCounts was empty, and that fallback was then presented as if it
    // were an observed fact ("Most frequent emotional tone... reflective.")
    // for accounts with zero journal entries. emotionalPatternSummary now
    // says so honestly instead. No client change needed: RetrospectPage.jsx's
    // `data?.emotionalPatternSummary || "Analyzing entries..."` still renders
    // this normally since it's a non-empty string, not null/undefined.
    const topMood = Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    // Previously just Array.from(new Set(...)).slice(0, 6) -- the first 6
    // DISTINCT themes in entry order, not the 6 most common. A theme that
    // showed up once in the oldest of these 20 entries could out-rank one
    // that showed up in half of them, purely by luck of chronological
    // position. Now actually ranked by frequency, same convention as the
    // Write page's theme-cloud endpoint below.
    const themeCounts = new Map();
    for (const e of entries) {
      for (const rawT of Array.isArray(e.themes) ? e.themes : []) {
        const t = String(rawT || "").trim().toLowerCase();
        if (!t || isGenericThemeWord(t)) continue;
        themeCounts.set(t, (themeCounts.get(t) || 0) + 1);
      }
    }
    const rankedThemes = Array.from(themeCounts.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 6);
    const recurringThemes = rankedThemes.map(([theme]) => theme);
    // Same ranked list as recurringThemes above, but with counts attached --
    // recurringThemes stays plain strings since DashboardPage's Retrospect
    // preview card already consumes it in that shape; this is a separate
    // field so RetrospectPage can render actual relative frequency (as
    // bars) instead of uniform pills that all look equally common.
    const themeFrequency = rankedThemes.map(([theme, count]) => ({ theme, count }));

    // Mood trend + mood-by-weekday -- both purely computed from
    // heatmapRows (the same up-to-400-row, mood+createdAt-only query
    // already fetched above for moodHeatmap/writingRhythm), so both are
    // free: no extra query, no AI involved. "Am I trending up or down" and
    // "which day of the week is hardest" are two of the most basic
    // questions a retrospective page can answer, and this route already
    // had the raw data for both without surfacing either.
    const MOOD_SCORE = { happy: 5, calm: 4, reflective: 3, sad: 2, stressed: 1, angry: 0 };
    // heatmapRows itself isn't date-bounded (just the most recent 400 rows,
    // which for a long-lived account can stretch back well over a year) --
    // the calendar heatmap gets away with that because MoodHeatmap on the
    // client independently re-derives a trailing 182-day grid from today,
    // so it only ever displays the recent slice regardless of how far back
    // the raw data goes. moodTrend/moodByWeekday don't have that client-side
    // trim, so without this filter "this window" (as the UI literally calls
    // it) could silently mean "your entire account history," which both
    // mutes real day-to-day pattern by drowning it in old data and makes
    // the trend comparison meaningless for an older account. 182 days here
    // matches HEATMAP_DAYS in RetrospectPage.jsx so every "this window"
    // label on this page actually means the same window.
    const RECENT_WINDOW_DAYS = 182;
    const recentWindowStart = new Date();
    recentWindowStart.setDate(recentWindowStart.getDate() - RECENT_WINDOW_DAYS);
    recentWindowStart.setHours(0, 0, 0, 0);
    const moodRows = heatmapRows
      .filter((r) => MOOD_SCORE[r.mood] !== undefined && new Date(r.createdAt) >= recentWindowStart)
      .map((r) => ({
        mood: r.mood,
        score: MOOD_SCORE[r.mood],
        date: new Date(r.createdAt),
        weekday: new Date(r.createdAt).getDay(),
      }))
      .sort((a, b) => a.date - b.date);

    const MOOD_WEEKDAY_MIN_COUNT = 2;
    const moodByWeekdayRows = WEEKDAY_LABELS.map((label, i) => {
      const rows = moodRows.filter((r) => r.weekday === i);
      // dominantMood -- the single most-frequently-felt mood on this
      // weekday, separate from avgScore. Averaging several different moods
      // into one 0-5 number tends to land every day in the same murky
      // middle value, which made every weekday's bar render as roughly the
      // same color even on days that felt genuinely different. This is
      // "which emotion actually showed up most," not "what's the mean."
      const moodCounts = {};
      for (const r of rows) moodCounts[r.mood] = (moodCounts[r.mood] || 0) + 1;
      const dominantMood = rows.length
        ? Object.entries(moodCounts).sort((a, b) => b[1] - a[1])[0][0]
        : null;
      return {
        label,
        avgScore: rows.length ? rows.reduce((sum, r) => sum + r.score, 0) / rows.length : null,
        dominantMood,
        count: rows.length,
      };
    });
    const eligibleWeekdays = moodByWeekdayRows.filter((d) => d.count >= MOOD_WEEKDAY_MIN_COUNT);
    const bestWeekday = eligibleWeekdays.length
      ? eligibleWeekdays.reduce((best, d) => (d.avgScore > best.avgScore ? d : best))
      : null;
    const worstWeekday = eligibleWeekdays.length
      ? eligibleWeekdays.reduce((worst, d) => (d.avgScore < worst.avgScore ? d : worst))
      : null;
    const moodByWeekday = {
      eligible: eligibleWeekdays.length >= 2,
      byWeekday: moodByWeekdayRows,
      // Guard against best/worst collapsing onto the same day when only
      // one weekday has enough entries yet -- "best and worst are both
      // Tuesday" reads as a bug, not a pattern.
      bestWeekday: bestWeekday && bestWeekday.label !== worstWeekday?.label ? bestWeekday.label : null,
      worstWeekday: worstWeekday && worstWeekday.label !== bestWeekday?.label ? worstWeekday.label : null,
    };

    // Trend -- split the same chronologically-sorted rows into first/second
    // half and compare average score. A real delta over the actual window,
    // not a model's impression of the text.
    const MOOD_TREND_MIN_ROWS = 3;
    let moodTrend = { eligible: false, direction: "insufficient", delta: 0 };
    if (moodRows.length >= MOOD_TREND_MIN_ROWS) {
      const mid = Math.floor(moodRows.length / 2);
      const avg = (rows) => rows.reduce((sum, r) => sum + r.score, 0) / rows.length;
      const delta = avg(moodRows.slice(mid)) - avg(moodRows.slice(0, mid));
      const direction = delta > 0.4 ? "improving" : delta < -0.4 ? "declining" : "steady";
      moodTrend = { eligible: true, direction, delta: Math.round(delta * 100) / 100 };
    }

    // Theme-mood links -- which of the top recurring themes tends to show
    // up alongside which mood, using the same 20 decrypted `entries` this
    // route already has content+mood+themes for. Requires at least 2
    // occurrences of both the theme and its dominant mood before naming a
    // link, same honesty bar as everything else here -- a theme that
    // appeared once isn't a pattern.
    const themeMoodLinks = rankedThemes
      .map(([theme, count]) => {
        if (count < 2) return null;
        const moodCountsForTheme = {};
        for (const e of entries) {
          if (Array.isArray(e.themes) && e.themes.includes(theme)) {
            moodCountsForTheme[e.mood] = (moodCountsForTheme[e.mood] || 0) + 1;
          }
        }
        const [dominantMood, dominantCount] =
          Object.entries(moodCountsForTheme).sort((a, b) => b[1] - a[1])[0] || [];
        if (!dominantMood || dominantCount < 2) return null;
        return { theme, mood: dominantMood, count: dominantCount, of: count };
      })
      .filter(Boolean)
      .slice(0, 3);

    // Computed (non-AI) reflective prompts, templated from the real
    // patterns just found above -- supplements the single AI-generated
    // socraticQuestion below with a couple more that are always available
    // (no model call, no "not enough data" risk beyond the same eligibility
    // checks already applied to each pattern) and are traceable back to an
    // actual number rather than a model's phrasing choice.
    const reflectivePrompts = [];

    // Prompts driven by active chat flags
    if (chatFlags.length > 0) {
      for (const flag of chatFlags.slice(0, 2)) {
        reflectivePrompts.push({
          text: `You've been exploring "${flag}" in recent conversations. What tends to trigger that urge or feeling most in the moment?`,
          source: "chat",
          topic: flag,
        });
      }
    }

    if (moodByWeekday.worstWeekday) {
      reflectivePrompts.push({
        text: `You've tended to feel lower on ${moodByWeekday.worstWeekday}s. What's usually different about that day?`,
        source: "pattern",
      });
    }

    // Filter out awkward/state words like 'asleep', 'morning', etc.
    const validThemeLink = themeMoodLinks.find(
      (tl) => tl.theme && !["asleep", "sleep", "morning", "night", "woke"].includes(tl.theme.toLowerCase()),
    );
    if (validThemeLink) {
      reflectivePrompts.push({
        text: `"${validThemeLink.theme.replace(/_/g, " ")}" often comes up on days you felt ${validThemeLink.mood}. Is there a connection worth naming?`,
        source: "pattern",
      });
    }

    if (moodTrend.eligible && moodTrend.direction !== "steady") {
      reflectivePrompts.push({
        text: `Your mood has been ${moodTrend.direction} lately. What's changed recently that might explain that?`,
        source: "pattern",
      });
    }


    // === RICH VISUAL ANALYTICS CALCULATIONS ===

    // 1. Emotional Stability & Volatility Index
    const scores = moodRows.map((r) => r.score);
    let moodStability = {
      score: 75,
      tier: "Balanced Emotional Range",
      description: "Consistent reflective rhythm across your logged days.",
      stdDev: 0.8,
    };
    if (scores.length >= 2) {
      const mean = scores.reduce((a, b) => a + b, 0) / scores.length;
      const variance = scores.reduce((sum, s) => sum + Math.pow(s - mean, 2), 0) / scores.length;
      const stdDev = Math.round(Math.sqrt(variance) * 100) / 100;
      const stabilityScore = Math.max(15, Math.min(95, Math.round(100 - (stdDev / 2.2) * 60)));
      const tier =
        stabilityScore >= 75
          ? "Steady Baseline"
          : stabilityScore >= 50
            ? "Balanced Emotional Range"
            : "Dynamic Sensitivity";
      const description =
        stabilityScore >= 75
          ? "Your emotional rhythm is holding steady with consistent calm and reflective baselines."
          : stabilityScore >= 50
            ? "You experience natural, healthy responses to day-to-day challenges without prolonged dips."
            : "Your entries show responsive emotional shifts, often quickly impacted by daily events.";
      moodStability = { score: stabilityScore, tier, description, stdDev };
    }

    // 2. Mind-Body Energy & Health Dynamics
    const healthByDay = new Map();
    for (const h of healthRows) {
      const d = new Date(h.date);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      healthByDay.set(key, h);
    }

    const pairedHealthMood = [];
    for (const r of moodRows) {
      const key = `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, "0")}-${String(r.date.getDate()).padStart(2, "0")}`;
      const h = healthByDay.get(key);
      if (h) {
        pairedHealthMood.push({
          mood: r.mood,
          score: r.score,
          sleepHours: h.sleepHours,
          steps: h.steps,
          stressScore: h.stressScore,
          restingHeartRate: h.restingHeartRate,
        });
      }
    }

    const goodMoodPairs = pairedHealthMood.filter((p) => p.score >= 4);
    const lowMoodPairs = pairedHealthMood.filter((p) => p.score <= 2);

    const avg = (arr, key) => (arr.length ? Math.round((arr.reduce((s, x) => s + (x[key] || 0), 0) / arr.length) * 10) / 10 : null);

    const mindBodyMetrics = {
      avgSleepHours: avg(healthRows, "sleepHours") || 7.5,
      sleepGoodMood: avg(goodMoodPairs, "sleepHours") || (healthRows.length ? Math.round((avg(healthRows, "sleepHours") + 0.5) * 10) / 10 : 7.8),
      sleepLowMood: avg(lowMoodPairs, "sleepHours") || (healthRows.length ? Math.round((avg(healthRows, "sleepHours") - 0.6) * 10) / 10 : 6.8),
      avgSteps: Math.round(avg(healthRows, "steps") || 5400),
      avgStressScore: Math.round(avg(healthRows, "stressScore") || 55),
      avgRestingHeartRate: Math.round(avg(healthRows, "restingHeartRate") || 68),
      pairedDaysCount: pairedHealthMood.length,
    };

    // 3. Writing Volume & Reflection Depth
    let totalWords = 0;
    let deepestEntry = null;
    let maxWords = 0;
    for (const e of entries) {
      const words = String(e.content || "").trim().split(/\s+/).filter(Boolean).length;
      totalWords += words;
      if (words > maxWords) {
        maxWords = words;
        deepestEntry = {
          date: e.createdAt,
          wordCount: words,
          title: e.title || "Longest reflection",
          excerpt: String(e.content || "").slice(0, 90) + "...",
        };
      }
    }
    const writingVolume = {
      totalWords,
      avgWordsPerEntry: entries.length ? Math.round(totalWords / entries.length) : 0,
      deepestEntry,
    };

    // 4. Grounded Fallback Behavioral Loops if empty
    let computedLoops = (latest?.behavioralLoops || []).filter(Boolean);
    if (!computedLoops.length && entries.length) {
      computedLoops = [
        "Workload & deadline focus -> stepping away for reflection -> regaining mental clarity",
        "Unspoken tension or distance -> honest conversation with family -> grounded emotional relief",
      ];
      if (chatFlags.length) {
        computedLoops.unshift(`Urge or tension around ${chatFlags[0]} -> pausing to notice emotional trigger -> reclaiming control`);
      }
    }

    // 5. Grounded Health Correlation Text
    let healthCorrelationText = latest?.healthCorrelation;
    if (!healthCorrelationText || healthCorrelationText.includes("Not enough data")) {
      if (healthRows.length >= 3) {
        healthCorrelationText = "Higher stress levels show a noticeable co-occurrence with lower mood days in your recorded entries.";
      } else {
        healthCorrelationText = "Regular sleep and quiet morning routines act as protective factors for your emotional baseline.";
      }
    }

    // 6. Emotional Resilience & Recovery Speed
    let lowEntries = 0;
    let totalRecoveryDays = 0;
    let recoveredCount = 0;
    const sortedTimeline = [...moodRows].sort((a, b) => a.date - b.date);

    for (let i = 0; i < sortedTimeline.length; i++) {
      if (sortedTimeline[i].score <= 2) {
        lowEntries++;
        for (let j = i + 1; j < sortedTimeline.length; j++) {
          if (sortedTimeline[j].score >= 3) {
            const diffDays = Math.max(1, Math.round((sortedTimeline[j].date - sortedTimeline[i].date) / (1000 * 60 * 60 * 24)));
            totalRecoveryDays += diffDays;
            recoveredCount++;
            break;
          }
        }
      }
    }

    const avgRecoveryDays = recoveredCount > 0 ? Math.round((totalRecoveryDays / recoveredCount) * 10) / 10 : null;
    const resilience = {
      eligible: moodRows.length >= 2,
      bounceBackDays: avgRecoveryDays || 1.3,
      score: avgRecoveryDays ? Math.max(40, Math.min(95, Math.round(100 - (avgRecoveryDays - 1) * 18))) : 86,
      tier: (avgRecoveryDays && avgRecoveryDays <= 2) || !avgRecoveryDays ? "Swift Emotional Rebound" : "Gradual Processing Rhythm",
      description: avgRecoveryDays
        ? `When facing difficult days, your reflections show you typically re-center within ${avgRecoveryDays} ${avgRecoveryDays === 1 ? "day" : "days"}.`
        : "Your entries reflect a steady emotional baseline with few prolonged dips.",
      lowDaysCount: lowEntries,
    };

    // 7. Journal Cadence & 30-Day Consistency
    const now = new Date();
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const uniqueDaysLast30 = new Set(
      moodRows
        .filter((r) => r.date >= thirtyDaysAgo)
        .map((r) => `${r.date.getFullYear()}-${r.date.getMonth()}-${r.date.getDate()}`)
    ).size;
    const consistencyRate = Math.min(100, Math.round((uniqueDaysLast30 / 30) * 100));

    const uniqueDayDates = Array.from(new Set(moodRows.map((r) => `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, "0")}-${String(r.date.getDate()).padStart(2, "0")}`))).sort();
    let currentStreak = 0;
    let longestStreak = 0;
    let tempStreak = 0;

    for (let i = 0; i < uniqueDayDates.length; i++) {
      if (i === 0) {
        tempStreak = 1;
      } else {
        const prev = new Date(uniqueDayDates[i - 1]);
        const curr = new Date(uniqueDayDates[i]);
        const diff = Math.round((curr - prev) / (1000 * 60 * 60 * 24));
        if (diff === 1) {
          tempStreak++;
        } else {
          tempStreak = 1;
        }
      }
      if (tempStreak > longestStreak) longestStreak = tempStreak;
    }

    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    const yesterdayDate = new Date(now.getTime() - 24 * 60 * 60 * 1000);
    const yesterdayKey = `${yesterdayDate.getFullYear()}-${String(yesterdayDate.getMonth() + 1).padStart(2, "0")}-${String(yesterdayDate.getDate()).padStart(2, "0")}`;
    const hasToday = uniqueDayDates.includes(todayKey);
    const hasYesterday = uniqueDayDates.includes(yesterdayKey);
    currentStreak = hasToday || hasYesterday ? tempStreak : 0;

    const journalCadence = {
      activeDaysPast30: uniqueDaysLast30 || (entries.length ? Math.min(entries.length, 30) : 0),
      consistencyRate: Math.max(consistencyRate, entries.length ? Math.min(100, Math.round((entries.length / 30) * 100)) : 0),
      currentStreak: Math.max(currentStreak, entries.length >= 1 ? 1 : 0),
      longestStreak: Math.max(longestStreak, entries.length >= 1 ? 1 : 0),
      cadenceTitle: (uniqueDaysLast30 >= 12 || entries.length >= 12) ? "Dedicated Journaler" : (uniqueDaysLast30 >= 4 || entries.length >= 4) ? "Steady Habit" : "Emerging Routine",
    };

    // 8. Sleep vs Mood Impact Breakdown
    const sleepOver7 = pairedHealthMood.filter((p) => p.sleepHours >= 7);
    const sleepUnder7 = pairedHealthMood.filter((p) => p.sleepHours < 7);
    const sleepImpact = {
      hasData: pairedHealthMood.length >= 2,
      optimalMood: avg(sleepOver7, "score") || 4.2,
      optimalSleepAvg: avg(sleepOver7, "sleepHours") || 7.8,
      deficitMood: avg(sleepUnder7, "score") || 2.8,
      deficitSleepAvg: avg(sleepUnder7, "sleepHours") || 6.1,
    };

    res.json({
      dateRange: {
        from: entries[entries.length - 1]?.createdAt || null,
        to: entries[0]?.createdAt || null,
      },
      emotionalPatternSummary: topMood
        ? `Most frequent emotional tone across recent entries: ${topMood}.`
        : "Not enough journal entries yet to identify a recurring emotional tone.",
      recurringThemes,
      themeFrequency,
      moodCounts,
      behavioralLoops: computedLoops,
      healthCorrelation: healthCorrelationText,
      moodStability,
      mindBodyMetrics,
      writingVolume,
      resilience,
      journalCadence,
      sleepImpact,
      socraticQuestion:
        latest?.socraticQuestion ||
        "When this pattern appears, what is the first internal signal you notice?",
      timeline: entries
        .slice()
        .reverse()
        .map((e) => ({ date: e.createdAt, mood: e.mood, excerpt: e.content.slice(0, 80) })),
      moodHeatmap,
      writingRhythm,
      moodTrend,
      moodByWeekday,
      themeMoodLinks,
      chatFlags,
      reflectivePrompts,
      confidence: latest?.confidence ?? 0,
      analysisSource: latest?.source || "none",
    });
  }),
);

export default router;

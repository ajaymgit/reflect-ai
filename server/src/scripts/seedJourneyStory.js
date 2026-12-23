// Seeds a full 6-month continuous, sequential mental health journey
// (July 1, 2026 - December 24, 2026) covering every ReflectAI data parameter:
//   - User account (dedicated `journey@reflectai.com`, or `--demo` to target DEMO_EMAIL)
//   - JournalEntry (158 sequential daily/near-daily entries loaded from ./journeyData/*.js,
//     averaging ~255 words each, encrypted at rest, with moods, tags, themes,
//     Keepsakes, and both revealed & sealed Time Capsules)
//   - HealthData (daily sleepHours, steps, restingHeartRate, stressScore aligned to the story arc,
//     July 1 - December 24, 2026)
//   - Habit & HabitLog (5 active + 1 archived recovery habits with valid UI icons/colors and logs
//     through December 24, 2026)
//   - ChatSession (6 grounded AI reflection turns with evidence, flags & learnedProfile)
//   - AuditLog (6 corresponding policy audit logs with encrypted detectedPatterns & generatedQuestion)
//   - RetrospectAnalysis (2 analyses capturing early struggle and December 24 recovery)
//
// Story: Aarav Nair, a 28-year-old software engineer in Bengaluru navigating
// post-layoff burnout, insomnia, depressive numbness, starting therapy with
// Dr. Meera Kulkarni, an autumn relapse around family expectations, and a slow,
// honest rebuilding of boundaries, sleep, and connection from July 1 to December 24, 2026.
//
// Run from server/:
//   node src/scripts/seedJourneyStory.js          (seeds journey@reflectai.com)
//   node src/scripts/seedJourneyStory.js --demo   (seeds env.DEMO_EMAIL)

import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import ChatSession from "../models/ChatSession.js";
import Habit from "../models/Habit.js";
import HabitLog from "../models/HabitLog.js";
import HealthData from "../models/HealthData.js";
import JournalEntry from "../models/JournalEntry.js";
import RetrospectAnalysis from "../models/RetrospectAnalysis.js";
import User from "../models/User.js";
import { env, policyConfig } from "../shared/config/env.js";
import { embedJournalEntry } from "../shared/services/embeddings.js";
import { extractThemes } from "../shared/utils/extractThemes.js";
import { augustEntries } from "./journeyData/august2026.js";
import { decemberEntries } from "./journeyData/december2026.js";
import { julyEntries } from "./journeyData/july2026.js";
import { novemberEntries } from "./journeyData/november2026.js";
import { octoberEntries } from "./journeyData/october2026.js";
import { septemberEntries } from "./journeyData/september2026.js";

const JOURNEY_EMAIL = "journey@reflectai.com";
const JOURNEY_PASSWORD = "Journey@123";
const JOURNEY_NAME = "Aarav Nair";

export const journeyEntries = [
  ...julyEntries,
  ...augustEntries,
  ...septemberEntries,
  ...octoberEntries,
  ...novemberEntries,
  ...decemberEntries,
];

export function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

// Deterministic PRNG (mulberry32) so re-running produces reproducible health data
function mulberry32(seed) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function estimateStressScore({ restingHeartRate, sleepHours }) {
  let score = 50;
  if (Number.isFinite(restingHeartRate)) score += (restingHeartRate - 62) * 1.1;
  if (Number.isFinite(sleepHours)) score += (7 - sleepHours) * 6;
  return Math.max(0, Math.min(100, Math.round(score)));
}

function toDateStr(d) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

// Health baselines follow the exact 6-act arc of Aarav's story so the Health
// dashboard and Retrospect correlation engine see real, honest physiological signals.
function phaseFor(dateStr) {
  if (dateStr <= "2026-07-31") return "burnout_onset";
  if (dateStr <= "2026-08-31") return "deep_dip";
  if (dateStr <= "2026-09-15") return "reaching_out";
  if (dateStr <= "2026-09-30") return "early_stabilize";
  if (dateStr <= "2026-10-18") return "fragile_steady";
  if (dateStr <= "2026-10-28") return "autumn_relapse";
  if (dateStr <= "2026-11-30") return "rebuilding";
  return "integrated";
}

const PHASE_BASELINES = {
  burnout_onset:   { sleep: 5.5, sleepSpread: 0.7, steps: 3900, stepsSpread: 1100, hr: 74, hrSpread: 3 },
  deep_dip:        { sleep: 4.9, sleepSpread: 0.8, steps: 2500, stepsSpread: 900,  hr: 78, hrSpread: 3 },
  reaching_out:    { sleep: 5.6, sleepSpread: 0.7, steps: 3800, stepsSpread: 1200, hr: 74, hrSpread: 3 },
  early_stabilize: { sleep: 6.4, sleepSpread: 0.6, steps: 5600, stepsSpread: 1400, hr: 69, hrSpread: 3 },
  fragile_steady:  { sleep: 6.9, sleepSpread: 0.5, steps: 6800, stepsSpread: 1500, hr: 66, hrSpread: 2.5 },
  autumn_relapse:  { sleep: 5.4, sleepSpread: 0.7, steps: 3400, stepsSpread: 1100, hr: 74, hrSpread: 3 },
  rebuilding:      { sleep: 7.3, sleepSpread: 0.5, steps: 7900, stepsSpread: 1600, hr: 64, hrSpread: 2.5 },
  integrated:      { sleep: 7.6, sleepSpread: 0.4, steps: 8600, stepsSpread: 1500, hr: 62, hrSpread: 2 },
};

function buildHealthRows(userId) {
  const rand = mulberry32(20260701);
  const jitter = (base, spread) => base + (rand() * 2 - 1) * spread;
  const rows = [];
  const start = new Date(2026, 6, 1);  // July 1, 2026
  const end = new Date(2026, 11, 24);  // December 24, 2026

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = toDateStr(d);
    // ~10% realistic missed sync days, never skipping start (Jul 1) or end (Dec 24)
    if (dateStr !== "2026-07-01" && dateStr !== "2026-12-24" && rand() < 0.1) continue;

    const base = PHASE_BASELINES[phaseFor(dateStr)];
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;

    const sleepHours = Number(
      Math.max(3.5, Math.min(9.5, jitter(base.sleep + (isWeekend ? 0.4 : 0), base.sleepSpread))).toFixed(1),
    );
    const steps = Math.max(800, Math.round(jitter(base.steps + (isWeekend ? 800 : 0), base.stepsSpread)));
    const restingHeartRate = Math.round(Math.max(54, Math.min(92, jitter(base.hr, base.hrSpread))));
    const stressScore = estimateStressScore({ restingHeartRate, sleepHours });

    rows.push({
      userId,
      date: new Date(`${dateStr}T00:00:00`),
      sleepHours,
      steps,
      restingHeartRate,
      stressScore,
      completeness: 0.92,
      confidence: 0.88,
      source: "apple_health",
    });
  }
  return rows;
}

async function seedHabits(userId) {
  // All icon & color keys match client/src/components/HabitTracker.jsx exact registries
  const habitDefs = [
    { name: "Morning walk (20 min)", icon: "sun", color: "calm", targetPerWeek: 5, sortOrder: 0, archived: false },
    { name: "Screens off by 11 PM", icon: "moon", color: "reflective", targetPerWeek: 6, sortOrder: 1, archived: false },
    { name: "Evening journal check-in", icon: "book", color: "signal", targetPerWeek: 5, sortOrder: 2, archived: false },
    { name: "Call family or a friend", icon: "heart", color: "happy", targetPerWeek: 2, sortOrder: 3, archived: false },
    { name: "Play guitar (20 min)", icon: "music", color: "ember", targetPerWeek: 3, sortOrder: 4, archived: false },
    { name: "No coffee after 2 PM", icon: "coffee", color: "angry", targetPerWeek: 6, sortOrder: 5, archived: true },
  ];

  const createdHabits = await Habit.create(habitDefs.map((h) => ({ ...h, userId })));
  const rand = mulberry32(20260913);
  const logs = [];

  // Habits began mid-September (Sep 13, 2026) when therapy started, with a realistic
  // dip during the late-October relapse (Oct 19 - Oct 27) and strong streaks in Nov-Dec.
  // Guitar starts Oct 11 (when Aarav restrung his acoustic guitar); "No coffee after 2 PM"
  // was tracked Sep 13 - Nov 10 before being archived once sleep stabilized.
  const start = new Date(2026, 8, 13); // Sep 13, 2026
  const end = new Date(2026, 11, 24);  // Dec 24, 2026

  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
    const dateStr = toDateStr(d);
    const inRelapse = dateStr >= "2026-10-19" && dateStr <= "2026-10-27";
    const inRecentStreak = dateStr >= "2026-12-12";
    const dow = d.getDay();

    const guitarProb =
      dateStr < "2026-10-11"
        ? 0
        : inRelapse
          ? 0.05
          : inRecentStreak
            ? (dow === 0 || dow === 3 || dow === 5 || dow === 6 ? 0.9 : 0.3)
            : (dow === 0 || dow === 3 || dow === 6 ? 0.78 : 0.15);

    const coffeeCutoffProb =
      dateStr > "2026-11-10" ? 0 : inRelapse ? 0.35 : 0.8;

    const probabilities = inRelapse
      ? [0.15, 0.2, 0.35, 0.1, guitarProb, coffeeCutoffProb]
      : inRecentStreak
        ? [0.95, 0.95, 0.92, dow === 0 || dow === 3 || dateStr === "2026-12-24" ? 1.0 : 0.25, guitarProb, coffeeCutoffProb]
        : [0.75, 0.8, 0.72, dow === 0 || dow === 4 ? 0.85 : 0.12, guitarProb, coffeeCutoffProb];

    createdHabits.forEach((habit, idx) => {
      if (rand() < probabilities[idx]) {
        logs.push({
          userId,
          habitId: habit._id,
          date: new Date(`${dateStr}T00:00:00`),
        });
      }
    });
  }

  await HabitLog.create(logs);
  return {
    total: createdHabits.length,
    active: habitDefs.filter((h) => !h.archived).length,
    archived: habitDefs.filter((h) => h.archived).length,
    logs: logs.length,
  };
}

function buildChatSession(userId, createdJournals) {
  const byDate = new Map(
    createdJournals.map((j) => [toDateStr(new Date(j.createdAt)), j]),
  );
  const ref = (dateStr, quote) => {
    const doc = byDate.get(dateStr);
    return doc ? [{ journalId: doc._id, quote, date: doc.createdAt }] : [];
  };

  return {
    userId,
    flags: ["burnout_recovery_tracked", "boundary_growth", "sleep_anchor_verified"],
    turns: [
      {
        userMessage:
          "I had a panic attack in an auto-rickshaw in traffic today and I feel stupid because nothing bad even happened.",
        aiResponse:
          "It makes complete sense that it shook you, and nothing about that reaction is stupid. When you've been running on five hours of broken sleep and carrying the stress of the July layoffs for weeks, your nervous system can hit overflow in an ordinary moment like a traffic jam. What did your body feel like right before it started?",
        evidence: ref("2026-08-04", "my chest locked tight like someone had cinched a belt around my ribs"),
        confidence: 0.86,
        fallback: false,
        reasoning: "User experienced an acute panic episode after weeks of documented sleep deprivation and post-layoff overload; normalized the physiological trigger without pathologizing and asked a grounding follow-up.",
        focus: "anxiety",
        flags: ["acute_stress_signal", "sleep_deficit_correlated"],
        createdAt: new Date("2026-08-04T22:10:00"),
      },
      {
        userMessage:
          "I finally told Vikram I couldn't take on the bank integration on top of the reconciliation rewrite. He actually agreed, so why are my hands still shaking?",
        aiResponse:
          "Breaking an old habit of saying yes automatically can still trigger an adrenaline surge, even when the other person responds completely reasonably. Your mind heard Vikram agree, while your body is still catching up to the fact that setting a boundary didn't cause a catastrophe. What feels different tonight compared to the weeks you stayed quiet?",
        evidence: ref("2026-09-18", "I can either stabilize the reconciliation service cleanly by next Friday or start the partner bank integration"),
        confidence: 0.88,
        fallback: false,
        reasoning: "User practiced real-time boundary setting for the first time since the layoff; validated lingering adrenaline and reinforced the behavioral contrast.",
        focus: "boundaries",
        flags: ["boundary_milestone"],
        createdAt: new Date("2026-09-18T19:45:00"),
      },
      {
        userMessage:
          "I slipped back into checking Slack at 10:30 PM and skipping my morning walks this week. Feels like I'm right back in August.",
        aiResponse:
          "A stressful sprint pulling old reflexes back online can feel deeply discouraging, especially when you worked so hard through September. Notice one big difference from August, though: back then, the fog built for two months before you named it, whereas this time you caught the exact pattern in five days. Which single small anchor feels easiest to restart tonight?",
        evidence: ref("2026-10-20", "Stayed online until 10:30 PM tonight fighting the retail client's undocumented error codes"),
        confidence: 0.85,
        fallback: false,
        reasoning: "User catastrophized an autumn stress wobble as a full reset; contrasted current early awareness against August's prolonged burnout and narrowed focus to one manageable anchor.",
        focus: "recovery",
        flags: ["relapse_pattern_caught", "sleep_deficit_correlated"],
        createdAt: new Date("2026-10-27T21:15:00"),
      },
      {
        userMessage:
          "My August time capsule unlocked today. I can't believe how dark things were just three months ago.",
        aiResponse:
          "Reading your own words from the bottom of a hard stretch can be surprisingly moving once you're standing on steadier ground. It's easy to forget how much quiet, unglamorous work went into getting from five-hour nights and numbness to where you are today. What part of the last three months are you most glad you didn't give up on?",
        evidence: ref("2026-11-15", "No, the fog wasn't permanent, and you weren't broken"),
        confidence: 0.9,
        fallback: false,
        reasoning: "User reflected on a revealed time capsule marking clear emotional recovery; honored the contrast and invited integration.",
        focus: "growth",
        flags: ["recovery_integration"],
        createdAt: new Date("2026-11-15T10:30:00"),
      },
      {
        userMessage:
          "I got the new job offer today and I'm actually excited instead of terrified. How do I make sure I don't repeat the same burnout pattern next year?",
        aiResponse:
          "Congratulations—especially on stepping into this from a place of clarity rather than exhaustion. You already built your own playbook over the last four months: the four early-warning signals you mapped out with Dr. Kulkarni—sleep under six hours, skipped walks, late screens, and going quiet on family. Which of those four do you want to protect first during your first month on the new team?",
        evidence: ref("2026-12-14", "interviewed from a place of calm self-respect rather than desperation"),
        confidence: 0.91,
        fallback: false,
        reasoning: "User celebrated a major career milestone and asked for relapse-prevention framing; grounded the reflection in the user's own documented warning signals.",
        focus: "career",
        flags: ["relapse_prevention_plan"],
        createdAt: new Date("2026-12-14T20:20:00"),
      },
      {
        userMessage:
          "Sitting on the veranda in Kochi on Christmas Eve, it honestly feels surreal comparing tonight to July 1st. Do you think this steadiness is actually going to stick in 2027?",
        aiResponse:
          "What makes this steadiness durable isn't that 2027 will be stress-free—it's that you already proved in October that a hard week no longer sends you back to the starting line. You have concrete habits, honest people around you, and a clear four-signal early-warning system that works even when life gets loud. As you head into the new year, what feels most worth carrying with you from this veranda tonight?",
        evidence: ref("2026-12-24", "Saving tonight as my final Keepsake of 2026—deeply grateful, wide awake, and completely at peace."),
        confidence: 0.92,
        fallback: false,
        reasoning: "User closed out the 6-month reflection arc on Christmas Eve in Kochi; reinforced evidence-based resilience from October's recovery rather than offering empty guarantees.",
        focus: "integration",
        flags: ["recovery_integration", "milestone_reflection"],
        createdAt: new Date("2026-12-24T22:55:00"),
      },
    ],
    learnedProfile: {
      topics: ["burnout_recovery", "boundaries", "sleep_hygiene", "family_honesty", "career_transition"],
      keyObservations: [
        "Sleep drops below 5.5 hours reliably precede anxiety spikes and cognitive fog.",
        "Saying yes to impossible work scope traces back to a lifelong 'reliable, zero-maintenance' family role.",
        "Morning walks (especially Cubbon Park) and screens-off curfews are the fastest physiological resets.",
        "Direct, early honesty with Vikram, Ananya, and Appa consistently reduced stress rather than creating conflict.",
      ],
      totalTurns: 6,
      lastActiveMood: "happy",
    },
  };
}

function buildAuditLogs(userId, chatDoc) {
  const patternByFocus = {
    anxiety: ["sleep_deprivation", "acute_panic_trigger", "post_layoff_overload"],
    boundaries: ["real_time_scope_negotiation", "adrenaline_after_boundary"],
    recovery: ["early_relapse_detection", "late_screen_curfew_slip", "skipped_morning_walk"],
    growth: ["time_capsule_contrast", "sustained_emotional_recovery"],
    career: ["relapse_prevention_signals", "calm_self_respect"],
    integration: ["resilience_under_pressure", "family_connection", "sustainable_anchors"],
  };

  const questionByFocus = {
    anxiety: "What did your body feel like right before it started?",
    boundaries: "What feels different tonight compared to the weeks you stayed quiet?",
    recovery: "Which single small anchor feels easiest to restart tonight?",
    growth: "What part of the last three months are you most glad you didn't give up on?",
    career: "Which of those four do you want to protect first during your first month on the new team?",
    integration: "As you head into the new year, what feels most worth carrying with you from this veranda tonight?",
  };

  return chatDoc.turns.map((turn) => {
    const evidenceIds = (turn.evidence || []).map((ev) => String(ev.journalId));
    return {
      userId,
      triggerReason: "chat_turn",
      retrievedMemoryIds: evidenceIds,
      detectedPatterns: patternByFocus[turn.focus] || [turn.focus],
      evidenceIds,
      generatedQuestion: questionByFocus[turn.focus] || "",
      confidence: turn.confidence,
      policyDecisions: {
        allowResponse: true,
        minConfidenceMet: turn.confidence >= policyConfig.minConfidence,
        evidenceGrounded: evidenceIds.length > 0,
        focus: turn.focus,
        flags: turn.flags || [],
      },
      status: "accepted",
      policyVersion: policyConfig.policyVersion,
      createdAt: turn.createdAt,
      updatedAt: turn.createdAt,
    };
  });
}

export async function run() {
  await mongoose.connect(env.MONGO_URI);

  // Validate chronological ordering and minimum word count (>= 200 words)
  const tooShort = journeyEntries
    .map((e) => ({ date: e.date, title: e.title, words: wordCount(e.content) }))
    .filter((e) => e.words < 200);

  if (tooShort.length > 0) {
    console.error("Error: Found entries below 200 words:", tooShort);
    await mongoose.disconnect();
    process.exit(1);
  }

  const isDemo = process.argv.includes("--demo");
  const targetEmail = isDemo ? env.DEMO_EMAIL : JOURNEY_EMAIL;
  const targetPassword = isDemo ? env.DEMO_PASSWORD : JOURNEY_PASSWORD;
  const targetName = isDemo ? "Demo User" : JOURNEY_NAME;

  let user = await User.findOne({ email: targetEmail });
  if (user) {
    console.log(`Found existing ${targetEmail} -- wiping its data and reseeding 6-month journey.`);
    await Promise.all([
      JournalEntry.deleteMany({ userId: user._id }),
      HealthData.deleteMany({ userId: user._id }),
      Habit.deleteMany({ userId: user._id }),
      HabitLog.deleteMany({ userId: user._id }),
      ChatSession.deleteMany({ userId: user._id }),
      AuditLog.deleteMany({ userId: user._id }),
      RetrospectAnalysis.deleteMany({ userId: user._id }),
    ]);
    user.reminderEnabled = true;
    user.reminderHour = 21;
    user.weeklyDigestEnabled = true;
    await user.save();
  } else {
    const passwordHash = await bcrypt.hash(targetPassword, 10);
    user = await User.create({
      name: targetName,
      email: targetEmail,
      passwordHash,
      reminderEnabled: true,
      reminderHour: 21,
      weeklyDigestEnabled: true,
    });
    console.log(`Created new account: ${targetEmail}`);
  }

  // 1. Journal Entries (encrypted via Mongoose setters, themes extracted via real pipeline)
  const journalDocs = journeyEntries.map((e, idx) => {
    const createdAt = new Date(`${e.date}T21:${String(10 + (idx % 45)).padStart(2, "0")}:00`);
    const doc = {
      userId: user._id,
      title: e.title,
      content: e.content.trim(),
      mood: e.mood,
      tags: e.tags,
      themes: extractThemes(e.content),
      createdAt,
      updatedAt: createdAt,
    };
    if (e.isKeepsake) doc.isKeepsake = true;
    if (e.revealAt) doc.revealAt = new Date(`${e.revealAt}T09:00:00`);
    return doc;
  });

  const createdJournals = await JournalEntry.create(journalDocs);
  const wordCounts = journeyEntries.map((e) => wordCount(e.content));
  const minW = Math.min(...wordCounts);
  const maxW = Math.max(...wordCounts);
  const avgW = (wordCounts.reduce((a, b) => a + b, 0) / wordCounts.length).toFixed(1);
  console.log(
    `Seeded ${createdJournals.length} sequential journal entries (${journeyEntries[0].date} -> ${journeyEntries[journeyEntries.length - 1].date}) | words: min=${minW}, avg=${avgW}, max=${maxW}.`,
  );

  // Optional semantic embeddings (gracefully skips if Ollama is offline)
  let embedded = 0;
  for (const entry of createdJournals) {
    try {
      const ok = await embedJournalEntry(entry);
      if (ok) embedded += 1;
    } catch {
      // Ignore embedding failures when local Ollama isn't running
    }
  }
  console.log(`Embedded ${embedded}/${createdJournals.length} journal entries.`);

  // 2. Health Data (July 1 -> Dec 24, 2026)
  const healthRows = buildHealthRows(user._id);
  await HealthData.create(healthRows);
  console.log(`Seeded ${healthRows.length} daily health records (2026-07-01 -> 2026-12-24).`);

  // 3. Habits & Habit Logs (Sep 13 -> Dec 24, 2026)
  const habitStats = await seedHabits(user._id);
  console.log(
    `Seeded ${habitStats.total} habits (${habitStats.active} active, ${habitStats.archived} archived) and ${habitStats.logs} habit completion logs.`,
  );

  // 4. Chat Session (6 grounded reflection turns) + matching AuditLogs
  const chatDoc = buildChatSession(user._id, createdJournals);
  await ChatSession.create(chatDoc);
  const auditDocs = buildAuditLogs(user._id, chatDoc);
  await AuditLog.create(auditDocs);
  console.log(`Seeded ChatSession (${chatDoc.turns.length} grounded turns) and ${auditDocs.length} AuditLog records.`);

  // 5. Retrospect Analyses (historical mid-point + current December 24 synthesis)
  await RetrospectAnalysis.create([
    {
      userId: user._id,
      summary:
        "Sustained post-layoff workload and silent overcommitment drove severe sleep fragmentation, acute anxiety, and emotional numbness across July and August, beginning to ease once therapy and basic morning routines started in September.",
      detectedPatterns: [
        "Automatic overcommitment under pressure",
        "Sleep fragmentation preceding panic spikes",
        "Emotional withdrawal from family when overwhelmed",
      ],
      behavioralLoops: [
        "Workplace uncertainty -> volunteers extra hours -> sleep drops below 5.5h -> brain fog and panic",
        "Feels behind or guilty -> avoids calls with Kochi -> isolation and numbness deepen",
      ],
      healthCorrelation:
        "Resting heart rate climbed into the mid-to-upper 70s and daily steps dropped below 3,000 during the August burnout trough, tracking closely with entries marked stressed and sad.",
      socraticQuestion:
        "When you say yes to impossible scope before anyone even asks, what fear are you trying to quiet?",
      confidence: 0.84,
      createdAt: new Date("2026-10-01T10:00:00"),
      updatedAt: new Date("2026-10-01T10:00:00"),
    },
    {
      userId: user._id,
      summary:
        "Across nearly six months from July 1 to December 24, you shifted from silent burnout and avoidance to early boundary-setting, honest family communication, and sustainable daily anchors—catching and recovering from a late-October relapse within days and closing the year grounded in Kochi.",
      detectedPatterns: [
        "Real-time scope negotiation replacing silent resentment",
        "Rapid relapse detection via four personal warning signals",
        "Morning walks, guitar practice, and sleep protection stabilizing mood",
        "Honest vulnerability strengthening family and peer relationships",
      ],
      behavioralLoops: [
        "Notice early sleep/Slack slip -> name constraint directly -> restore walk & curfew -> steady recovery",
        "Share honest struggle with family or friends -> guilt dissolves -> emotional energy rebounds",
      ],
      healthCorrelation:
        "Average sleep rose from ~4.9h in August to ~7.6h in December while resting heart rate fell from ~78 bpm to ~62 bpm and daily steps more than tripled, aligning tightly with your shift toward calm and happy entries through December 24.",
      socraticQuestion:
        "As you start your new Staff Engineer role in January, which single habit will best protect the calm you built this autumn?",
      confidence: 0.92,
      createdAt: new Date("2026-12-24T12:00:00"),
      updatedAt: new Date("2026-12-24T12:00:00"),
    },
  ]);
  console.log("Seeded 2 RetrospectAnalysis records (October 1 midpoint + December 24 synthesis).");

  console.log(`\nDone! Log in with:\n  Email:    ${targetEmail}\n  Password: ${targetPassword}`);
  await mongoose.disconnect();
}

if (import.meta.url === `file://${process.argv[1]}`) {
  run().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}

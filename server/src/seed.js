import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import AuditLog from "./models/AuditLog.js";
import ChatSession from "./models/ChatSession.js";
import HealthData from "./models/HealthData.js";
import JournalEntry from "./models/JournalEntry.js";
import RetrospectAnalysis from "./models/RetrospectAnalysis.js";
import User from "./models/User.js";
import { env, policyConfig } from "./shared/config/env.js";

const emotionalSeedEntries = [
  { mood: "happy", content: "I felt genuinely proud after finishing a small goal and sharing it with a friend.", themes: ["progress", "connection", "confidence"] },
  { mood: "happy", content: "I laughed a lot today during lunch and felt present in the moment.", themes: ["joy", "social", "presence"] },
  { mood: "happy", content: "I noticed more optimism this morning and started the day with clear energy.", themes: ["optimism", "morning", "energy"] },
  { mood: "happy", content: "A simple walk in sunlight made me feel grateful and mentally lighter.", themes: ["gratitude", "nature", "lightness"] },
  { mood: "happy", content: "I handled a tricky situation calmly and felt proud of my growth.", themes: ["growth", "resilience", "self-trust"] },
  { mood: "happy", content: "I enjoyed deep focus while working on a creative idea.", themes: ["creativity", "focus", "meaning"] },
  { mood: "calm", content: "I kept a slow routine today and felt steady without rushing.", themes: ["routine", "steadiness", "calm"] },
  { mood: "calm", content: "Breathing exercises helped me reset after a noisy afternoon.", themes: ["breathing", "reset", "calm"] },
  { mood: "calm", content: "I disconnected from notifications for an hour and felt clear.", themes: ["boundaries", "clarity", "digital-balance"] },
  { mood: "calm", content: "I slept well and woke up with a quieter mind than usual.", themes: ["sleep_quality", "mental_quiet", "recovery"] },
  { mood: "calm", content: "A short conversation with family made me feel grounded.", themes: ["family", "grounding", "support"] },
  { mood: "calm", content: "I ended the day with journaling and felt emotionally balanced.", themes: ["journaling", "balance", "reflection"] },
  { mood: "reflective", content: "I keep thinking about what kind of life pace I actually want.", themes: ["identity", "values", "future"] },
  { mood: "reflective", content: "I noticed I perform better when I start with one meaningful task.", themes: ["habits", "focus", "meaningful_work"] },
  { mood: "reflective", content: "I am questioning whether I say yes too quickly to requests.", themes: ["boundaries", "people_pleasing", "self_respect"] },
  { mood: "reflective", content: "I wonder if my stress is more about uncertainty than workload.", themes: ["uncertainty", "stress_source", "awareness"] },
  { mood: "reflective", content: "I want my next month to be less reactive and more intentional.", themes: ["intentionality", "planning", "control"] },
  { mood: "reflective", content: "I noticed my confidence grows when I keep promises to myself.", themes: ["self_trust", "consistency", "confidence"] },
  { mood: "sad", content: "I felt lonely tonight even though I was surrounded by people.", themes: ["loneliness", "belonging", "emotional_gap"] },
  { mood: "sad", content: "I kept replaying a difficult conversation and felt heavy.", themes: ["rumination", "conflict", "emotional_weight"] },
  { mood: "sad", content: "I felt disappointed in myself for avoiding something important.", themes: ["avoidance", "self_criticism", "disappointment"] },
  { mood: "sad", content: "My motivation dropped and everything felt harder than usual.", themes: ["low_motivation", "effort", "mood_drop"] },
  { mood: "sad", content: "I missed someone today and felt an ache I could not explain.", themes: ["grief", "missing", "attachment"] },
  { mood: "sad", content: "I felt emotionally flat and disconnected from things I usually enjoy.", themes: ["numbness", "disconnection", "anhedonia"] },
  { mood: "stressed", content: "Back-to-back meetings drained me before noon and I felt tense.", themes: ["meetings", "workload", "tension"] },
  { mood: "stressed", content: "I slept enough but still felt exhausted after mentally heavy tasks.", themes: ["sleep_mismatch", "cognitive_load", "fatigue"] },
  { mood: "stressed", content: "I felt pressured by deadlines and skipped breaks again.", themes: ["deadlines", "pressure", "breaks"] },
  { mood: "stressed", content: "I carried stress home and had trouble winding down at night.", themes: ["carryover_stress", "evening", "recovery"] },
  { mood: "stressed", content: "I kept switching tasks and felt scattered all day.", themes: ["context_switching", "focus_fragmentation", "overload"] },
  { mood: "stressed", content: "Today I felt drained after meetings but calmer after a walk.", themes: ["meetings", "drained", "recovery_walk"] },
];

async function seed() {
  await mongoose.connect(env.MONGO_URI);

  await Promise.all([
    AuditLog.deleteMany({}),
    ChatSession.deleteMany({}),
    JournalEntry.deleteMany({}),
    HealthData.deleteMany({}),
    RetrospectAnalysis.deleteMany({}),
    User.deleteMany({ email: env.DEMO_EMAIL }),
  ]);

  const passwordHash = await bcrypt.hash(env.DEMO_PASSWORD, 10);
  const demo = await User.create({
    name: "Demo User",
    email: env.DEMO_EMAIL,
    passwordHash,
  });

  const now = Date.now();
  const journals = emotionalSeedEntries.map((entry, i) => ({
    userId: demo._id,
    content: `Day ${i + 1}: ${entry.content}`,
    mood: entry.mood,
    themes: entry.themes,
    createdAt: new Date(now - (emotionalSeedEntries.length - i) * 24 * 60 * 60 * 1000),
    updatedAt: new Date(now - (emotionalSeedEntries.length - i) * 24 * 60 * 60 * 1000),
  }));

  // Two time capsules -- one already past its revealAt (so the demo account
  // has a real "arrived" state to show on Dashboard/Journal without waiting
  // days for one to actually open) and one still waiting (so the "on its
  // way" nudge has something to render too). Dates computed off `now`
  // rather than hardcoded so this seed stays correct no matter when it's
  // actually run.
  const capsuleJournals = [
    {
      userId: demo._id,
      title: "For the version of me reading this",
      content:
        "I don't know exactly what's changed by the time you read this, but I hope work feels lighter and you're sleeping better. Be proud of how far you've come.",
      mood: "reflective",
      tags: ["future-self", "hope"],
      themes: ["identity", "future", "hope"],
      isKeepsake: true,
      createdAt: new Date(now - 40 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now - 40 * 24 * 60 * 60 * 1000),
      revealAt: new Date(now - 10 * 24 * 60 * 60 * 1000),
    },
    {
      userId: demo._id,
      title: "A note for later",
      content:
        "Sealing this one for a couple of months from now. Curious whether the thing I'm worried about right now even matters by the time you open it.",
      mood: "calm",
      tags: ["future-self", "check-in"],
      themes: ["patience", "growth", "check-in"],
      createdAt: new Date(now - 5 * 24 * 60 * 60 * 1000),
      updatedAt: new Date(now - 5 * 24 * 60 * 60 * 1000),
      revealAt: new Date(now + 60 * 24 * 60 * 60 * 1000),
    },
  ];

  // .create() with an array (not .insertMany()) -- insertMany's handling of
  // custom setters isn't reliably documented across Mongoose versions, and
  // content/tags/themes now depend on their setters running to get
  // encrypted before hitting the DB (see models/JournalEntry.js). .create()
  // is unambiguous: it constructs a real document (running every setter)
  // per entry.
  const createdJournals = await JournalEntry.create([...journals, ...capsuleJournals]);

  const findJournal = (substring) =>
    createdJournals.find((doc) => String(doc.content || "").includes(substring));
  const cite = (substring, quote) => {
    const doc = findJournal(substring);
    return doc ? { journalId: doc._id, quote, date: doc.createdAt } : null;
  };
  const evidenceFor = (pairs) =>
    pairs.map(([sub, quote]) => cite(sub, quote)).filter(Boolean);

  const health = Array.from({ length: 14 }).map((_, i) => ({
    userId: demo._id,
    date: new Date(now - (14 - i) * 24 * 60 * 60 * 1000),
    sleepHours: i % 2 === 0 ? 7.5 : 8.0,
    steps: 4200 + i * 250,
    stressScore: 75 - i * 2,
    restingHeartRate: 69 + (i % 3),
    completeness: 0.84,
    confidence: 0.86,
    source: "seed",
  }));
  // Same reasoning as JournalEntry.create() above -- these fields are now
  // encrypted via setters that only .create() is guaranteed to run.
  await HealthData.create(health);

  // .create() (not .insertMany()) -- same reasoning as JournalEntry/HealthData
  // above: summary/detectedPatterns/socraticQuestion are now encrypted via
  // setters that only .create() is guaranteed to run.
  await RetrospectAnalysis.create([
    {
      userId: demo._id,
      summary: "Recurring fatigue appears linked to weekday stress and cognitive overload.",
      detectedPatterns: ["weekday stress pattern", "sleep-fatigue mismatch"],
      socraticQuestion: "What happens in your evenings before the days you feel most drained?",
      confidence: 0.83,
    },
    {
      userId: demo._id,
      summary: "Weekend recovery suggests context-driven exhaustion rather than sleep duration alone.",
      detectedPatterns: ["weekend rebound", "workload-triggered tension"],
      socraticQuestion: "What boundaries seem to protect your energy on weekends?",
      confidence: 0.79,
    },
  ]);

  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;

  const seededTurns = [
    {
      userMessage: "hi",
      aiResponse:
        "Hey! Good to see you taking a quiet minute at the end of the day. How is your energy feeling right now—lighter, steady, or ready to switch off?",
      evidence: [],
      confidence: 0.84,
      fallback: false,
      reasoning:
        "Light casual check-in (depth 0); responded warmly without forcing unsolicited analysis.",
      focus: "general_reflection",
      flags: ["light_check_in"],
      patterns: ["evening_check_in"],
      question:
        "How is your energy feeling right now—lighter, steady, or ready to switch off?",
      createdAt: new Date(now - 5 * DAY),
    },
    {
      userMessage: "Why do I still feel tired even when I sleep 8 hours?",
      aiResponse:
        "That disconnect is frustrating—your recent health logs show steady 7.5 to 8 hours of sleep, yet your journals point to back-to-back meetings and mentally heavy tasks draining you well before evening. It sounds less like a sleep shortage and more like cognitive overload. Which part of your workday drains your mental energy fastest—the meetings themselves or switching between tasks?",
      evidence: evidenceFor([
        ["Back-to-back meetings drained me", "Back-to-back meetings drained me before noon and I felt tense."],
        ["slept enough but still felt exhausted", "I slept enough but still felt exhausted after mentally heavy tasks."],
      ]),
      confidence: 0.89,
      fallback: false,
      reasoning:
        "Cross-referenced 14-day sleep adequacy (7.5-8.0h) against verbatim cognitive-load journal entries; framed fatigue as mental overload and asked a focused Socratic question.",
      focus: "energy",
      flags: ["sleep_fatigue_mismatch", "health_gate_passed"],
      patterns: ["sleep_mismatch", "cognitive_load", "meetings"],
      question:
        "Which part of your workday drains your mental energy fastest—the meetings themselves or switching between tasks?",
      createdAt: new Date(now - 4 * DAY),
    },
    {
      userMessage: "I think I say yes to too much work and skip my breaks",
      aiResponse:
        "Naming that link is a big step. In your earlier reflections, you already wondered whether you say yes too quickly, and later noticed deadline pressure pushing you to skip breaks again. When a new request lands on your plate, what makes it hardest to pause before saying yes?",
      evidence: evidenceFor([
        ["say yes too quickly to requests", "I am questioning whether I say yes too quickly to requests."],
        ["pressured by deadlines and skipped breaks", "I felt pressured by deadlines and skipped breaks again."],
      ]),
      confidence: 0.88,
      fallback: false,
      reasoning:
        "Connected user's real-time realization to prior boundary and deadline entries; avoided prescriptive advice and prompted Socratic self-inquiry.",
      focus: "boundaries",
      flags: ["boundary_awareness"],
      patterns: ["boundaries", "people_pleasing", "deadlines"],
      question:
        "When a new request lands on your plate, what makes it hardest to pause before saying yes?",
      createdAt: new Date(now - 3 * DAY),
    },
    {
      userMessage: "Why do I feel lonely at night even after a busy day?",
      aiResponse:
        "It makes sense that finishing a checklist does not automatically lift emotional weight—you wrote about feeling lonely even around people and replaying tough conversations afterward. Carrying that tension home makes it much harder to unwind. On the evenings that feel heaviest, what usually helps you feel even slightly more grounded?",
      evidence: evidenceFor([
        ["felt lonely tonight even though", "I felt lonely tonight even though I was surrounded by people."],
        ["replaying a difficult conversation", "I kept replaying a difficult conversation and felt heavy."],
      ]),
      confidence: 0.86,
      fallback: false,
      reasoning:
        "Validated emotional heaviness grounded in two verbatim journal entries while keeping tone supportive and non-clinical.",
      focus: "emotional_processing",
      flags: ["carryover_stress", "loneliness_signal"],
      patterns: ["loneliness", "rumination", "carryover_stress"],
      question:
        "On the evenings that feel heaviest, what usually helps you feel even slightly more grounded?",
      createdAt: new Date(now - 2 * DAY),
    },
    {
      userMessage: "Going for a walk or muting notifications usually helps me calm down",
      aiResponse:
        "Your own entries back that up clearly: sunlight walks left you feeling lighter and calmer after meetings, and stepping away from notifications for an hour brought back mental clarity. You already have reliable resets that work for you. What small cue could remind you to take that short walk before evening fatigue sets in?",
      evidence: evidenceFor([
        ["simple walk in sunlight", "A simple walk in sunlight made me feel grateful and mentally lighter."],
        ["disconnected from notifications", "I disconnected from notifications for an hour and felt clear."],
        ["drained after meetings but calmer after a walk", "Today I felt drained after meetings but calmer after a walk."],
      ]),
      confidence: 0.91,
      fallback: false,
      reasoning:
        "Reinforced user-discovered recovery behaviors with three verbatim journal citations and nudged toward a concrete habit trigger.",
      focus: "recovery",
      flags: ["positive_coping_anchor"],
      patterns: ["recovery_walk", "digital-balance", "gratitude"],
      question:
        "What small cue could remind you to take that short walk before evening fatigue sets in?",
      createdAt: new Date(now - 1 * DAY),
    },
    {
      userMessage: "I read my old time capsule today and I want to be more consistent next month",
      aiResponse:
        "Re-reading that note to your future self—hoping work feels lighter and reminding yourself to be proud—ties right into something else you noticed: your confidence grows whenever you keep promises to yourself. Looking ahead to next week, what is one small promise to yourself you want to keep consistently?",
      evidence: evidenceFor([
        ["hope work feels lighter", "I hope work feels lighter and you're sleeping better. Be proud of how far you've come."],
        ["confidence grows when I keep promises", "I noticed my confidence grows when I keep promises to myself."],
      ]),
      confidence: 0.92,
      fallback: false,
      reasoning:
        "Integrated the revealed time capsule with the user's self-trust reflection to close the longitudinal arc with an actionable Socratic prompt.",
      focus: "growth",
      flags: ["time_capsule_reflection", "intentionality"],
      patterns: ["self_trust", "intentionality", "future"],
      question:
        "Looking ahead to next week, what is one small promise to yourself you want to keep consistently?",
      createdAt: new Date(now - 4 * HOUR),
    },
  ];

  const chatSession = await ChatSession.create({
    userId: demo._id,
    flags: ["sleep_fatigue_mismatch", "boundary_awareness", "positive_coping_anchor"],
    turns: seededTurns.map(({ patterns, question, ...turn }) => turn),
    learnedProfile: {
      topics: ["energy", "boundaries", "recovery", "emotional_processing", "growth"],
      keyObservations: [
        "Fatigue persists despite 7.5-8h sleep when back-to-back meetings and context switching pile up.",
        "Saying yes quickly under deadline pressure leads to skipped breaks and carryover evening stress.",
        "Sunlight walks and disconnecting from notifications reliably restore calm and mental clarity.",
        "Keeping small self-promises steadily builds confidence and intentionality.",
      ],
      totalTurns: seededTurns.length,
      lastActiveMood: "reflective",
    },
  });

  await AuditLog.create(
    seededTurns.map((turn) => {
      const evidenceIds = (turn.evidence || []).map((ev) => String(ev.journalId));
      return {
        userId: demo._id,
        triggerReason: "chat_turn",
        retrievedMemoryIds: evidenceIds,
        detectedPatterns: turn.patterns,
        evidenceIds,
        generatedQuestion: turn.question,
        confidence: turn.confidence,
        policyDecisions: {
          allowResponse: true,
          minConfidenceMet: turn.confidence >= policyConfig.minConfidence,
          evidenceGrounded: evidenceIds.length > 0 || turn.focus === "general_reflection",
          focus: turn.focus,
          flags: turn.flags,
        },
        status: "accepted",
        policyVersion: policyConfig.policyVersion,
        createdAt: turn.createdAt,
        updatedAt: turn.createdAt,
      };
    }),
  );

  console.log("Seed complete:");
  console.log(`Email: ${env.DEMO_EMAIL}`);
  console.log(`Password: ${env.DEMO_PASSWORD}`);
  console.log(`Seeded ${createdJournals.length} journals, ${health.length} health rows, ${chatSession.turns.length} AI chat turns, and ${seededTurns.length} audit logs.`);
  await mongoose.disconnect();
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});


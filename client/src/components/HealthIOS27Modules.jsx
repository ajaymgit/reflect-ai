import { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  Brain,
  Check,
  Ear,
  FlaskConical,
  Flame,
  Heart,
  Moon,
  Pill,
  Play,
  Plus,
  RotateCcw,
  ShieldCheck,
  Smile,
  Sparkles,
  Square,
  Sun,
  Sunset,
  Trash2,
  Utensils,
} from "lucide-react";
import {
  Area,
  AreaChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { MOOD_HEX } from "../utils/moodColors";

const PROFILE_KEY = "equoria-health-profile";
const ASSESSMENTS_KEY = "equoria-health-assessments";
const LABS_KEY = "equoria-health-labs";
const STATE_OF_MIND_KEY = "equoria-health-state-of-mind";
const MEDS_KEY = "equoria-health-meds";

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
    // ignore storage quota errors
  }
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function avg(arr) {
  const valid = arr.filter((v) => Number.isFinite(v));
  if (!valid.length) return null;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

function stdDev(arr) {
  const valid = arr.filter((v) => Number.isFinite(v));
  if (valid.length < 3) return null;
  const m = avg(valid);
  const variance = valid.reduce((s, v) => s + (v - m) ** 2, 0) / valid.length;
  return Math.sqrt(variance);
}

// ---------------------------------------------------------------------------
// Scoring helpers powered by real Equoria /api/health-data/overview data
// ---------------------------------------------------------------------------

export function computeSleepScore(latest, weekly) {
  const hours = latest?.sleepHours;
  if (!Number.isFinite(hours)) return null;
  let base = 100 - Math.abs(hours - 7.8) * 18;
  const recent = (weekly || []).map((d) => d.sleep).filter(Number.isFinite).slice(-7);
  if (recent.length >= 3) {
    const mean = avg(recent);
    const variance = avg(recent.map((v) => Math.abs(v - mean))) || 0;
    base += clamp(6 - variance * 5, -8, 6);
  }
  return Math.round(clamp(base, 25, 100));
}

export function computeReadinessScore(latest, weekly) {
  const sleepScore = computeSleepScore(latest, weekly);
  const stress = latest?.stressScore;
  const rhr = latest?.restingHeartRate;
  const parts = [];
  if (Number.isFinite(sleepScore)) parts.push({ score: sleepScore, w: 0.45 });
  if (Number.isFinite(stress)) parts.push({ score: clamp(100 - stress, 10, 100), w: 0.35 });
  if (Number.isFinite(rhr)) {
    const rhrScore = clamp(100 - Math.max(0, rhr - 56) * 2.2, 35, 100);
    parts.push({ score: rhrScore, w: 0.2 });
  }
  if (!parts.length) return null;
  const totalW = parts.reduce((s, p) => s + p.w, 0);
  const score = Math.round(parts.reduce((s, p) => s + p.score * p.w, 0) / totalW);
  if (score >= 78) return { score, label: "Ready", color: MOOD_HEX.calm, note: "Strong recovery signals — great day for focus or training." };
  if (score >= 58) return { score, label: "Steady", color: MOOD_HEX.happy, note: "Balanced baseline — keep a sustainable pace today." };
  return { score, label: "Recover", color: MOOD_HEX.angry, note: "Higher strain or short sleep — favor lighter intensity and earlier rest." };
}

function getTimeOfDayBucket(hour) {
  if (hour < 12) return "morning";
  if (hour < 17) return "afternoon";
  return "evening";
}

function CircularRing({ pct, size = 76, stroke = 7, color, label, sub }) {
  const radius = (size - stroke) / 2;
  const circ = 2 * Math.PI * radius;
  const safePct = clamp(Number.isFinite(pct) ? pct : 0, 0, 100);
  const offset = circ - (safePct / 100) * circ;

  return (
    <div className="relative inline-flex items-center justify-center shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={radius} fill="none" stroke="rgb(var(--ink) / 0.1)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={offset}
          style={{ transition: "stroke-dashoffset 500ms ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span className="text-base font-semibold leading-none text-ink">{label}</span>
        {sub && <span className="text-[9px] text-ink/55 mt-0.5 uppercase tracking-wide">{sub}</span>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. INSIGHTS TAB: Time-of-Day Adaptive Brief + Overnight Vitals + "For You"
// ---------------------------------------------------------------------------

export function IOS27InsightsHero({ data, topCorrelations = [] }) {
  const [timeOverride, setTimeOverride] = useState("auto");
  const actualBucket = getTimeOfDayBucket(new Date().getHours());
  const bucket = timeOverride === "auto" ? actualBucket : timeOverride;

  const sleepScore = useMemo(() => computeSleepScore(data?.latest, data?.weekly), [data]);
  const readiness = useMemo(() => computeReadinessScore(data?.latest, data?.weekly), [data]);

  const stepGoal = 8000;
  const steps = data?.latest?.steps;
  const activityPct = Number.isFinite(steps) ? Math.round((steps / stepGoal) * 100) : 0;

  // Apple Watch / Health Vitals typical-range check
  const vitalsCheck = useMemo(() => {
    const weekly = data?.weekly || [];
    const checkMetric = (label, current, series, unit, higherIsWorse = false) => {
      const m = avg(series);
      const sd = stdDev(series);
      if (!Number.isFinite(current) || !Number.isFinite(m)) {
        return { label, value: "--", range: "Need more days", status: "pending", color: "#64748b" };
      }
      const band = Math.max(sd || (m * 0.12), unit === "h" ? 0.8 : 5);
      const lo = m - band;
      const hi = m + band;
      const inRange = current >= lo && current <= hi;
      const isPositiveOutlier = !inRange && ((higherIsWorse && current < lo) || (!higherIsWorse && current > hi));
      return {
        label,
        value: unit === "h" ? `${current}h` : `${Math.round(current)} ${unit}`.trim(),
        range: `Typical ${unit === "h" ? `${lo.toFixed(1)}–${hi.toFixed(1)}h` : `${Math.round(lo)}–${Math.round(hi)}`}`,
        status: inRange ? "Typical" : isPositiveOutlier ? "Strong" : "Outlier",
        color: inRange || isPositiveOutlier ? MOOD_HEX.calm : MOOD_HEX.angry,
      };
    };

    return [
      checkMetric("Resting HR", data?.latest?.restingHeartRate, weekly.map((d) => d.heartRate), "bpm", true),
      checkMetric("Sleep", data?.latest?.sleepHours, weekly.map((d) => d.sleep), "h", false),
      checkMetric("Stress Load", data?.latest?.stressScore, weekly.map((d) => d.stress), "pts", true),
    ];
  }, [data]);

  const timeMeta = {
    morning: {
      icon: Sun,
      title: "Morning brief",
      subtitle: "Prioritizing overnight sleep quality and today's readiness.",
      order: ["readiness", "sleep", "activity"],
    },
    afternoon: {
      icon: Flame,
      title: "Afternoon check-in",
      subtitle: "Highlighting movement momentum and midday energy balance.",
      order: ["activity", "readiness", "sleep"],
    },
    evening: {
      icon: Sunset,
      title: "Evening wind-down",
      subtitle: "Reviewing daily strain, activity wrap-up, and tonight's recovery target.",
      order: ["readiness", "activity", "sleep"],
    },
  }[bucket];

  const TimeIcon = timeMeta.icon;

  const cards = {
    readiness: {
      id: "readiness",
      kicker: "Readiness",
      ringPct: readiness?.score ?? 0,
      ringLabel: readiness ? `${readiness.score}` : "--",
      ringSub: readiness?.label || "No data",
      color: readiness?.color || "#64748b",
      headline: readiness ? readiness.label : "Log metrics to unlock",
      detail: readiness?.note || "Add sleep, stress, or resting HR to compute readiness.",
    },
    sleep: {
      id: "sleep",
      kicker: "Sleep Score",
      ringPct: sleepScore ?? 0,
      ringLabel: sleepScore !== null ? `${sleepScore}` : "--",
      ringSub: "of 100",
      color: sleepScore >= 80 ? MOOD_HEX.calm : sleepScore >= 62 ? MOOD_HEX.happy : MOOD_HEX.angry,
      headline: Number.isFinite(data?.latest?.sleepHours) ? `${data.latest.sleepHours}h logged` : "No sleep logged",
      detail: data?.averages?.monthly?.sleepHours
        ? `30-day average: ${data.averages.monthly.sleepHours}h per night.`
        : "Aim for a consistent 7.5–8.5h window.",
    },
    activity: {
      id: "activity",
      kicker: "Activity Ring",
      ringPct: Math.min(100, activityPct),
      ringLabel: `${Math.min(999, activityPct)}%`,
      ringSub: "goal",
      color: activityPct >= 100 ? MOOD_HEX.calm : activityPct >= 55 ? MOOD_HEX.happy : MOOD_HEX.angry,
      headline: Number.isFinite(steps) ? `${steps.toLocaleString()} steps` : "No steps logged",
      detail: Number.isFinite(steps)
        ? steps >= stepGoal
          ? `Goal of ${stepGoal.toLocaleString()} steps reached.`
          : `${(stepGoal - steps).toLocaleString()} steps to reach ${stepGoal.toLocaleString()}.`
        : `Daily movement target: ${stepGoal.toLocaleString()} steps.`,
    },
  };

  const forYou = useMemo(() => {
    const items = [];
    if (readiness && readiness.score < 62) {
      items.push({
        tag: "Recovery",
        title: "Protect your recovery window",
        body: `Readiness is ${readiness.score}/100 (${readiness.label}). A 20-minute walk and an earlier wind-down tonight will rebound tomorrow's baseline.`,
      });
    } else if (Number.isFinite(steps) && steps < stepGoal) {
      items.push({
        tag: "Movement",
        title: "Close your Activity Ring",
        body: `You're ${(stepGoal - steps).toLocaleString()} steps away from ${stepGoal.toLocaleString()}. A brisk 15–20 minute walk covers roughly 2,000 steps.`,
      });
    }

    if (Number.isFinite(data?.latest?.sleepHours) && data.latest.sleepHours < 7) {
      items.push({
        tag: "Sleep",
        title: "Bank an extra 45 minutes tonight",
        body: `Last logged sleep was ${data.latest.sleepHours}h. Getting back above 7.5h is the fastest lever for both Readiness and Health Age.`,
      });
    } else if (Number.isFinite(data?.streakDays) && data.streakDays >= 3) {
      items.push({
        tag: "Consistency",
        title: `${data.streakDays}-day tracking streak`,
        body: "Consistent daily logs sharpen your Health Age trajectory and reveal cleaner mood-to-body correlations.",
      });
    }

    if (topCorrelations.length > 0) {
      const top = topCorrelations[0];
      const metricName =
        { steps: "daily steps", sleepHours: "sleep", stressScore: "stress load", restingHeartRate: "resting heart rate" }[
          top.metric
        ] || top.metric;
      items.push({
        tag: "Mind–Body",
        title: `Your strongest mood link is ${metricName}`,
        body: `Paired journal & health logs show a ${top.r >= 0 ? "positive" : "inverse"} correlation (r = ${top.r >= 0 ? "+" : ""}${top.r.toFixed(2)})${top.lag > 0 ? ` peaking ${top.lag}d later` : ""}.`,
      });
    }

    if (items.length === 0) {
      items.push({
        tag: "Getting Started",
        title: "Log today's metrics to personalize For You",
        body: "Once steps, sleep, and resting heart rate are recorded, Equoria adapts your daily brief by time of day.",
      });
    }
    return items.slice(0, 3);
  }, [data, readiness, steps, topCorrelations]);

  return (
    <div className="space-y-4">
      <div className="ui-card-hero p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="ui-kicker flex items-center gap-1.5">
              <TimeIcon className="w-3.5 h-3.5 text-signal" />
              {timeMeta.title}
            </p>
            <p className="text-xs text-ink/60 mt-1">{timeMeta.subtitle}</p>
          </div>
          <div className="flex items-center gap-1 rounded-full bg-ink/5 p-1 text-[11px]" role="group" aria-label="Time of day preview">
            {[
              { id: "auto", label: "Auto" },
              { id: "morning", label: "Morning" },
              { id: "afternoon", label: "Afternoon" },
              { id: "evening", label: "Evening" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setTimeOverride(opt.id)}
                className={`px-2.5 py-1 rounded-full transition ${
                  timeOverride === opt.id ? "bg-paper-raised text-ink font-medium shadow-sm" : "text-ink/60 hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {timeMeta.order.map((key, idx) => {
            const c = cards[key];
            return (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 flex items-center gap-4 transition ${
                  idx === 0 ? "border-signal/35 bg-paper-sunken/70" : "border-ink/10 bg-paper-sunken/35"
                }`}
              >
                <CircularRing pct={c.ringPct} color={c.color} label={c.ringLabel} sub={c.ringSub} />
                <div className="min-w-0">
                  <p className="ui-kicker">{c.kicker}</p>
                  <p className="text-base font-medium text-ink mt-0.5 truncate">{c.headline}</p>
                  <p className="text-xs text-ink/60 mt-1 leading-relaxed">{c.detail}</p>
                </div>
              </div>
            );
          })}
        </div>

        {/* Vitals Typical-Range Strip */}
        <div className="mt-5 pt-4 border-t border-ink/10">
          <div className="flex items-center justify-between gap-2 mb-2.5">
            <p className="ui-kicker flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-signal" />
              Overnight Vitals vs. your 30-day typical range
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {vitalsCheck.map((v) => (
              <div key={v.label} className="rounded-xl border border-ink/10 px-3.5 py-2.5 bg-paper-sunken/30 flex items-center justify-between gap-2">
                <div>
                  <p className="text-[11px] text-ink/55">{v.label}</p>
                  <p className="text-sm font-medium text-ink mt-0.5">{v.value}</p>
                  <p className="text-[10px] text-ink/45 mt-0.5">{v.range}</p>
                </div>
                <span
                  className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-medium shrink-0"
                  style={{ backgroundColor: `${v.color}22`, color: v.color }}
                >
                  {v.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* For You */}
      <div>
        <p className="ui-kicker mb-2 flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5 text-signal" />
          For You
        </p>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {forYou.map((item) => (
            <div key={item.title} className="ui-card rounded-2xl p-4">
              <span className="inline-block text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-signal/12 text-signal font-medium">
                {item.tag}
              </span>
              <h3 className="text-sm font-medium text-ink mt-2">{item.title}</h3>
              <p className="text-xs text-ink/65 mt-1.5 leading-relaxed">{item.body}</p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. LONGEVITY TAB: Health Age + History Graph + 7 Longevity Categories
// ---------------------------------------------------------------------------

export function IOS27LongevityTab({ data }) {
  const [profile, setProfile] = useState(() =>
    readJSON(PROFILE_KEY, {
      chronologicalAge: 28,
      metabolicScore: 76,
      hearingScore: 84,
      nutritionScore: 72,
    })
  );
  const [expandedPillar, setExpandedPillar] = useState(null);

  const assessments = useMemo(() => readJSON(ASSESSMENTS_KEY, {}), []);
  const labs = useMemo(() => readJSON(LABS_KEY, []), []);

  useEffect(() => {
    writeJSON(PROFILE_KEY, profile);
  }, [profile]);

  const pillars = useMemo(() => {
    const weekly = data?.weekly || [];
    const avgSleep = avg(weekly.map((d) => d.sleep)) ?? data?.latest?.sleepHours;
    const avgSteps = avg(weekly.map((d) => d.steps)) ?? data?.latest?.steps;
    const avgStress = avg(weekly.map((d) => d.stress)) ?? data?.latest?.stressScore;
    const avgRhr = avg(weekly.map((d) => d.heartRate)) ?? data?.latest?.restingHeartRate;
    const avgMood = avg(weekly.map((d) => d.mood));

    const heartScore = Number.isFinite(avgRhr)
      ? Math.round(clamp(100 - Math.max(0, avgRhr - 55) * 2.1 - (Number.isFinite(avgStress) ? avgStress * 0.15 : 0), 35, 98))
      : 72;

    const sleepPillar = Number.isFinite(avgSleep)
      ? Math.round(clamp(100 - Math.abs(avgSleep - 7.8) * 17, 30, 98))
      : 70;

    const mentalScore =
      Number.isFinite(avgStress) || Number.isFinite(avgMood)
        ? Math.round(
            clamp(
              (Number.isFinite(avgStress) ? (100 - avgStress) * 0.6 : 42) +
                (Number.isFinite(avgMood) ? (avgMood / 5) * 40 : 28),
              30,
              98
            )
          )
        : 74;

    const assessmentValues = Object.values(assessments).map((a) => a?.score).filter(Number.isFinite);
    const assessmentBonus = assessmentValues.length ? (avg(assessmentValues) - 70) * 0.25 : 0;
    const movementScore = Number.isFinite(avgSteps)
      ? Math.round(clamp((avgSteps / 9000) * 85 + 10 + assessmentBonus, 28, 98))
      : 68;

    const metabolicLabs = labs.filter((l) => ["hba1c", "glucose", "ldl"].includes(l.key));
    const metabolicAuto = metabolicLabs.length
      ? Math.round(avg(metabolicLabs.map((l) => (l.status === "optimal" ? 90 : l.status === "borderline" ? 68 : 48))))
      : null;

    return [
      {
        id: "heart",
        name: "Heart Health",
        icon: Heart,
        score: heartScore,
        source: "Auto from Resting HR & Stress",
        summary: Number.isFinite(avgRhr) ? `Avg resting HR ${Math.round(avgRhr)} bpm` : "Log resting HR for live scoring",
        editable: false,
      },
      {
        id: "sleep",
        name: "Sleep",
        icon: Moon,
        score: sleepPillar,
        source: "Auto from 30d Sleep logs",
        summary: Number.isFinite(avgSleep) ? `Avg ${avgSleep.toFixed(1)}h / night` : "Log sleep hours to calibrate",
        editable: false,
      },
      {
        id: "mental",
        name: "Mental Wellbeing",
        icon: Brain,
        score: mentalScore,
        source: "Auto from Stress & Journal Mood",
        summary: Number.isFinite(avgStress) ? `Avg stress ${Math.round(avgStress)}/100` : "Paired with journal mood",
        editable: false,
      },
      {
        id: "movement",
        name: "Movement Health",
        icon: Activity,
        score: movementScore,
        source: assessmentValues.length ? "Auto from Steps + Mobility Assessments" : "Auto from Steps",
        summary: Number.isFinite(avgSteps) ? `Avg ${Math.round(avgSteps).toLocaleString()} steps/day` : "Log steps or run assessments",
        editable: false,
      },
      {
        id: "metabolic",
        name: "Metabolic Health",
        icon: Flame,
        score: metabolicAuto ?? profile.metabolicScore,
        source: metabolicAuto ? "Synced from logged Lab Results" : "Self-rated (or add Lab Results)",
        summary: metabolicAuto ? `Based on ${metabolicLabs.length} metabolic lab(s)` : "Adjust slider or add HbA1c / LDL in Labs",
        editable: !metabolicAuto,
        profileField: "metabolicScore",
      },
      {
        id: "hearing",
        name: "Hearing",
        icon: Ear,
        score: profile.hearingScore,
        source: "Self-check (headphone & noise exposure)",
        summary: "Keep headphone volume under 75 dB for long sessions",
        editable: true,
        profileField: "hearingScore",
      },
      {
        id: "nutrition",
        name: "Nutrition",
        icon: Utensils,
        score: profile.nutritionScore,
        source: "Self-check (whole foods & hydration)",
        summary: "Balanced protein, fiber, and hydration habits",
        editable: true,
        profileField: "nutritionScore",
      },
    ];
  }, [data, assessments, labs, profile]);

  const overallLongevityScore = Math.round(avg(pillars.map((p) => p.score)) || 75);
  const chronoAge = clamp(Number(profile.chronologicalAge) || 28, 13, 100);
  const ageDelta = Number((((72 - overallLongevityScore) / 10) * 1.8).toFixed(1));
  const healthAge = Number(clamp(chronoAge + ageDelta, 15, 105).toFixed(1));

  const healthAgeHistory = useMemo(() => {
    const rows = data?.weekly || [];
    if (rows.length < 3) return [];
    const pts = [];
    for (let i = 0; i < rows.length; i++) {
      const slice = rows.slice(Math.max(0, i - 6), i + 1);
      const sSleep = avg(slice.map((r) => r.sleep));
      const sSteps = avg(slice.map((r) => r.steps));
      const sStress = avg(slice.map((r) => r.stress));
      const sRhr = avg(slice.map((r) => r.heartRate));
      const subScores = [];
      if (Number.isFinite(sSleep)) subScores.push(clamp(100 - Math.abs(sSleep - 7.8) * 17, 30, 98));
      if (Number.isFinite(sSteps)) subScores.push(clamp((sSteps / 9000) * 85 + 10, 28, 98));
      if (Number.isFinite(sStress)) subScores.push(clamp(100 - sStress, 20, 98));
      if (Number.isFinite(sRhr)) subScores.push(clamp(100 - Math.max(0, sRhr - 55) * 2.1, 35, 98));
      if (!subScores.length) continue;
      const windowScore = avg(subScores);
      const estAge = Number(clamp(chronoAge + ((72 - windowScore) / 10) * 1.8, 15, 105).toFixed(1));
      pts.push({
        date: rows[i].date,
        label: new Date(rows[i].date).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        healthAge: estAge,
      });
    }
    return pts;
  }, [data?.weekly, chronoAge]);

  const younger = ageDelta <= 0;

  return (
    <div className="space-y-4">
      <div className="ui-card-hero p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="ui-kicker">Longevity · Health Age</p>
            <div className="flex items-baseline gap-3 mt-1.5">
              <span className="ui-hero-number text-5xl" style={{ color: younger ? MOOD_HEX.calm : MOOD_HEX.happy }}>
                {healthAge}
              </span>
              <span className="text-sm text-ink/60">years</span>
            </div>
            <p className="text-sm mt-2" style={{ color: younger ? MOOD_HEX.calm : MOOD_HEX.happy }}>
              {ageDelta === 0
                ? "Right in line with your chronological age"
                : younger
                  ? `${Math.abs(ageDelta).toFixed(1)} years younger than your chronological age (${chronoAge})`
                  : `${ageDelta.toFixed(1)} years above your chronological age (${chronoAge})`}
            </p>
          </div>

          <label className="text-xs text-ink/60 flex flex-col">
            Your age
            <input
              type="number"
              min="13"
              max="100"
              value={profile.chronologicalAge}
              onChange={(e) => setProfile((p) => ({ ...p, chronologicalAge: Number(e.target.value) || 28 }))}
              className="ui-input mt-1 w-24 text-center"
            />
          </label>
        </div>

        <div className="mt-5 pt-4 border-t border-ink/10">
          <div className="flex items-center justify-between text-xs text-ink/60 mb-2">
            <span>Health Age history (rolling 7-day baseline)</span>
            <span>Dashed line = chronological age ({chronoAge})</span>
          </div>
          {healthAgeHistory.length >= 3 ? (
            <div className="h-44">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={healthAgeHistory} margin={{ top: 8, right: 12, bottom: 0, left: -16 }}>
                  <defs>
                    <linearGradient id="healthAgeGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor={MOOD_HEX.calm} stopOpacity={0.4} />
                      <stop offset="95%" stopColor={MOOD_HEX.calm} stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <XAxis dataKey="label" tick={{ fill: "rgb(var(--ink) / 0.55)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={["dataMin - 2", "dataMax + 2"]} tick={{ fill: "rgb(var(--ink) / 0.55)", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    formatter={(v) => [`${v} yrs`, "Health Age"]}
                    contentStyle={{
                      background: "rgb(var(--paper-raised))",
                      border: "1px solid rgb(var(--ink) / 0.15)",
                      borderRadius: 8,
                      fontSize: 11,
                    }}
                  />
                  <ReferenceLine y={chronoAge} stroke="rgb(var(--ink) / 0.35)" strokeDasharray="4 4" />
                  <Area type="monotone" dataKey="healthAge" stroke={MOOD_HEX.calm} strokeWidth={2.5} fill="url(#healthAgeGrad)" dot={false} activeDot={{ r: 5 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-xs text-ink/55 py-6 text-center">
              Log at least 3 days of health metrics to chart your Health Age over time.
            </p>
          )}
        </div>
      </div>

      <div className="ui-card rounded-2xl p-5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <div>
            <p className="ui-kicker">7 Longevity Categories</p>
            <h3 className="font-medium text-ink mt-1">What shapes your Health Age</h3>
          </div>
          <span className="text-xs text-ink/60">
            Composite score: <strong className="text-ink">{overallLongevityScore} / 100</strong>
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
          {pillars.map((p) => {
            const Icon = p.icon;
            const color = p.score >= 78 ? MOOD_HEX.calm : p.score >= 58 ? MOOD_HEX.happy : MOOD_HEX.angry;
            const isOpen = expandedPillar === p.id;
            return (
              <div key={p.id} className="rounded-xl border border-ink/10 p-3.5 bg-paper-sunken/30">
                <button type="button" onClick={() => setExpandedPillar(isOpen ? null : p.id)} className="w-full text-left">
                  <div className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 text-sm font-medium text-ink">
                      <Icon className="w-4 h-4" style={{ color }} />
                      {p.name}
                    </span>
                    <span className="text-sm font-semibold" style={{ color }}>
                      {p.score}
                    </span>
                  </div>
                  <div className="ui-bar-track h-1.5 rounded-full bg-ink/10 mt-2.5 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-300" style={{ width: `${p.score}%`, backgroundColor: color }} />
                  </div>
                  <p className="text-[11px] text-ink/60 mt-2">{p.summary}</p>
                </button>

                {isOpen && (
                  <div className="mt-3 pt-3 border-t border-ink/10 space-y-2">
                    <p className="text-[11px] text-ink/55">{p.source}</p>
                    {p.editable && (
                      <label className="block text-xs text-ink/75">
                        Adjust your self-check ({profile[p.profileField]}/100)
                        <input
                          type="range"
                          min="25"
                          max="100"
                          value={profile[p.profileField]}
                          onChange={(e) => setProfile((prev) => ({ ...prev, [p.profileField]: Number(e.target.value) }))}
                          className="w-full mt-1 accent-signal"
                        />
                      </label>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        <p className="text-[11px] text-ink/45 mt-4">
          Health Age is a personal wellness estimate derived from your Equoria habits and self-checks, not a clinical or medical diagnosis.
        </p>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. STATE OF MIND & MEDICATIONS TAB (Apple Health Mental Wellbeing + Meds)
// ---------------------------------------------------------------------------

const VALENCE_LEVELS = [
  { v: -3, label: "Very Unpleasant", color: "#c26d5c", emotions: ["Overwhelmed", "Drained", "Anxious", "Hopeless", "Angry"] },
  { v: -2, label: "Unpleasant", color: "#da8b5b", emotions: ["Stressed", "Frustrated", "Worried", "Lonely", "Tired"] },
  { v: -1, label: "Slightly Unpleasant", color: "#d4a26a", emotions: ["Uneasy", "Restless", "Distracted", "Meh", "Tense"] },
  { v: 0, label: "Neutral", color: "#8c96a4", emotions: ["Indifferent", "Steady", "Quiet", "Focused", "Reflective"] },
  { v: 1, label: "Slightly Pleasant", color: "#8eb184", emotions: ["Calm", "Content", "Hopeful", "Curious", "Relieved"] },
  { v: 2, label: "Pleasant", color: "#6ea88b", emotions: ["Happy", "Grateful", "Peaceful", "Energized", "Proud"] },
  { v: 3, label: "Very Pleasant", color: "#529b85", emotions: ["Joyful", "Inspired", "Passionate", "Excited", "Amazed"] },
];

const IMPACT_FACTORS = [
  "Sleep",
  "Fitness",
  "Work",
  "Family",
  "Friends",
  "Health",
  "Hobbies",
  "Weather",
  "Finances",
  "Mindfulness",
];

const MED_SCHEDULES = ["Morning", "Afternoon", "Evening", "Bedtime"];

export function IOS27StateOfMindAndMedsTab({ section = "all" } = {}) {
  const [kind, setKind] = useState("moment"); // "moment" | "daily"
  const [valenceIdx, setValenceIdx] = useState(4); // Slightly Pleasant default
  const [selectedEmotions, setSelectedEmotions] = useState([]);
  const [selectedFactors, setSelectedFactors] = useState([]);
  const [logs, setLogs] = useState(() => readJSON(STATE_OF_MIND_KEY, []));

  const [meds, setMeds] = useState(() =>
    readJSON(MEDS_KEY, [
      { id: "vitd-default", name: "Vitamin D3", dose: "2000 IU", schedule: "Morning", takenDates: {} },
      { id: "mag-default", name: "Magnesium Glycinate", dose: "200 mg", schedule: "Bedtime", takenDates: {} },
    ])
  );
  const [medName, setMedName] = useState("");
  const [medDose, setMedDose] = useState("");
  const [medSchedule, setMedSchedule] = useState("Morning");

  const todayKey = new Date().toISOString().slice(0, 10);

  useEffect(() => {
    writeJSON(STATE_OF_MIND_KEY, logs);
  }, [logs]);

  useEffect(() => {
    writeJSON(MEDS_KEY, meds);
  }, [meds]);

  const currentValence = VALENCE_LEVELS[valenceIdx] || VALENCE_LEVELS[3];

  function toggleChip(list, setter, item) {
    setter(list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);
  }

  function logStateOfMind() {
    const entry = {
      id: `${Date.now()}`,
      kind,
      valence: currentValence.v,
      label: currentValence.label,
      color: currentValence.color,
      emotions: selectedEmotions,
      factors: selectedFactors,
      timestamp: new Date().toISOString(),
    };
    setLogs((prev) => [entry, ...prev].slice(0, 40));
    setSelectedEmotions([]);
    setSelectedFactors([]);
  }

  function addMed(e) {
    e.preventDefault();
    if (!medName.trim()) return;
    setMeds((prev) => [
      ...prev,
      {
        id: `${Date.now()}`,
        name: medName.trim(),
        dose: medDose.trim() || "1 dose",
        schedule: medSchedule,
        takenDates: {},
      },
    ]);
    setMedName("");
    setMedDose("");
  }

  function toggleMedTaken(id) {
    setMeds((prev) =>
      prev.map((m) => {
        if (m.id !== id) return m;
        const next = { ...(m.takenDates || {}) };
        if (next[todayKey]) delete next[todayKey];
        else next[todayKey] = new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
        return { ...m, takenDates: next };
      })
    );
  }

  function deleteMed(id) {
    setMeds((prev) => prev.filter((m) => m.id !== id));
  }

  const takenCount = meds.filter((m) => m.takenDates?.[todayKey]).length;
  const adherencePct = meds.length ? Math.round((takenCount / meds.length) * 100) : 0;

  // Dynamic morphing orb styling inspired by Apple Health State of Mind
  const orbRadius =
    currentValence.v <= -2
      ? "38% 62% 55% 45% / 48% 42% 58% 52%"
      : currentValence.v === 0
        ? "50%"
        : "46% 54% 48% 52% / 52% 46% 54% 48%";

  return (
    <div className="space-y-4">
      {/* Apple Health State of Mind */}
      {(section === "all" || section === "mind") && (
      <div className="ui-card-hero p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="ui-kicker flex items-center gap-1.5">
              <Smile className="w-3.5 h-3.5 text-signal" />
              State of Mind
            </p>
            <h3 className="font-medium text-ink mt-1">Log an emotion or overall daily mood</h3>
          </div>
          <div className="inline-flex rounded-full bg-ink/5 p-1 text-xs">
            {[
              { id: "moment", label: "Momentary Emotion" },
              { id: "daily", label: "Daily Mood" },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setKind(opt.id)}
                className={`px-3 py-1 rounded-full transition ${
                  kind === opt.id ? "bg-paper-raised text-ink font-medium shadow-sm" : "text-ink/60 hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Morphing Orb + Valence Slider */}
        <div className="mt-5 flex flex-col items-center text-center">
          <div
            className="w-24 h-24 transition-all duration-500 flex items-center justify-center"
            style={{
              borderRadius: orbRadius,
              background: `radial-gradient(circle at 35% 30%, rgba(255,255,255,0.55), ${currentValence.color})`,
              boxShadow: `0 0 32px ${currentValence.color}55`,
            }}
          />
          <p className="text-lg font-medium mt-3" style={{ color: currentValence.color }}>
            {currentValence.label}
          </p>
          <div className="w-full max-w-md mt-3">
            <input
              type="range"
              min="0"
              max={VALENCE_LEVELS.length - 1}
              step="1"
              value={valenceIdx}
              onChange={(e) => {
                setValenceIdx(Number(e.target.value));
                setSelectedEmotions([]);
              }}
              className="w-full accent-signal"
              aria-label="Mood valence"
            />
            <div className="flex justify-between text-[10px] text-ink/50 mt-1">
              <span>Very Unpleasant</span>
              <span>Neutral</span>
              <span>Very Pleasant</span>
            </div>
          </div>
        </div>

        {/* Emotion Descriptors */}
        <div className="mt-5">
          <p className="text-xs text-ink/60 mb-2">What best describes this feeling?</p>
          <div className="flex flex-wrap gap-1.5">
            {currentValence.emotions.map((em) => {
              const active = selectedEmotions.includes(em);
              return (
                <button
                  key={em}
                  type="button"
                  onClick={() => toggleChip(selectedEmotions, setSelectedEmotions, em)}
                  className={`px-3 py-1.5 rounded-full text-xs border transition ${
                    active ? "text-white border-transparent" : "border-ink/15 bg-ink/5 text-ink/75 hover:bg-ink/10"
                  }`}
                  style={active ? { backgroundColor: currentValence.color } : undefined}
                >
                  {em}
                </button>
              );
            })}
          </div>
        </div>

        {/* Life Impact Factors */}
        <div className="mt-4">
          <p className="text-xs text-ink/60 mb-2">What's having the biggest impact?</p>
          <div className="flex flex-wrap gap-1.5">
            {IMPACT_FACTORS.map((f) => {
              const active = selectedFactors.includes(f);
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => toggleChip(selectedFactors, setSelectedFactors, f)}
                  className={`px-2.5 py-1 rounded-full text-xs border transition ${
                    active
                      ? "border-signal/60 bg-signal/15 text-ink font-medium"
                      : "border-ink/12 bg-paper-sunken/40 text-ink/65 hover:text-ink"
                  }`}
                >
                  {f}
                </button>
              );
            })}
          </div>
        </div>

        <div className="mt-5 flex items-center justify-between flex-wrap gap-3">
          <p className="text-xs text-ink/50">Timestamped automatically to the exact minute.</p>
          <button type="button" onClick={logStateOfMind} className="px-4 py-2.5 min-h-11 ui-button-primary text-sm">
            Log State of Mind
          </button>
        </div>

        {/* Recent State of Mind Timeline */}
        {logs.length > 0 && (
          <div className="mt-5 pt-4 border-t border-ink/10 space-y-2">
            <p className="ui-kicker">Recent check-ins</p>
            {logs.slice(0, 5).map((item) => (
              <div key={item.id} className="rounded-xl border border-ink/10 px-3.5 py-2.5 bg-paper-sunken/30 flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span className="w-3 h-3 rounded-full mt-1 shrink-0" style={{ backgroundColor: item.color }} />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{item.label}</span>
                      <span className="text-[10px] uppercase tracking-wider text-ink/50">
                        {item.kind === "daily" ? "Daily Mood" : "Moment"}
                      </span>
                      <span className="text-[11px] text-ink/45">
                        {new Date(item.timestamp).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                      </span>
                    </div>
                    {(item.emotions?.length > 0 || item.factors?.length > 0) && (
                      <p className="text-xs text-ink/65 mt-0.5">
                        {[...(item.emotions || []), ...(item.factors || []).map((f) => `#${f}`)].join(" · ")}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setLogs((prev) => prev.filter((x) => x.id !== item.id))}
                  className="p-1 text-ink/40 hover:text-danger shrink-0"
                  aria-label="Delete check-in"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
      )}

      {/* Apple Health Medications & Supplements */}
      {(section === "all" || section === "meds") && (
      <div className="ui-card rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="ui-kicker flex items-center gap-1.5">
              <Pill className="w-3.5 h-3.5 text-signal" />
              Medications & Supplements
            </p>
            <h3 className="font-medium text-ink mt-1">Daily log & schedule</h3>
          </div>
          <span className="text-xs text-ink/65">
            Today: <strong className="text-ink">{takenCount}/{meds.length} taken</strong> ({adherencePct}%)
          </span>
        </div>

        <div className="ui-bar-track h-1.5 rounded-full bg-ink/10 mt-3 overflow-hidden">
          <div className="h-full rounded-full transition-all duration-300" style={{ width: `${adherencePct}%`, backgroundColor: MOOD_HEX.calm }} />
        </div>

        <div className="space-y-2 mt-4">
          {meds.map((m) => {
            const takenAt = m.takenDates?.[todayKey];
            return (
              <div
                key={m.id}
                className="rounded-xl border border-ink/10 px-3.5 py-3 bg-paper-sunken/30 flex items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => toggleMedTaken(m.id)}
                    aria-pressed={Boolean(takenAt)}
                    className={`w-7 h-7 rounded-full border flex items-center justify-center transition shrink-0 ${
                      takenAt ? "border-transparent text-white" : "border-ink/25 text-transparent hover:border-ink/45"
                    }`}
                    style={takenAt ? { backgroundColor: MOOD_HEX.calm } : undefined}
                    title={takenAt ? "Mark as not taken" : "Mark as taken"}
                  >
                    <Check className="w-4 h-4" />
                  </button>
                  <div className="min-w-0">
                    <p className={`text-sm font-medium ${takenAt ? "line-through text-ink/55" : "text-ink"}`}>
                      {m.name} <span className="text-xs font-normal text-ink/55">· {m.dose}</span>
                    </p>
                    <p className="text-[11px] text-ink/50">
                      {m.schedule} {takenAt ? `· Taken at ${takenAt}` : "· Scheduled today"}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => deleteMed(m.id)}
                  className="p-1.5 text-ink/40 hover:text-danger transition shrink-0"
                  aria-label={`Remove ${m.name}`}
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>

        <form onSubmit={addMed} className="grid grid-cols-1 sm:grid-cols-[1.3fr_1fr_1fr_auto] gap-2 items-end mt-4 pt-4 border-t border-ink/10">
          <label className="text-xs text-ink/60">
            Name
            <input
              className="ui-input mt-1"
              value={medName}
              onChange={(e) => setMedName(e.target.value)}
              placeholder="e.g. Omega-3"
            />
          </label>
          <label className="text-xs text-ink/60">
            Dose
            <input
              className="ui-input mt-1"
              value={medDose}
              onChange={(e) => setMedDose(e.target.value)}
              placeholder="e.g. 1000 mg"
            />
          </label>
          <label className="text-xs text-ink/60">
            Schedule
            <select className="ui-input mt-1" value={medSchedule} onChange={(e) => setMedSchedule(e.target.value)}>
              {MED_SCHEDULES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </label>
          <button type="submit" className="px-4 py-2.5 min-h-11 ui-button-primary inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add
          </button>
        </form>
      </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. ASSESSMENTS & LABS TAB: At-Home Mobility Tests + Biomarker Tracker
// ---------------------------------------------------------------------------

const ASSESSMENT_DEFS = [
  {
    id: "balance",
    name: "Balance",
    prompt: "Single-leg stand (eyes open, seconds held steadily)",
    unit: "sec",
    placeholder: "35",
    hasTimer: true,
    scoreFn: (v) => clamp(Math.round((v / 45) * 100), 20, 100),
  },
  {
    id: "strength",
    name: "Strength",
    prompt: "30-second sit-to-stand or push-up reps",
    unit: "reps",
    placeholder: "18",
    scoreFn: (v) => clamp(Math.round((v / 22) * 100), 20, 100),
  },
  {
    id: "flexibility",
    name: "Flexibility",
    prompt: "Sit-and-reach comfort (1 = tight hamstrings, 10 = palms past toes)",
    unit: "/ 10",
    placeholder: "7",
    scoreFn: (v) => clamp(Math.round(v * 10), 10, 100),
  },
  {
    id: "mechanics",
    name: "Movement Mechanics",
    prompt: "Bodyweight squat & gait symmetry self-check (1–5)",
    unit: "/ 5",
    placeholder: "4",
    scoreFn: (v) => clamp(Math.round(v * 20), 20, 100),
  },
  {
    id: "vo2max",
    name: "Cardio · VO₂ Max",
    prompt: "Estimated VO₂ Max (from Apple Watch / wearable or 12-min run)",
    unit: "mL/kg/min",
    placeholder: "44",
    scoreFn: (v) => clamp(Math.round(((v - 22) / 30) * 100), 20, 100),
  },
];

const BIOMARKER_CATALOG = {
  ldl: {
    label: "LDL Cholesterol",
    unit: "mg/dL",
    optimal: [0, 100],
    borderline: [100, 129],
    explain: "Primary carrier of cholesterol to arteries; lower values support long-term cardiovascular health.",
  },
  hba1c: {
    label: "HbA1c",
    unit: "%",
    optimal: [4.0, 5.6],
    borderline: [5.7, 6.4],
    explain: "Reflects average blood sugar over the past 2–3 months — a core indicator of metabolic health.",
  },
  vitd: {
    label: "Vitamin D (25-OH)",
    unit: "ng/mL",
    optimal: [30, 80],
    borderline: [20, 29.9],
    explain: "Supports immune resilience, bone density, and mood regulation.",
  },
  ferritin: {
    label: "Ferritin (Iron stores)",
    unit: "ng/mL",
    optimal: [40, 200],
    borderline: [20, 39.9],
    explain: "Measures stored iron; low ferritin often shows up as fatigue or sluggish exercise recovery.",
  },
  glucose: {
    label: "Fasting Glucose",
    unit: "mg/dL",
    optimal: [70, 99],
    borderline: [100, 125],
    explain: "Baseline blood sugar after an 8–12 hour fast.",
  },
  hscrp: {
    label: "hs-CRP",
    unit: "mg/L",
    optimal: [0, 1.0],
    borderline: [1.01, 3.0],
    explain: "High-sensitivity C-reactive protein tracks low-grade systemic inflammation.",
  },
};

function classifyBiomarker(key, val) {
  const def = BIOMARKER_CATALOG[key];
  if (!def || !Number.isFinite(val)) return { status: "borderline", label: "Logged", color: MOOD_HEX.happy };
  if (val >= def.optimal[0] && val <= def.optimal[1]) return { status: "optimal", label: "Optimal", color: MOOD_HEX.calm };
  if (val >= def.borderline[0] && val <= def.borderline[1]) return { status: "borderline", label: "Borderline", color: MOOD_HEX.happy };
  return { status: "elevated", label: "Out of optimal", color: MOOD_HEX.angry };
}

export function IOS27AssessmentsLabsTab({ section = "all" } = {}) {
  const [assessments, setAssessments] = useState(() => readJSON(ASSESSMENTS_KEY, {}));
  const [drafts, setDrafts] = useState({});
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const timerRef = useRef(null);

  const [labs, setLabs] = useState(() => readJSON(LABS_KEY, []));
  const [labKey, setLabKey] = useState("ldl");
  const [labValue, setLabValue] = useState("");
  const [labDate, setLabDate] = useState(() => new Date().toISOString().slice(0, 10));

  useEffect(() => {
    writeJSON(ASSESSMENTS_KEY, assessments);
  }, [assessments]);

  useEffect(() => {
    writeJSON(LABS_KEY, labs);
  }, [labs]);

  useEffect(() => {
    if (!timerRunning) return undefined;
    timerRef.current = setInterval(() => {
      setElapsed((s) => Number((s + 0.1).toFixed(1)));
    }, 100);
    return () => clearInterval(timerRef.current);
  }, [timerRunning]);

  function stopAndUseTimer() {
    setTimerRunning(false);
    setDrafts((d) => ({ ...d, balance: String(Math.round(elapsed)) }));
  }

  function saveAssessment(def) {
    const raw = Number(drafts[def.id]);
    if (!Number.isFinite(raw) || raw <= 0) return;
    const score = def.scoreFn(raw);
    const tier = score >= 80 ? "Optimal" : score >= 58 ? "Solid" : "Building";
    setAssessments((prev) => ({
      ...prev,
      [def.id]: { value: raw, score, tier, updatedAt: new Date().toISOString() },
    }));
    setDrafts((d) => ({ ...d, [def.id]: "" }));
  }

  function addLab(e) {
    e.preventDefault();
    const num = Number(labValue);
    if (!Number.isFinite(num) || num <= 0) return;
    const cls = classifyBiomarker(labKey, num);
    const entry = {
      id: `${Date.now()}`,
      key: labKey,
      value: num,
      date: labDate,
      status: cls.status,
    };
    setLabs((prev) => [entry, ...prev]);
    setLabValue("");
  }

  function deleteLab(id) {
    setLabs((prev) => prev.filter((item) => item.id !== id));
  }

  return (
    <div className="space-y-4">
      {(section === "all" || section === "assessments") && (
      <div className="ui-card rounded-2xl p-5">
        <p className="ui-kicker">At-Home Assessments</p>
        <h3 className="font-medium text-ink mt-1">Mobility, strength & cardio self-checks</h3>
        <p className="text-xs text-ink/60 mt-1">
          Quick guided checks inspired by iOS 27.3 Health assessments. Saved results feed directly into your Movement Health longevity score.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-4">
          {ASSESSMENT_DEFS.map((def) => {
            const saved = assessments[def.id];
            const tierColor = saved?.score >= 80 ? MOOD_HEX.calm : saved?.score >= 58 ? MOOD_HEX.happy : MOOD_HEX.angry;
            return (
              <div key={def.id} className="rounded-xl border border-ink/10 p-4 bg-paper-sunken/30 flex flex-col justify-between gap-3">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-sm font-medium text-ink">{def.name}</h4>
                    {saved ? (
                      <span className="text-[11px] font-medium px-2 py-0.5 rounded-full" style={{ backgroundColor: `${tierColor}22`, color: tierColor }}>
                        {saved.tier} · {saved.value} {def.unit}
                      </span>
                    ) : (
                      <span className="text-[11px] text-ink/45">Not tested</span>
                    )}
                  </div>
                  <p className="text-xs text-ink/60 mt-1">{def.prompt}</p>

                  {def.hasTimer && (
                    <div className="mt-2.5 flex items-center gap-2">
                      <span className="font-mono text-sm text-ink font-medium w-14">{elapsed.toFixed(1)}s</span>
                      {!timerRunning ? (
                        <button
                          type="button"
                          onClick={() => setTimerRunning(true)}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg border border-ink/15 hover:bg-ink/5 text-ink"
                        >
                          <Play className="w-3 h-3" /> Start
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={stopAndUseTimer}
                          className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-lg bg-signal text-white"
                        >
                          <Square className="w-3 h-3" /> Stop & fill
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setTimerRunning(false);
                          setElapsed(0);
                        }}
                        className="p-1 text-ink/50 hover:text-ink"
                        title="Reset timer"
                        aria-label="Reset timer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={drafts[def.id] ?? ""}
                    onChange={(e) => setDrafts((d) => ({ ...d, [def.id]: e.target.value }))}
                    placeholder={`${def.placeholder} ${def.unit}`}
                    className="ui-input text-xs py-1.5 flex-1"
                  />
                  <button
                    type="button"
                    onClick={() => saveAssessment(def)}
                    className="px-3 py-1.5 rounded-xl bg-ink text-paper-raised text-xs font-medium hover:opacity-90 transition shrink-0"
                  >
                    Record
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      {(section === "all" || section === "labs") && (
      <div className="ui-card rounded-2xl p-5">
        <div className="flex items-center gap-2">
          <FlaskConical className="w-4 h-4 text-signal" />
          <p className="ui-kicker">Lab Results & Biomarkers</p>
        </div>
        <h3 className="font-medium text-ink mt-1">Track annual labs with plain-language context</h3>
        <p className="text-xs text-ink/60 mt-1">
          Add results from your lab report. Metabolic markers (LDL, HbA1c, Fasting Glucose) automatically inform your Longevity Metabolic Health score.
        </p>

        <form onSubmit={addLab} className="grid grid-cols-1 sm:grid-cols-[1.4fr_1fr_1fr_auto] gap-2 items-end mt-4">
          <label className="text-xs text-ink/60">
            Biomarker
            <select value={labKey} onChange={(e) => setLabKey(e.target.value)} className="ui-input mt-1">
              {Object.entries(BIOMARKER_CATALOG).map(([k, def]) => (
                <option key={k} value={k}>
                  {def.label} ({def.unit})
                </option>
              ))}
            </select>
          </label>
          <label className="text-xs text-ink/60">
            Result ({BIOMARKER_CATALOG[labKey].unit})
            <input
              type="number"
              step="any"
              min="0"
              value={labValue}
              onChange={(e) => setLabValue(e.target.value)}
              placeholder="e.g. 92"
              className="ui-input mt-1"
            />
          </label>
          <label className="text-xs text-ink/60">
            Date
            <input type="date" value={labDate} onChange={(e) => setLabDate(e.target.value)} className="ui-input mt-1" />
          </label>
          <button type="submit" className="px-4 py-2.5 min-h-11 ui-button-primary inline-flex items-center justify-center gap-1.5 whitespace-nowrap">
            <Plus className="w-4 h-4" /> Add lab
          </button>
        </form>

        {labs.length > 0 ? (
          <div className="mt-4 space-y-2.5">
            {labs.map((item) => {
              const def = BIOMARKER_CATALOG[item.key];
              if (!def) return null;
              const cls = classifyBiomarker(item.key, item.value);
              return (
                <div key={item.id} className="rounded-xl border border-ink/10 p-3.5 flex items-start justify-between gap-3 bg-paper-sunken/30">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium text-ink">{def.label}</span>
                      <span className="text-sm font-semibold" style={{ color: cls.color }}>
                        {item.value} {def.unit}
                      </span>
                      <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full font-medium" style={{ backgroundColor: `${cls.color}22`, color: cls.color }}>
                        {cls.label}
                      </span>
                      <span className="text-[11px] text-ink/45">{item.date}</span>
                    </div>
                    <p className="text-xs text-ink/65 mt-1 leading-relaxed">{def.explain}</p>
                    <p className="text-[11px] text-ink/45 mt-1">
                      Typical optimal reference: {def.optimal[0]}–{def.optimal[1]} {def.unit}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => deleteLab(item.id)}
                    className="p-1.5 text-ink/45 hover:text-danger transition shrink-0"
                    aria-label={`Delete ${def.label} entry`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-ink/50 mt-4">
            No lab results added yet — add LDL Cholesterol, HbA1c, Vitamin D, or Ferritin above to see reference bands and plain-language notes.
          </p>
        )}

        <p className="text-[11px] text-ink/45 mt-4">
          Reference ranges are general wellness benchmarks stored locally in your browser; always review lab results with your clinician.
        </p>
      </div>
      )}
    </div>
  );
}

const CARE_SUBTABS = [
  { id: "mind", label: "State of Mind", icon: Smile },
  { id: "meds", label: "Medications", icon: Pill },
  { id: "assessments", label: "Assessments", icon: Activity },
  { id: "labs", label: "Lab Results", icon: FlaskConical },
];

export function IOS27CareHubTab() {
  const [subTab, setSubTab] = useState("mind");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Care and check-in tools">
        {CARE_SUBTABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSubTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs sm:text-sm transition ${
                active
                  ? "border-signal/45 bg-signal/12 text-ink font-medium"
                  : "border-ink/12 bg-paper-raised text-ink/65 hover:text-ink hover:border-ink/25"
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-signal" />
              {t.label}
            </button>
          );
        })}
      </div>
      {(subTab === "mind" || subTab === "meds") && <IOS27StateOfMindAndMedsTab section={subTab} />}
      {(subTab === "assessments" || subTab === "labs") && <IOS27AssessmentsLabsTab section={subTab} />}
    </div>
  );
}

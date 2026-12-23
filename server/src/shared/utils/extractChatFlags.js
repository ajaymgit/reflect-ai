/**
 * Utility to extract actionable topics, emotional markers, and thematic flags
 * from chat conversations dynamically.
 */

function cleanTopic(raw) {
  if (!raw) return null;
  let topic = String(raw).trim().toLowerCase();
  topic = topic.replace(/^[.,!?;:\s]+|[.,!?;:\s]+$/g, "");
  topic = topic.replace(/^(?:my|our|a|an|the|about)\s+/i, "");
  const ignored = new Set([
    "it", "something", "things", "stuff", "life", "you", "me", "what", "day", "today", "now",
    "here", "there", "this", "that", "why", "how", "when", "where", "ok", "okay", "yes", "no"
  ]);
  if (ignored.has(topic) || topic.length < 2) return null;
  return topic;
}

const COMMON_PATTERNS = [
  { pattern: /\b(food addiction|binge eating|emotional eating|cravings?|hungry|food|eating)\b/i, flag: "food & eating" },
  { pattern: /\b(sex life|intimacy|sexual health|sexuality|sexual|masturbat\w*)\b/i, flag: "intimacy & sex life" },
  { pattern: /\b(c\+\+|coding|programming|debugging|software|developer|code|compiler|bug)\b/i, flag: "coding & technical" },
  { pattern: /\b(burnout|exhaustion|drained|overworked|overloaded)\b/i, flag: "burnout" },
  { pattern: /\b(panic attack|anxiety|anxious|overthinking|worried|nervous)\b/i, flag: "anxiety" },
  { pattern: /\b(depression|hopeless|numb|lonely|loneliness|isolated|alone)\b/i, flag: "emotional isolation" },
  { pattern: /\b(insomnia|sleep|tired|exhausted|nightmare)\b/i, flag: "sleep patterns" },
  { pattern: /\b(breakup|partner|dating|relationship|marriage|divorce|crush|girlfriend|boyfriend|ex)\b/i, flag: "relationships" },
  { pattern: /\b(career|job|boss|workplace|interview|promotion|salary|work)\b/i, flag: "career & work" },
  { pattern: /\b(family|parents?|mom|dad|mother|father|sibling|brother|sister)\b/i, flag: "family dynamics" },
  { pattern: /\b(money|finances?|debt|bills|savings|budget)\b/i, flag: "financial stress" },
  { pattern: /\b(gym|workout|fitness|weight|body image|appearance)\b/i, flag: "body & health" },
];

export function extractDeclaredTopic(message) {
  if (!message || typeof message !== "string") return null;
  // Normalize punctuation spacing so "I. wanna talk about" -> "I wanna talk about"
  const clean = message.trim().replace(/\.\s+/g, " ").replace(/[.,!?;:]+$/, "");

  // 1. "let's talk about X", "talk about X", "discuss X", "reflect on X", "wanna talk about X"
  let match = clean.match(
    /\b(?:let'?s|let us|can we|wanna|want to|i'?d like to|could we|i\s+wanna|i\s+want\s+to)?\s*(?:talk about|chat about|speak about|discuss|talk on|reflect on)\s+(.+)/i,
  );
  if (match) return cleanTopic(match[1]);

  // 2. "about X", "regarding X", "on X"
  match = clean.match(/^(?:about|regarding|on)\s+(.+)/i);
  if (match) return cleanTopic(match[1]);

  // 3. "my X" (e.g. "my sex life", "my food addiction", "my relationship", "my c++ code")
  match = clean.match(/^(?:my|our)\s+([a-zA-Z\s0-9+#-]{2,35})$/i);
  if (match) return cleanTopic(match[1]);

  // 4. "help me with X", "struggling with X", "dealing with X", "stuck on X"
  match = clean.match(
    /\b(?:help (?:me )?with|struggling with|dealing with|going through|frustrated with|worried about|stressed about|anxious about|thinking about|trouble with|stuck on)\s+(.+)/i,
  );
  if (match) return cleanTopic(match[1]);

  // 5. Short standalone topic keywords: "food", "food addiction", "c++", "sex life", "breakup", "coding"
  const lower = clean.toLowerCase();
  for (const { pattern, flag } of COMMON_PATTERNS) {
    if (pattern.test(lower) && clean.split(/\s+/).length <= 4) {
      return flag;
    }
  }

  // 6. Direct feeling statements: "feel hungry", "feel anxious", "feel tired"
  const feelMatch = clean.match(/\b(?:feel|feeling)\s+([a-zA-Z\s-]{3,25})\b/i);
  if (feelMatch) {
    const rawFeel = cleanTopic(feelMatch[1]);
    if (rawFeel) return rawFeel;
  }

  return null;
}

export function extractChatFlags(userMessage, limit = 3) {
  if (!userMessage || typeof userMessage !== "string") return [];
  const flags = new Set();

  const declared = extractDeclaredTopic(userMessage);
  if (declared) {
    flags.add(declared);
  }

  for (const { pattern, flag } of COMMON_PATTERNS) {
    if (pattern.test(userMessage)) {
      flags.add(flag);
      if (flags.size >= limit) break;
    }
  }

  return Array.from(flags).slice(0, limit);
}

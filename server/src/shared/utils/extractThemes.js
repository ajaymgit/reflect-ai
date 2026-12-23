// Lightweight, deterministic keyword extraction for a single journal entry.
// Designed to surface user-specific entities, people, places, routines, and
// concrete topics (e.g., "ananya", "appa", "coffee", "balcony", "engineering")
// rather than generic English adverbs, prepositions, calendar words, or filler verbs.

const STOPWORDS = new Set([
  // Core function words, pronouns, determiners, prepositions, conjunctions
  "the", "a", "an", "and", "to", "i", "of", "in", "it", "is", "for", "but",
  "not", "you", "she", "him", "her", "his", "they", "them", "we", "us", "my",
  "me", "so", "on", "at", "as", "if", "or", "be", "am", "are", "was", "were",
  "been", "being", "have", "has", "had", "having", "do", "does", "did", "doing",
  "done", "will", "would", "could", "should", "shall", "might", "must", "can",
  "with", "that", "this", "these", "those", "from", "which", "who", "whom",
  "whose", "what", "when", "where", "why", "how", "than", "then", "there",
  "here", "into", "onto", "upon", "over", "under", "above", "below", "about",
  "around", "across", "through", "throughout", "between", "among", "behind",
  "beside", "beyond", "inside", "outside", "within", "without", "toward",
  "towards", "along", "against", "during", "since", "until", "till", "after",
  "before", "while", "whilst", "because", "although", "though", "unless",
  "whether", "despite", "except", "both", "each", "every", "either", "neither",
  "some", "any", "none", "many", "much", "more", "most", "less", "least",
  "few", "several", "such", "other", "others", "another", "same", "else",
  "down", "away", "back", "again", "once", "twice", "also", "even", "ever",
  "still", "just", "only", "very", "quite", "rather", "pretty", "almost",
  "already", "always", "never", "often", "sometimes", "usually", "maybe",
  "perhaps", "probably", "soon", "later", "earlier", "now", "yet", "too",
  "myself", "yourself", "himself", "herself", "itself", "ourselves", "themselves",
  "something", "anything", "everything", "nothing", "someone", "somebody",
  "anybody", "anyone", "everyone", "everybody", "nobody", "somewhere",
  "anywhere", "everywhere", "nowhere", "whatever", "whenever", "wherever",
  "however", "therefore", "otherwise", "instead", "anyway", "anyhow", "anymore",
  // Contractions (split on apostrophe)
  "don", "doesn", "didn", "isn", "aren", "wasn", "weren", "hasn", "haven",
  "hadn", "won", "wouldn", "couldn", "shouldn", "cant", "cannot", "lets",
  "gonna", "wanna", "gotta", "kinda", "sorta", "yeah", "okay", "sure",
  // Calendar, time units, and temporal words
  "today", "yesterday", "tomorrow", "tonight", "morning", "afternoon", "evening",
  "night", "midnight", "noon", "day", "days", "daily", "week", "weeks", "weekly",
  "weekend", "weekends", "weekday", "month", "months", "monthly", "year", "years",
  "yearly", "hour", "hours", "minute", "minutes", "second", "seconds", "moment",
  "moments", "time", "times", "period", "phase", "stage", "past", "future",
  "recent", "early", "late", "january", "february", "march", "april", "may",
  "june", "july", "august", "september", "october", "november", "december",
  "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday",
  // Numbers, quantities, generic nouns & measurements
  "zero", "one", "two", "three", "four", "five", "six", "seven", "eight",
  "nine", "ten", "eleven", "twelve", "twenty", "thirty", "forty", "fifty",
  "hundred", "thousand", "first", "third", "fourth", "fifth", "last", "next",
  "previous", "half", "quarter", "whole", "entire", "single", "double", "triple",
  "couple", "pair", "dozen", "average", "total", "number", "numbers", "amount",
  "level", "levels", "rate", "count", "score", "percent", "thing", "things",
  "stuff", "kind", "sort", "type", "form", "part", "parts", "piece", "pieces",
  "point", "points", "side", "sides", "place", "places", "area", "spot",
  "line", "lines", "edge", "middle", "front", "corner", "way", "ways", "case",
  "fact", "idea", "reason", "sense", "mind", "head", "hand", "hands", "eyes",
  "face", "voice", "word", "words", "note", "notes", "list", "plan", "plans",
  "step", "steps", "round", "little", "bit", "lot", "lots", "rest", "end",
  "start", "beginning", "change", "changes", "issue", "problem", "question",
  "answer", "detail", "details", "example", "version", "state", "status",
  // Generic everyday verbs & verb forms
  "feel", "feels", "felt", "feeling", "feelings", "think", "thinks", "thought",
  "thoughts", "thinking", "know", "knows", "knew", "known", "knowing",
  "want", "wants", "wanted", "wanting", "need", "needs", "needed", "needing",
  "like", "likes", "liked", "liking", "love", "loves", "loved", "hate", "hated",
  "make", "makes", "made", "making", "take", "takes", "took", "taken", "taking",
  "give", "gives", "gave", "given", "giving", "get", "gets", "got", "gotten",
  "getting", "go", "goes", "went", "gone", "going", "come", "comes", "came",
  "coming", "see", "sees", "saw", "seen", "seeing", "look", "looks", "looked",
  "looking", "watch", "watched", "watching", "hear", "hears", "heard", "hearing",
  "listen", "listened", "listening", "say", "says", "said", "saying", "tell",
  "tells", "told", "telling", "talk", "talks", "talked", "talking", "speak",
  "spoke", "spoken", "ask", "asks", "asked", "asking", "call", "calls", "called",
  "calling", "reply", "replied", "answer", "answered", "mention", "mentioned",
  "explain", "explained", "share", "shared", "show", "shows", "showed", "shown",
  "find", "finds", "found", "finding", "keep", "keeps", "kept", "keeping",
  "hold", "holds", "held", "holding", "leave", "leaves", "left", "leaving",
  "bring", "brings", "brought", "put", "puts", "putting", "set", "sets", "setting",
  "turn", "turns", "turned", "turning", "move", "moves", "moved", "moving",
  "start", "starts", "started", "starting", "begin", "began", "begun", "stop",
  "stops", "stopped", "stopping", "finish", "finished", "finishing", "continue",
  "continued", "try", "tries", "tried", "trying", "use", "uses", "used", "using",
  "work", "works", "worked", "working", "play", "plays", "played", "playing",
  "live", "lives", "lived", "living", "stay", "stays", "stayed", "staying",
  "sit", "sits", "sat", "sitting", "stand", "stood", "standing", "walk", "walks",
  "walked", "walking", "run", "runs", "ran", "running", "sleep", "sleeps", "slept",
  "sleeping", "asleep", "wake", "wakes", "woke", "woken", "waking", "open",
  "opened", "opening", "close", "closed", "closing", "seem", "seems", "seemed",
  "appear", "appeared", "become", "becomes", "became", "happen", "happens",
  "happened", "happening", "mean", "means", "meant", "meaning", "guess", "guessed",
  "hope", "hopes", "hoped", "hoping", "wish", "wished", "remember", "remembered",
  "forget", "forgot", "forgotten", "realize", "realized", "notice", "noticed",
  "decide", "decided", "believe", "believed", "understand", "understood",
  "wonder", "wondered", "expect", "expected", "wait", "waits", "waited", "waiting",
  "spend", "spends", "spent", "spending", "pass", "passed", "passing", "reach",
  "reached", "return", "returned", "arrive", "arrived", "drop", "dropped",
  "pick", "picked", "picking", "pull", "pulled", "push", "pushed", "check",
  "checked", "checking", "add", "added", "adding", "agree", "agreed", "agrees",
  "agreeing", "help", "helps", "helped", "helping", "miss", "missed", "missing",
  "matter", "mattered", "matters", "save", "saved", "saving", "send", "sent",
  "read", "reads", "reading", "write", "writes", "wrote", "written", "writing",
  "built", "build", "fixed", "broke", "broken", "settled", "ended", "kept",
  // Generic adjectives & states
  "good", "better", "best", "bad", "worse", "worst", "fine", "nice", "great",
  "small", "little", "large", "huge", "tiny", "long", "short", "high", "low",
  "full", "empty", "near", "far", "right", "wrong", "true", "false", "real",
  "actual", "main", "major", "minor", "extra", "enough", "worth", "hard", "easy",
  "simple", "clear", "dark", "bright", "warm", "cold", "heavy", "light", "quiet",
  "loud", "fast", "slow", "rough", "smooth", "tough", "normal", "usual", "weird",
  "strange", "random", "certain", "particular", "various", "specific", "general",
  "available", "different", "similar", "possible", "impossible", "able", "unable",
  "ready", "busy", "free", "tired", "exhausted", "calm", "happy", "sad", "angry",
  "stressed", "reflective", "grateful", "anxious", "worried", "excited", "proud",
  "guilty", "lonely", "bored", "stuck", "lost", "awful", "terrible", "amazing",
  "wonderful", "horrible", "complete", "completely", "honest", "basic", "literal",
  "definite", "sudden", "quick", "exact", "direct", "current", "constant",
]);

// Words ending in -ly that ARE concrete nouns/entities (not generic adverbs)
const KEEP_LY_WORDS = new Set([
  "family", "italy", "sicily", "lily", "belly", "jelly", "rally", "alley", "trolley", "volley", "holly", "molly", "emily", "kelly", "sally", "billy", "willy",
]);

export function isGenericThemeWord(word) {
  const w = String(word || "").trim().toLowerCase();
  if (w.length < 4) return true;
  if (STOPWORDS.has(w)) return true;
  // Filter generic English -ly adverbs (e.g. completely, suddenly, honestly, quietly)
  if (w.endsWith("ly") && w.length >= 6 && !KEEP_LY_WORDS.has(w)) return true;
  return false;
}

/**
 * Extracts up to `limit` distinct, user-specific keywords from a single
 * journal entry's text. Proper nouns (mid-sentence capitalized words like
 * people, places, and personal projects) receive a specificity boost so
 * personal entities rise above generic vocabulary.
 */
export function extractThemes(content, limit = 3) {
  const raw = String(content || "");
  const allWords = raw.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  if (allWords.length < 5) return [];

  // Identify likely proper nouns: words capitalized mid-sentence (not right
  // after start-of-text, newline, or sentence-ending punctuation).
  const properNouns = new Set();
  const sentences = raw.split(/(?:[.!?\n]+)\s*/);
  for (const sentence of sentences) {
    const tokens = sentence.trim().match(/[A-Za-z]+/g) || [];
    for (let i = 1; i < tokens.length; i++) {
      const tok = tokens[i];
      if (/^[A-Z][a-z]{2,}$/.test(tok)) {
        const lower = tok.toLowerCase();
        if (!isGenericThemeWord(lower)) {
          properNouns.add(lower);
        }
      }
    }
  }

  const scores = {};
  for (const w of allWords) {
    if (isGenericThemeWord(w)) continue;
    const weight = properNouns.has(w) ? 2.2 : 1;
    scores[w] = (scores[w] || 0) + weight;
  }

  return Object.entries(scores)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, limit)
    .map(([word]) => word);
}

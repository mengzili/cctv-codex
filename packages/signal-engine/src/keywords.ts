export type Severity = "info" | "warning" | "error" | "critical";

export interface KeywordRule {
  term: string;
  weight: number;
  severity?: Severity;
}

export interface SignalText {
  text: string;
  timestamp?: number;
}

export interface KeywordScoreOptions {
  now?: number;
  halfLifeMs?: number;
  stopwords?: Iterable<string>;
  severityBoosts?: Partial<Record<Severity, number>>;
}

export interface KeywordMatch {
  term: string;
  count: number;
  weight: number;
  severity: Severity;
  decay: number;
  score: number;
}

export interface KeywordScoreResult {
  score: number;
  matches: KeywordMatch[];
}

const DEFAULT_SEVERITY_BOOSTS: Record<Severity, number> = {
  info: 1,
  warning: 1.25,
  error: 2,
  critical: 3
};

export function scoreKeywords(
  input: string | SignalText | SignalText[],
  rules: KeywordRule[],
  options: KeywordScoreOptions = {}
): KeywordScoreResult {
  const entries = normalizeInput(input);
  const now = options.now ?? Date.now();
  const halfLifeMs = options.halfLifeMs ?? Number.POSITIVE_INFINITY;
  const stopwords = normalizeStopwords(options.stopwords);
  const severityBoosts = { ...DEFAULT_SEVERITY_BOOSTS, ...options.severityBoosts };
  const matches = new Map<string, KeywordMatch>();

  for (const entry of entries) {
    const tokens = tokenize(entry.text, stopwords);
    if (tokens.length === 0) {
      continue;
    }

    const decay = calculateDecay(entry.timestamp, now, halfLifeMs);

    for (const rule of rules) {
      const ruleTokens = tokenize(rule.term, stopwords);
      if (ruleTokens.length === 0 || rule.weight <= 0) {
        continue;
      }

      const count = countPhrase(tokens, ruleTokens);
      if (count === 0) {
        continue;
      }

      const severity = rule.severity ?? "info";
      const score = count * rule.weight * severityBoosts[severity] * decay;
      const existing = matches.get(rule.term);

      if (existing) {
        existing.count += count;
        existing.score += score;
        existing.decay = Math.max(existing.decay, decay);
      } else {
        matches.set(rule.term, {
          term: rule.term,
          count,
          weight: rule.weight,
          severity,
          decay,
          score
        });
      }
    }
  }

  const orderedMatches = [...matches.values()].sort((left, right) => right.score - left.score);

  return {
    score: orderedMatches.reduce((total, match) => total + match.score, 0),
    matches: orderedMatches
  };
}

function normalizeInput(input: string | SignalText | SignalText[]): SignalText[] {
  if (typeof input === "string") {
    return [{ text: input }];
  }

  if (Array.isArray(input)) {
    return input;
  }

  return [input];
}

function normalizeStopwords(stopwords: Iterable<string> | undefined): Set<string> {
  return new Set([...stopwords ?? []].map((word) => word.toLowerCase()));
}

function tokenize(text: string, stopwords: Set<string>): string[] {
  const tokens = text.toLowerCase().match(/[a-z0-9]+/g) ?? [];
  return tokens.filter((token) => !stopwords.has(token));
}

function countPhrase(tokens: string[], phrase: string[]): number {
  let count = 0;

  for (let index = 0; index <= tokens.length - phrase.length; index += 1) {
    if (phrase.every((token, offset) => tokens[index + offset] === token)) {
      count += 1;
    }
  }

  return count;
}

function calculateDecay(timestamp: number | undefined, now: number, halfLifeMs: number): number {
  if (timestamp === undefined || !Number.isFinite(halfLifeMs)) {
    return 1;
  }

  const ageMs = Math.max(0, now - timestamp);
  return 0.5 ** (ageMs / halfLifeMs);
}

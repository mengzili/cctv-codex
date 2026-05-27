import type { KeywordScoreResult, Severity } from "./keywords.js";
import type { TokenGauge } from "./gauges.js";
import type { StatusState } from "./status.js";

export interface Incident {
  type: "keyword" | "status" | "token";
  severity: Severity;
  message: string;
  score?: number;
}

export interface IncidentInput {
  keywords?: KeywordScoreResult;
  keywordThreshold?: number;
  status?: StatusState;
  tokens?: TokenGauge;
}

export function detectIncidents(input: IncidentInput): Incident[] {
  const incidents: Incident[] = [];

  if (input.keywords && input.keywords.score >= (input.keywordThreshold ?? 5)) {
    const strongestMatch = input.keywords.matches[0];
    incidents.push({
      type: "keyword",
      severity: strongestMatch?.severity ?? "warning",
      message: strongestMatch ? `Keyword threshold reached by "${strongestMatch.term}"` : "Keyword threshold reached",
      score: input.keywords.score
    });
  }

  if (input.status?.status === "error") {
    incidents.push({
      type: "status",
      severity: "error",
      message: input.status.lastText ?? "Run entered error state"
    });
  } else if (input.status?.status === "warning") {
    incidents.push({
      type: "status",
      severity: "warning",
      message: input.status.lastText ?? "Run entered warning state"
    });
  }

  if (input.tokens?.status === "critical") {
    incidents.push({
      type: "token",
      severity: "critical",
      message: "Token budget exhausted"
    });
  } else if (input.tokens?.status === "warning") {
    incidents.push({
      type: "token",
      severity: "warning",
      message: "Token budget nearing limit"
    });
  }

  return incidents;
}

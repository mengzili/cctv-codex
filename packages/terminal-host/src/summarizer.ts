import type { FeedSummary, Incident as ProtocolIncident, Keyword } from "@cctv/protocol";
import {
  calculateProgressGauge,
  calculateTokenGauge,
  detectIncidents,
  initialStatusState,
  reduceStatus,
  scoreKeywords,
  type StatusEvent,
  type StatusState
} from "@cctv/signal-engine";

export interface SessionSignalState {
  status: StatusState;
  startedAt: number;
  lastActivityAt: number;
  chunks: Array<{ text: string; timestamp: number }>;
  toolCount: number;
  completedSteps: number;
  totalSteps: number;
}

export interface SummaryInput {
  feedId: string;
  sessionId: string;
  cameraId: string;
  repo: string;
  branch?: string;
  terminalPreview: string;
  state: SessionSignalState;
  now: number;
}

const KEYWORD_RULES = [
  { term: "npm", weight: 2 },
  { term: "pnpm", weight: 2 },
  { term: "yarn", weight: 2 },
  { term: "vitest", weight: 3, severity: "info" as const },
  { term: "tsc", weight: 3 },
  { term: "apply_patch", weight: 3, severity: "info" as const },
  { term: "error", weight: 4, severity: "error" as const },
  { term: "failed", weight: 4, severity: "error" as const },
  { term: "fatal", weight: 5, severity: "critical" as const },
  { term: "permission", weight: 4, severity: "warning" as const },
  { term: "blocked", weight: 4, severity: "warning" as const },
  { term: "question", weight: 3, severity: "warning" as const },
  { term: "test", weight: 2 },
  { term: "src", weight: 1.5 }
];

const STOPWORDS = new Set(["the", "and", "for", "with", "that", "this", "from", "into", "you", "are", "was"]);

export function createInitialSignalState(now = Date.now()): SessionSignalState {
  return {
    status: initialStatusState,
    startedAt: now,
    lastActivityAt: now,
    chunks: [],
    toolCount: 0,
    completedSteps: 0,
    totalSteps: 6
  };
}

export function applySignalEvent(state: SessionSignalState, event: StatusEvent): SessionSignalState {
  const timestamp = event.timestamp ?? Date.now();
  const status = reduceStatus(state.status, event);
  const next: SessionSignalState = {
    ...state,
    status,
    lastActivityAt: timestamp
  };

  if (event.type === "pty") {
    next.chunks = [...state.chunks, { text: event.text, timestamp }].slice(-80);
    next.completedSteps = inferCompletedSteps(event.text, next.completedSteps);
  } else if (event.type === "completed") {
    next.completedSteps = next.totalSteps;
  } else if (event.type === "tokens") {
    next.chunks = state.chunks;
  }

  return next;
}

export function applyStructuredEvent(state: SessionSignalState, event: CodexJsonlSignal): SessionSignalState {
  const timestamp = event.timestamp ?? Date.now();
  if (event.kind === "token_count") {
    return applySignalEvent(state, {
      type: "tokens",
      used: event.used ?? 0,
      budget: event.budget,
      timestamp
    });
  }
  if (event.kind === "tool_call") {
    return {
      ...applySignalEvent(state, {
        type: "pty",
        text: `${event.tool} ${event.command ?? ""}`,
        timestamp
      }),
      toolCount: state.toolCount + 1
    };
  }
  if (event.kind === "completed") {
    return applySignalEvent(state, { type: "completed", timestamp });
  }
  if (event.kind === "failed") {
    return applySignalEvent(state, { type: "failed", message: event.message, timestamp });
  }
  return applySignalEvent(state, { type: "pty", text: event.text, timestamp });
}

export function buildFeedSummary(input: SummaryInput): FeedSummary {
  const keywordResult = scoreKeywords(input.state.chunks, KEYWORD_RULES, {
    now: input.now,
    halfLifeMs: 10 * 60 * 1000,
    stopwords: STOPWORDS
  });
  const progress = calculateProgressGauge({
    completed: input.state.completedSteps,
    total: input.state.totalSteps
  });
  const tokens = calculateTokenGauge({
    used: input.state.status.tokensUsed ?? 0,
    budget: input.state.status.tokenBudget
  });
  const incidents = detectIncidents({
    keywords: keywordResult,
    keywordThreshold: 6,
    status: input.state.status,
    tokens
  });

  return {
    feedId: input.feedId,
    sessionId: input.sessionId,
    cameraId: input.cameraId,
    repo: input.repo,
    branch: input.branch,
    state: mapState(input.state.status.status, input.terminalPreview),
    keywords: keywordResult.matches.slice(0, 10).map(toProtocolKeyword),
    progress: {
      value: progress.percent,
      confidence: input.state.status.status === "success" ? 1 : 0.55,
      label: progress.status
    },
    tokens:
      tokens.status === "unknown"
        ? undefined
        : {
            value: tokens.percent ?? 0,
            label: tokens.status
          },
    activity: {
      value: Math.min(100, Math.round((input.state.chunks.length + input.state.toolCount * 2) * 4)),
      label: `${input.state.chunks.length} frames`
    },
    incidents: incidents.map((incident, index): ProtocolIncident => ({
      id: `${input.sessionId}-incident-${index}`,
      severity: incident.severity === "error" ? "critical" : incident.severity,
      title: incident.message,
      createdAt: input.now,
      expandText: incident.severity !== "info"
    })),
    terminalPreview: input.terminalPreview,
    bulkText: shouldExpandBulkText(input.terminalPreview) ? input.terminalPreview : undefined,
    elapsedMs: input.now - input.state.startedAt,
    lastActivityAt: input.state.lastActivityAt,
    updatedAt: input.now
  };
}

export interface CodexJsonlSignal {
  kind: "token_count" | "tool_call" | "subagent" | "completed" | "failed" | "text";
  timestamp?: number;
  used?: number;
  budget?: number;
  tool?: string;
  command?: string;
  subagentId?: string;
  subagentName?: string;
  subagentStatus?: string;
  message?: string;
  text: string;
}

export function parseCodexJsonlLine(line: string): CodexJsonlSignal | undefined {
  if (!line.trim()) {
    return undefined;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(line);
  } catch {
    return { kind: "text", text: line };
  }

  if (!parsed || typeof parsed !== "object") {
    return undefined;
  }

  const record = parsed as Record<string, unknown>;
  const type = String(record.type ?? record.event ?? record.kind ?? "");
  const timestamp = parseTimestamp(record.timestamp ?? record.time ?? record.created_at);
  const text = JSON.stringify(record);

  if (type.includes("token") || "token_count" in record || "tokens" in record) {
    const tokenRecord = (record.token_count ?? record.tokens ?? record) as Record<string, unknown>;
    return {
      kind: "token_count",
      timestamp,
      used: readNumber(tokenRecord.used ?? tokenRecord.total ?? tokenRecord.input_tokens),
      budget: readNumber(tokenRecord.budget ?? tokenRecord.limit ?? tokenRecord.context_window),
      text
    };
  }

  if (type.includes("tool") || "tool" in record || "command" in record) {
    return {
      kind: "tool_call",
      timestamp,
      tool: String(record.tool ?? record.name ?? "tool"),
      command: typeof record.command === "string" ? record.command : undefined,
      text
    };
  }

  if (type.includes("subagent") || type.includes("agent")) {
    const agentRecord = (record.subagent ?? record.agent ?? record) as Record<string, unknown>;
    return {
      kind: "subagent",
      timestamp,
      subagentId: readString(agentRecord.id ?? agentRecord.agent_id ?? agentRecord.session_id ?? agentRecord.name),
      subagentName: readString(agentRecord.name ?? agentRecord.nickname ?? agentRecord.label ?? record.name),
      subagentStatus: readString(agentRecord.status ?? agentRecord.state ?? record.status ?? record.state),
      message: readString(record.message ?? agentRecord.message),
      text
    };
  }

  if (type.includes("complete") || type.includes("final")) {
    return { kind: "completed", timestamp, text };
  }

  if (type.includes("fail") || type.includes("error")) {
    return {
      kind: "failed",
      timestamp,
      message: String(record.message ?? record.error ?? text),
      text
    };
  }

  return { kind: "text", timestamp, text };
}

function inferCompletedSteps(text: string, current: number): number {
  const normalized = text.toLowerCase();
  if (/\b(final|done|complete|success|passed)\b/.test(normalized)) {
    return 6;
  }
  if (/\b(test|verify|vitest|tsc)\b/.test(normalized)) {
    return Math.max(current, 5);
  }
  if (/\b(apply_patch|write|edit|update)\b/.test(normalized)) {
    return Math.max(current, 4);
  }
  if (/\b(plan|todo)\b/.test(normalized)) {
    return Math.max(current, 3);
  }
  if (/\b(read|inspect|search|rg)\b/.test(normalized)) {
    return Math.max(current, 2);
  }
  return Math.max(current, 1);
}

function mapState(status: string, preview: string): FeedSummary["state"] {
  const text = preview.toLowerCase();
  if (status === "error") {
    return "FAILED";
  }
  if (status === "success") {
    return "DONE";
  }
  if (/\b(question|approve|input|continue\?)\b/.test(text)) {
    return "ASKING";
  }
  if (/\b(test|npm|node|powershell|running|install)\b/.test(text)) {
    return "RUNNING";
  }
  if (/\b(apply_patch|edit|write|modified)\b/.test(text)) {
    return "EDITING";
  }
  if (/\b(plan|todo)\b/.test(text)) {
    return "PLANNING";
  }
  if (/\b(read|inspect|rg|files)\b/.test(text)) {
    return "READING";
  }
  return status === "idle" ? "IDLE" : "RUNNING";
}

function toProtocolKeyword(match: { term: string; score: number; severity: string }): Keyword {
  const kind = match.severity === "error" || match.severity === "critical" ? "error" : match.term.includes("/") ? "path" : "term";
  return {
    term: match.term,
    weight: Math.round(match.score),
    kind
  };
}

function shouldExpandBulkText(text: string): boolean {
  return /\b(question|approval|required|failed|error|exception|stack trace|blocked|diagnostic)\b/i.test(text);
}

function parseTimestamp(value: unknown): number | undefined {
  if (typeof value === "number") {
    return value;
  }
  if (typeof value === "string") {
    const parsed = Date.parse(value);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return undefined;
}

function readNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function readString(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}

export type RunStatus = "idle" | "running" | "success" | "warning" | "error";

export interface StatusState {
  status: RunStatus;
  lastText?: string;
  exitCode?: number;
  progress?: number;
  tokensUsed?: number;
  tokenBudget?: number;
  updatedAt?: number;
}

export type StatusEvent =
  | { type: "pty"; text: string; timestamp?: number }
  | { type: "started"; timestamp?: number }
  | { type: "completed"; exitCode?: number; timestamp?: number }
  | { type: "failed"; message?: string; exitCode?: number; timestamp?: number }
  | { type: "warning"; message: string; timestamp?: number }
  | { type: "progress"; completed: number; total: number; timestamp?: number }
  | { type: "tokens"; used: number; budget?: number; timestamp?: number };

export const initialStatusState: StatusState = {
  status: "idle"
};

export function reduceStatus(state: StatusState, event: StatusEvent): StatusState {
  switch (event.type) {
    case "pty":
      return reducePtyText(state, event.text, event.timestamp);
    case "started":
      return { ...state, status: "running", updatedAt: event.timestamp };
    case "completed": {
      const exitCode = event.exitCode ?? 0;
      return {
        ...state,
        status: exitCode === 0 ? "success" : "error",
        exitCode,
        updatedAt: event.timestamp
      };
    }
    case "failed":
      return {
        ...state,
        status: "error",
        lastText: event.message ?? state.lastText,
        exitCode: event.exitCode,
        updatedAt: event.timestamp
      };
    case "warning":
      return {
        ...state,
        status: state.status === "error" ? "error" : "warning",
        lastText: event.message,
        updatedAt: event.timestamp
      };
    case "progress":
      return {
        ...state,
        progress: event.total <= 0 ? 0 : clamp01(event.completed / event.total),
        updatedAt: event.timestamp
      };
    case "tokens":
      return {
        ...state,
        tokensUsed: Math.max(0, event.used),
        tokenBudget: event.budget ?? state.tokenBudget,
        updatedAt: event.timestamp
      };
  }
}

export function reduceStatusEvents(events: StatusEvent[], initialState: StatusState = initialStatusState): StatusState {
  return events.reduce(reduceStatus, initialState);
}

function reducePtyText(state: StatusState, text: string, timestamp: number | undefined): StatusState {
  const normalized = text.toLowerCase();
  let status = state.status;

  if (/\b(error|failed|fatal|exception)\b/.test(normalized)) {
    status = "error";
  } else if (/\b(warn|warning|deprecated)\b/.test(normalized) && status !== "error") {
    status = "warning";
  } else if (/\b(done|success|completed|passed)\b/.test(normalized) && status !== "error" && status !== "warning") {
    status = "success";
  } else if (status === "idle") {
    status = "running";
  }

  return {
    ...state,
    status,
    lastText: text,
    updatedAt: timestamp
  };
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

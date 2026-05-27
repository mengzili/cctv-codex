export type SessionId = string;

export type FeedId = string;

export type CctvState =
  | "STARTING"
  | "READING"
  | "PLANNING"
  | "EDITING"
  | "RUNNING"
  | "ASKING"
  | "FAILED"
  | "DONE"
  | "IDLE";

export type IncidentSeverity = "info" | "warning" | "critical";

export interface Keyword {
  term: string;
  weight: number;
  kind: "path" | "command" | "tool" | "error" | "test" | "status" | "term";
}

export interface GaugeValue {
  value: number;
  confidence?: number;
  label?: string;
}

export interface Incident {
  id: string;
  severity: IncidentSeverity;
  title: string;
  detail?: string;
  createdAt: number;
  expandText?: boolean;
}

export interface TerminalFrame {
  sessionId: SessionId;
  seq: number;
  text: string;
  cursor?: {
    x: number;
    y: number;
  };
  rows: number;
  cols: number;
  updatedAt: number;
}

export interface FeedSummary {
  feedId: FeedId;
  parentSessionId?: SessionId;
  sessionId: SessionId;
  cameraId: string;
  repo: string;
  branch?: string;
  state: CctvState;
  keywords: Keyword[];
  progress: GaugeValue;
  tokens?: GaugeValue;
  activity: GaugeValue;
  incidents: Incident[];
  terminalPreview: string;
  bulkText?: string;
  elapsedMs: number;
  lastActivityAt: number;
  updatedAt: number;
}

export type UiToHostMessage =
  | {
      type: "session.create";
      requestId: string;
      workspace: string;
      label?: string;
      cols?: number;
      rows?: number;
    }
  | {
      type: "session.resize";
      sessionId: SessionId;
      cols: number;
      rows: number;
    }
  | {
      type: "session.input";
      sessionId: SessionId;
      data: string;
    }
  | {
      type: "session.stop";
      sessionId: SessionId;
    }
  | {
      type: "feed.focus";
      feedId: FeedId;
    };

export type HostToUiMessage =
  | {
      type: "hello";
      hostId: string;
      protocolVersion: 1;
    }
  | {
      type: "session.created";
      requestId: string;
      sessionId: SessionId;
      feedId: FeedId;
    }
  | {
      type: "session.error";
      requestId?: string;
      sessionId?: SessionId;
      message: string;
    }
  | {
      type: "terminal.frame";
      frame: TerminalFrame;
    }
  | {
      type: "feed.summary";
      summary: FeedSummary;
    }
  | {
      type: "feed.removed";
      feedId: FeedId;
    };

export function parseUiMessage(value: string): UiToHostMessage {
  const parsed = JSON.parse(value) as unknown;
  if (!parsed || typeof parsed !== "object" || !("type" in parsed)) {
    throw new Error("Invalid UI message");
  }
  return parsed as UiToHostMessage;
}

export function encodeHostMessage(message: HostToUiMessage): string {
  return JSON.stringify(message);
}

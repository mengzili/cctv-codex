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

export interface FeedSummary {
  feedId: string;
  sessionId: string;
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

import { EventEmitter } from "node:events";
import { execFileSync } from "node:child_process";
import { basename } from "node:path";
import type { CctvState, FeedSummary, Incident, Keyword, TerminalFrame } from "@cctv/protocol";
import type { PtyProcess, PtySpawner } from "./pty.js";
import { ScreenBuffer } from "./screen-buffer.js";
import {
  applySignalEvent,
  applyStructuredEvent,
  buildFeedSummary,
  createInitialSignalState,
  type CodexJsonlSignal,
  type SessionSignalState
} from "./summarizer.js";

export interface CreateSessionOptions {
  workspace: string;
  label?: string;
  cols?: number;
  rows?: number;
}

export interface SessionCreated {
  sessionId: string;
  feedId: string;
}

export interface SessionManagerEvents {
  frame: [TerminalFrame];
  summary: [FeedSummary];
  removed: [{ feedId: string }];
  exit: [{ sessionId: string; feedId: string; exitCode: number }];
}

interface SessionRecord {
  sessionId: string;
  feedId: string;
  cameraId: string;
  workspace: string;
  branch?: string;
  pty: PtyProcess;
  screen: ScreenBuffer;
  state: SessionSignalState;
  seq: number;
}

interface VirtualFeedRecord {
  feedId: string;
  parentSessionId: string;
  sessionId: string;
  cameraId: string;
  repo: string;
  branch?: string;
  name: string;
  status: CctvState;
  terminalPreview: string;
  startedAt: number;
  lastActivityAt: number;
  incidents: Incident[];
  keywords: Keyword[];
}

export class SessionManager extends EventEmitter {
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly virtualFeeds = new Map<string, VirtualFeedRecord>();
  private readonly childCounts = new Map<string, number>();
  private idCounter = 0;

  constructor(private readonly spawner: PtySpawner) {
    super();
  }

  override on<EventName extends keyof SessionManagerEvents>(
    eventName: EventName,
    listener: (...args: SessionManagerEvents[EventName]) => void
  ): this {
    return super.on(eventName, listener);
  }

  createSession(options: CreateSessionOptions): SessionCreated {
    const sessionId = `session-${++this.idCounter}`;
    const feedId = `feed-${this.idCounter}`;
    const cols = options.cols ?? 100;
    const rows = options.rows ?? 30;
    const pty = this.spawner.spawn("codex", ["-C", options.workspace], {
      cwd: options.workspace,
      cols,
      rows,
      env: process.env
    });
    const record: SessionRecord = {
      sessionId,
      feedId,
      cameraId: `CAM-${String(this.idCounter).padStart(2, "0")}`,
      workspace: options.workspace,
      branch: readGitBranch(options.workspace),
      pty,
      screen: new ScreenBuffer(cols, rows),
      state: createInitialSignalState(),
      seq: 0
    };

    this.sessions.set(sessionId, record);
    pty.onData((data) => this.handleData(record, data));
    pty.onExit((event) => {
      record.state = applySignalEvent(record.state, {
        type: "completed",
        exitCode: event.exitCode,
        timestamp: Date.now()
      });
      this.emitSummary(record);
      this.emit("exit", { sessionId, feedId, exitCode: event.exitCode });
    });
    this.emitSummary(record);
    return { sessionId, feedId };
  }

  resize(sessionId: string, cols: number, rows: number): void {
    const record = this.requireSession(sessionId);
    record.pty.resize(cols, rows);
    const snapshot = record.screen.resize(cols, rows);
    this.emitFrame(record, snapshot.text, rows, cols);
  }

  input(sessionId: string, data: string): void {
    this.requireSession(sessionId).pty.write(data);
  }

  stop(sessionId: string): void {
    const record = this.requireSession(sessionId);
    record.pty.kill();
    this.sessions.delete(sessionId);
    this.emitRemoved(record.feedId);
    this.removeVirtualFeedsForSession(sessionId);
  }

  applyJsonlSignal(signal: CodexJsonlSignal): void {
    const latest = [...this.sessions.values()].at(-1);
    if (!latest) {
      return;
    }
    latest.state = applyStructuredEvent(latest.state, signal);
    this.emitSummary(latest);
    if (signal.kind === "subagent") {
      this.emit("summary", this.upsertVirtualFeed(latest, signal));
    }
  }

  listSummaries(now = Date.now()): FeedSummary[] {
    return [
      ...[...this.sessions.values()].map((record) => this.toSummary(record, now)),
      ...[...this.virtualFeeds.values()].map((record) => this.virtualToSummary(record, now))
    ];
  }

  private handleData(record: SessionRecord, data: string): void {
    const snapshot = record.screen.append(data);
    record.state = applySignalEvent(record.state, {
      type: "pty",
      text: data,
      timestamp: Date.now()
    });
    this.emitFrame(record, snapshot.text, snapshot.rows, snapshot.cols);
    this.emitSummary(record);
  }

  private emitFrame(record: SessionRecord, text: string, rows: number, cols: number): void {
    record.seq += 1;
    this.emit("frame", {
      sessionId: record.sessionId,
      seq: record.seq,
      text,
      rows,
      cols,
      updatedAt: Date.now()
    });
  }

  private emitSummary(record: SessionRecord): void {
    this.emit("summary", this.toSummary(record, Date.now()));
  }

  private toSummary(record: SessionRecord, now: number): FeedSummary {
    return buildFeedSummary({
      feedId: record.feedId,
      sessionId: record.sessionId,
      cameraId: record.cameraId,
      repo: basename(record.workspace),
      branch: record.branch,
      terminalPreview: record.screen.snapshot().text,
      state: record.state,
      now
    });
  }

  private upsertVirtualFeed(parent: SessionRecord, signal: CodexJsonlSignal): FeedSummary {
    const key = sanitizeFeedKey(signal.subagentId ?? signal.subagentName ?? signal.text);
    const feedId = `${parent.feedId}-subagent-${key}`;
    const now = signal.timestamp ?? Date.now();
    const existing = this.virtualFeeds.get(feedId);
    const childNumber = existing ? Number(existing.cameraId.split(".").at(-1)) || 1 : this.nextChildNumber(parent.sessionId);
    const status = mapSubagentStatus(signal.subagentStatus ?? signal.message ?? signal.text);
    const incident = status === "FAILED" ? [buildVirtualIncident(feedId, signal.message ?? "Subagent reported failure", now)] : [];
    const name = signal.subagentName ?? signal.subagentId ?? `subagent ${childNumber}`;
    const record: VirtualFeedRecord = {
      feedId,
      parentSessionId: parent.sessionId,
      sessionId: parent.sessionId,
      cameraId: `${parent.cameraId}.${String(childNumber).padStart(2, "0")}`,
      repo: basename(parent.workspace),
      branch: parent.branch,
      name,
      status,
      terminalPreview: signal.message ?? signal.text,
      startedAt: existing?.startedAt ?? now,
      lastActivityAt: now,
      incidents: incident.length > 0 ? incident : existing?.incidents ?? [],
      keywords: buildVirtualKeywords(signal)
    };
    this.virtualFeeds.set(feedId, record);
    return this.virtualToSummary(record, now);
  }

  private virtualToSummary(record: VirtualFeedRecord, now: number): FeedSummary {
    return {
      feedId: record.feedId,
      parentSessionId: record.parentSessionId,
      sessionId: record.sessionId,
      cameraId: record.cameraId,
      repo: record.repo,
      branch: record.branch,
      state: record.status,
      keywords: record.keywords,
      progress: {
        value: record.status === "DONE" ? 100 : record.status === "FAILED" ? 100 : 45,
        confidence: 0.45,
        label: record.status === "DONE" ? "complete" : "virtual"
      },
      activity: {
        value: record.status === "DONE" ? 0 : 55,
        label: record.name
      },
      incidents: record.incidents,
      terminalPreview: record.terminalPreview,
      bulkText: record.incidents.some((incident) => incident.expandText) ? record.terminalPreview : undefined,
      elapsedMs: now - record.startedAt,
      lastActivityAt: record.lastActivityAt,
      updatedAt: now
    };
  }

  private nextChildNumber(sessionId: string): number {
    const next = (this.childCounts.get(sessionId) ?? 0) + 1;
    this.childCounts.set(sessionId, next);
    return next;
  }

  private removeVirtualFeedsForSession(sessionId: string): void {
    for (const [feedId, record] of this.virtualFeeds) {
      if (record.parentSessionId === sessionId) {
        this.virtualFeeds.delete(feedId);
        this.emitRemoved(feedId);
      }
    }
    this.childCounts.delete(sessionId);
  }

  private emitRemoved(feedId: string): void {
    this.emit("removed", { feedId });
  }

  private requireSession(sessionId: string): SessionRecord {
    const record = this.sessions.get(sessionId);
    if (!record) {
      throw new Error(`Unknown session: ${sessionId}`);
    }
    return record;
  }
}

function readGitBranch(workspace: string): string | undefined {
  try {
    return execFileSync("git", ["branch", "--show-current"], {
      cwd: workspace,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"]
    }).trim() || undefined;
  } catch {
    return undefined;
  }
}

function sanitizeFeedKey(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 32) || "agent";
}

function mapSubagentStatus(value: string): CctvState {
  const text = value.toLowerCase();
  if (/\b(failed|error|fatal|blocked)\b/.test(text)) {
    return "FAILED";
  }
  if (/\b(done|complete|completed|success)\b/.test(text)) {
    return "DONE";
  }
  if (/\b(question|waiting|input|ask)\b/.test(text)) {
    return "ASKING";
  }
  if (/\b(edit|editing|patch|write|writing)\b/.test(text)) {
    return "EDITING";
  }
  if (/\b(read|scan|inspect)\b/.test(text)) {
    return "READING";
  }
  return "RUNNING";
}

function buildVirtualKeywords(signal: CodexJsonlSignal): Keyword[] {
  return [signal.subagentName, signal.subagentStatus, signal.subagentId]
    .filter((term): term is string => Boolean(term))
    .slice(0, 4)
    .map((term) => ({
      term,
      weight: 6,
      kind: "tool"
    }));
}

function buildVirtualIncident(feedId: string, title: string, createdAt: number): Incident {
  return {
    id: `${feedId}-incident`,
    severity: "critical",
    title,
    createdAt,
    expandText: true
  };
}

import { describe, expect, it } from "vitest";
import type { PtyProcess, PtySpawner } from "./pty.js";
import { SessionManager } from "./session-manager.js";

class FakePty implements PtyProcess {
  readonly pid = 1;
  readonly writes: string[] = [];
  cols = 0;
  rows = 0;
  killed = false;
  private dataListeners: Array<(data: string) => void> = [];
  private exitListeners: Array<(event: { exitCode: number }) => void> = [];

  write(data: string): void {
    this.writes.push(data);
  }

  resize(cols: number, rows: number): void {
    this.cols = cols;
    this.rows = rows;
  }

  kill(): void {
    this.killed = true;
    this.exitListeners.forEach((listener) => listener({ exitCode: 0 }));
  }

  onData(listener: (data: string) => void): void {
    this.dataListeners.push(listener);
  }

  onExit(listener: (event: { exitCode: number }) => void): void {
    this.exitListeners.push(listener);
  }

  emitData(data: string): void {
    this.dataListeners.forEach((listener) => listener(data));
  }
}

describe("SessionManager", () => {
  it("turns fake PTY data into terminal frames and CCTV summaries", () => {
    const fake = new FakePty();
    const spawner: PtySpawner = {
      spawn: () => fake
    };
    const manager = new SessionManager(spawner);
    const frames: string[] = [];
    const states: string[] = [];
    manager.on("frame", (frame) => frames.push(frame.text));
    manager.on("summary", (summary) => states.push(summary.state));

    const created = manager.createSession({ workspace: "C:\\codes\\demo", cols: 80, rows: 10 });
    fake.emitData("Reading files with rg\n");
    fake.emitData("apply_patch src/index.ts\n");

    expect(created.sessionId).toBe("session-1");
    expect(frames.at(-1)).toContain("apply_patch");
    expect(states).toContain("READING");
    expect(states.at(-1)).toBe("EDITING");
  });

  it("handles resize, input, stop, and structured token events", () => {
    const fake = new FakePty();
    const manager = new SessionManager({ spawn: () => fake });
    const summaries: number[] = [];
    manager.on("summary", (summary) => summaries.push(summary.tokens?.value ?? 0));

    const { sessionId } = manager.createSession({ workspace: "C:\\codes\\demo" });
    manager.resize(sessionId, 120, 40);
    manager.input(sessionId, "hello");
    manager.applyJsonlSignal({ kind: "token_count", used: 50, budget: 100, text: "{}" });
    manager.stop(sessionId);

    expect(fake.cols).toBe(120);
    expect(fake.rows).toBe(40);
    expect(fake.writes).toEqual(["hello"]);
    expect(summaries).toContain(50);
    expect(fake.killed).toBe(true);
  });

  it("creates virtual child feeds from subagent JSONL events", () => {
    const fake = new FakePty();
    const manager = new SessionManager({ spawn: () => fake });
    const summaries: Array<{ feedId: string; parentSessionId?: string; state: string; cameraId: string }> = [];
    manager.on("summary", (summary) =>
      summaries.push({
        feedId: summary.feedId,
        parentSessionId: summary.parentSessionId,
        state: summary.state,
        cameraId: summary.cameraId
      })
    );

    const { sessionId } = manager.createSession({ workspace: "C:\\codes\\demo" });
    manager.applyJsonlSignal({
      kind: "subagent",
      subagentId: "worker-1",
      subagentName: "Windows worker",
      subagentStatus: "editing",
      text: '{"type":"subagent","name":"Windows worker","status":"editing"}'
    });

    const child = summaries.find((summary) => summary.parentSessionId === sessionId);
    expect(child).toMatchObject({
      state: "EDITING",
      cameraId: "CAM-01.01"
    });
    expect(manager.listSummaries().some((summary) => summary.parentSessionId === sessionId)).toBe(true);
  });

  it("emits removed events for stopped parent and child feeds", () => {
    const fake = new FakePty();
    const manager = new SessionManager({ spawn: () => fake });
    const removed: string[] = [];
    manager.on("removed", ({ feedId }) => removed.push(feedId));

    const { sessionId, feedId } = manager.createSession({ workspace: "C:\\codes\\demo" });
    manager.applyJsonlSignal({
      kind: "subagent",
      subagentId: "worker-1",
      subagentName: "worker",
      subagentStatus: "running",
      text: "{}"
    });
    manager.stop(sessionId);

    expect(removed).toContain(feedId);
    expect(removed).toContain(`${feedId}-subagent-worker-1`);
  });
});

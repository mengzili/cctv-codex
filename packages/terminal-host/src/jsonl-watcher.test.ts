import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { JsonlWatcher } from "./jsonl-watcher.js";
import { parseCodexJsonlLine } from "./summarizer.js";

describe("Codex JSONL parsing", () => {
  it("recognizes token counts, tool calls, subagents, and completion", () => {
    expect(parseCodexJsonlLine('{"type":"token_count","token_count":{"used":42,"budget":100}}')).toMatchObject({
      kind: "token_count",
      used: 42,
      budget: 100
    });
    expect(parseCodexJsonlLine('{"type":"tool_call","tool":"shell","command":"npm test"}')).toMatchObject({
      kind: "tool_call",
      tool: "shell",
      command: "npm test"
    });
    expect(parseCodexJsonlLine('{"type":"subagent_spawn","agent":{"id":"worker-1","name":"worker","status":"running"}}')).toMatchObject({
      kind: "subagent",
      subagentId: "worker-1",
      subagentName: "worker",
      subagentStatus: "running"
    });
    expect(parseCodexJsonlLine('{"type":"task_completed"}')).toMatchObject({ kind: "completed" });
  });

  it("streams new JSONL lines from a watched file", async () => {
    const root = join(tmpdir(), `cctv-jsonl-${Date.now()}`);
    const nested = join(root, "2026");
    const file = join(nested, "session.jsonl");
    await mkdir(nested, { recursive: true });
    await writeFile(file, '{"type":"tool_call","tool":"shell"}\n', "utf8");
    const seen: string[] = [];
    const watcher = new JsonlWatcher({
      root,
      onSignal: (signal) => seen.push(signal.kind)
    });

    await watcher.start();
    await writeFile(file, '{"type":"tool_call","tool":"shell"}\n{"type":"task_completed"}\n', "utf8");
    await watcher.consume(file);
    watcher.stop();

    expect(seen).toEqual(["tool_call", "completed"]);
  });
});

import { describe, expect, it } from "vitest";
import { initialStatusState, reduceStatus, reduceStatusEvents } from "../src";

describe("status reducer", () => {
  it("derives running, warning, success, and error states from PTY text", () => {
    const running = reduceStatus(initialStatusState, { type: "pty", text: "installing dependencies" });
    const warning = reduceStatus(running, { type: "pty", text: "warning: deprecated option" });
    const stillWarning = reduceStatus(warning, { type: "pty", text: "completed" });
    const error = reduceStatus(stillWarning, { type: "pty", text: "fatal error: command failed" });

    expect(running.status).toBe("running");
    expect(warning.status).toBe("warning");
    expect(stillWarning.status).toBe("warning");
    expect(error).toEqual(expect.objectContaining({ status: "error", lastText: "fatal error: command failed" }));
  });

  it("reduces structured lifecycle, progress, and token events", () => {
    const state = reduceStatusEvents([
      { type: "started", timestamp: 1 },
      { type: "progress", completed: 3, total: 4, timestamp: 2 },
      { type: "tokens", used: 80, budget: 100, timestamp: 3 },
      { type: "completed", exitCode: 0, timestamp: 4 }
    ]);

    expect(state).toEqual({
      status: "success",
      progress: 0.75,
      tokensUsed: 80,
      tokenBudget: 100,
      exitCode: 0,
      updatedAt: 4
    });
  });

  it("lets structured failures override previous state", () => {
    const state = reduceStatusEvents([
      { type: "completed", exitCode: 0 },
      { type: "failed", message: "sandbox denied", exitCode: 1 }
    ]);

    expect(state).toEqual(expect.objectContaining({ status: "error", lastText: "sandbox denied", exitCode: 1 }));
  });
});

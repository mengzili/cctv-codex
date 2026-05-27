import { describe, expect, it } from "vitest";
import { calculateTokenGauge, detectIncidents, scoreKeywords } from "../src";

describe("detectIncidents", () => {
  it("detects keyword threshold, status, and token incidents", () => {
    const incidents = detectIncidents({
      keywords: scoreKeywords("fatal error", [{ term: "fatal", weight: 3, severity: "critical" }]),
      keywordThreshold: 5,
      status: { status: "error", lastText: "command failed" },
      tokens: calculateTokenGauge({ used: 95, budget: 100, warningRatio: 0.9 })
    });

    expect(incidents).toEqual([
      {
        type: "keyword",
        severity: "critical",
        message: 'Keyword threshold reached by "fatal"',
        score: 9
      },
      {
        type: "status",
        severity: "error",
        message: "command failed"
      },
      {
        type: "token",
        severity: "warning",
        message: "Token budget nearing limit"
      }
    ]);
  });

  it("stays quiet when inputs are below incident thresholds", () => {
    const incidents = detectIncidents({
      keywords: scoreKeywords("warning", [{ term: "warning", weight: 1, severity: "warning" }]),
      keywordThreshold: 5,
      status: { status: "running" },
      tokens: calculateTokenGauge({ used: 10, budget: 100 })
    });

    expect(incidents).toEqual([]);
  });
});

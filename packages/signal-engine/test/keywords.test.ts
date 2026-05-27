import { describe, expect, it } from "vitest";
import { scoreKeywords } from "../src";

describe("scoreKeywords", () => {
  it("applies keyword weights and counts repeated matches", () => {
    const result = scoreKeywords("build failed because test failed", [
      { term: "failed", weight: 2, severity: "info" },
      { term: "test failed", weight: 3, severity: "info" }
    ]);

    expect(result.score).toBe(7);
    expect(result.matches).toEqual([
      expect.objectContaining({ term: "failed", count: 2, score: 4 }),
      expect.objectContaining({ term: "test failed", count: 1, score: 3 })
    ]);
  });

  it("filters stopwords from text and keyword rules", () => {
    const result = scoreKeywords(
      "the build is broken",
      [
        { term: "the", weight: 100, severity: "critical" },
        { term: "build is broken", weight: 4 }
      ],
      { stopwords: ["the", "is"] }
    );

    expect(result.score).toBe(4);
    expect(result.matches).toEqual([expect.objectContaining({ term: "build is broken", count: 1 })]);
  });

  it("decays older observations by half life", () => {
    const result = scoreKeywords(
      [
        { text: "fatal", timestamp: 1_000 },
        { text: "fatal", timestamp: 0 }
      ],
      [{ term: "fatal", weight: 8, severity: "info" }],
      { now: 1_000, halfLifeMs: 1_000 }
    );

    expect(result.score).toBe(12);
    expect(result.matches[0]).toEqual(expect.objectContaining({ count: 2, decay: 1, score: 12 }));
  });

  it("boosts scores by severity", () => {
    const result = scoreKeywords(
      "panic warning",
      [
        { term: "panic", weight: 2, severity: "critical" },
        { term: "warning", weight: 2, severity: "warning" }
      ],
      { severityBoosts: { critical: 5, warning: 1.5 } }
    );

    expect(result.score).toBe(13);
    expect(result.matches[0]).toEqual(expect.objectContaining({ term: "panic", score: 10 }));
  });
});

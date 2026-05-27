import { describe, expect, it } from "vitest";
import { calculateProgressGauge, calculateTokenGauge } from "../src";

describe("calculateProgressGauge", () => {
  it("calculates bounded progress values", () => {
    expect(calculateProgressGauge({ completed: 3, total: 4 })).toEqual({
      completed: 3,
      total: 4,
      remaining: 1,
      ratio: 0.75,
      percent: 75,
      status: "active"
    });

    expect(calculateProgressGauge({ completed: 5, total: 4 })).toEqual(
      expect.objectContaining({ completed: 4, remaining: 0, ratio: 1, percent: 100, status: "complete" })
    );
  });
});

describe("calculateTokenGauge", () => {
  it("calculates token budget status bands", () => {
    expect(calculateTokenGauge({ used: 79, budget: 100 }).status).toBe("ok");
    expect(calculateTokenGauge({ used: 80, budget: 100 })).toEqual(
      expect.objectContaining({ remaining: 20, ratio: 0.8, percent: 80, status: "warning" })
    );
    expect(calculateTokenGauge({ used: 101, budget: 100 })).toEqual(
      expect.objectContaining({ remaining: 0, ratio: 1.01, percent: 101, status: "critical" })
    );
  });

  it("returns unknown without a positive budget", () => {
    expect(calculateTokenGauge({ used: 10 })).toEqual({ used: 10, budget: undefined, status: "unknown" });
    expect(calculateTokenGauge({ used: 10, budget: 0 })).toEqual({ used: 10, budget: 0, status: "unknown" });
  });
});

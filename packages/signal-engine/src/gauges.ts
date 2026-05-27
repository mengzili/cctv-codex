export interface ProgressGaugeInput {
  completed: number;
  total: number;
}

export interface ProgressGauge {
  completed: number;
  total: number;
  remaining: number;
  ratio: number;
  percent: number;
  status: "empty" | "active" | "complete";
}

export interface TokenGaugeInput {
  used: number;
  budget?: number;
  warningRatio?: number;
  criticalRatio?: number;
}

export interface TokenGauge {
  used: number;
  budget?: number;
  remaining?: number;
  ratio?: number;
  percent?: number;
  status: "unknown" | "ok" | "warning" | "critical";
}

export function calculateProgressGauge(input: ProgressGaugeInput): ProgressGauge {
  const total = Math.max(0, input.total);
  const completed = Math.min(total, Math.max(0, input.completed));
  const ratio = total === 0 ? 0 : completed / total;

  return {
    completed,
    total,
    remaining: total - completed,
    ratio,
    percent: Math.round(ratio * 100),
    status: total === 0 ? "empty" : completed === total ? "complete" : "active"
  };
}

export function calculateTokenGauge(input: TokenGaugeInput): TokenGauge {
  const used = Math.max(0, input.used);
  const budget = input.budget;

  if (budget === undefined || budget <= 0) {
    return {
      used,
      budget,
      status: "unknown"
    };
  }

  const ratio = used / budget;
  const warningRatio = input.warningRatio ?? 0.8;
  const criticalRatio = input.criticalRatio ?? 1;
  const status = ratio >= criticalRatio ? "critical" : ratio >= warningRatio ? "warning" : "ok";

  return {
    used,
    budget,
    remaining: Math.max(0, budget - used),
    ratio,
    percent: Math.round(ratio * 100),
    status
  };
}

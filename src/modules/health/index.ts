import type { HealthEvaluationInput, SystemHealthReport } from "./lib/evaluate";
import { computeHealthReport } from "./lib/evaluate";

export type { HealthEvaluationInput, SystemHealthReport };

export function evaluateSystemHealth(input: HealthEvaluationInput): SystemHealthReport {
  return computeHealthReport(input);
}

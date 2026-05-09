import type { SupportedMetric } from "./garminClient.js";

// MetricId is defined here so it can be shared between index.ts and utils.ts
// without creating a circular dependency.
export type MetricId =
  | "steps"
  | "distance"
  | "restingHeartRate"
  | "sleepDuration"
  | "activeMinutes"
  | "calories"
  | "sleepEfficiency"
  | "dailyVo2Max"
  | "runVo2Max"
  | "hrv"
  | "bodyBattery"
  | "sleepStages"
  | "trainingLoadDaily"
  | "trainingLoadActivity"
  | "aerobicTrainingEffect";

// --- Date helpers ---

export function toIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function daysBetweenIso(startIso: string, endIso: string): number {
  const start = new Date(`${startIso}T00:00:00Z`).getTime();
  const end = new Date(`${endIso}T00:00:00Z`).getTime();
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.floor((end - start) / msPerDay);
}

export function resolveDateWindow(periodDays?: number, startDate?: string, endDate?: string): string[] {
  const today = toIsoDate(new Date());
  if (startDate) {
    const end = endDate ?? today;
    const days = daysBetweenIso(startDate, end) + 1;
    if (days < 1 || days > 90) {
      throw new Error("Date window must be between 1 and 90 days.");
    }
    return Array.from({ length: days }, (_, i) => {
      const d = new Date(`${startDate}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + i);
      return toIsoDate(d);
    });
  }

  const lookback = periodDays ?? 7;
  return Array.from({ length: lookback }, (_, i) => {
    const d = new Date();
    d.setUTCDate(d.getUTCDate() - (lookback - 1 - i));
    return toIsoDate(d);
  });
}

// --- Array helpers ---

export function takeLast<T>(arr: T[], n: number): T[] {
  return arr.slice(Math.max(arr.length - n, 0));
}

export function avg(values: Array<number | null>): number | null {
  const nums = values.filter((v): v is number => typeof v === "number");
  if (nums.length === 0) return null;
  return Number((nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(2));
}

export function latest(values: Array<number | null>): number | null {
  for (let i = values.length - 1; i >= 0; i -= 1) {
    if (typeof values[i] === "number") return values[i];
  }
  return null;
}

// --- Observation helpers ---

export function observationStatus(value: number | Record<string, number | null> | null): "ok" | "unavailable" {
  if (value === null) return "unavailable";
  if (typeof value === "number") return "ok";
  return Object.values(value).some((v) => typeof v === "number") ? "ok" : "unavailable";
}

export function observationReason(value: number | Record<string, number | null> | null): string | undefined {
  if (value === null) return "no_data";
  if (typeof value === "number") return undefined;
  return Object.values(value).some((v) => typeof v === "number") ? undefined : "no_data";
}

// --- Metric type guard ---

const SUPPORTED_METRICS_SET = new Set<MetricId>([
  "steps",
  "distance",
  "restingHeartRate",
  "sleepDuration",
  "activeMinutes",
  "calories",
  "sleepEfficiency",
  "dailyVo2Max",
  "runVo2Max"
]);

export function isSupportedMetric(metricId: MetricId): metricId is SupportedMetric {
  return SUPPORTED_METRICS_SET.has(metricId);
}

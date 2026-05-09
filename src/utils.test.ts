import { describe, expect, it } from "vitest";
import {
  avg,
  daysBetweenIso,
  isSupportedMetric,
  latest,
  observationReason,
  observationStatus,
  resolveDateWindow,
  takeLast,
  toIsoDate
} from "./utils.js";

// ---------------------------------------------------------------------------
// toIsoDate
// ---------------------------------------------------------------------------
describe("toIsoDate", () => {
  it("formats a UTC midnight date as YYYY-MM-DD", () => {
    expect(toIsoDate(new Date("2026-05-04T00:00:00.000Z"))).toBe("2026-05-04");
  });

  it("truncates time component", () => {
    expect(toIsoDate(new Date("2026-01-15T23:59:59.999Z"))).toBe("2026-01-15");
  });
});

// ---------------------------------------------------------------------------
// daysBetweenIso
// ---------------------------------------------------------------------------
describe("daysBetweenIso", () => {
  it("returns 0 for the same date", () => {
    expect(daysBetweenIso("2026-05-04", "2026-05-04")).toBe(0);
  });

  it("returns 7 for a week apart", () => {
    expect(daysBetweenIso("2026-04-27", "2026-05-04")).toBe(7);
  });

  it("returns a negative value when end is before start", () => {
    expect(daysBetweenIso("2026-05-04", "2026-04-27")).toBe(-7);
  });

  it("handles month boundaries correctly", () => {
    expect(daysBetweenIso("2026-01-31", "2026-03-01")).toBe(29);
  });
});

// ---------------------------------------------------------------------------
// resolveDateWindow
// ---------------------------------------------------------------------------
describe("resolveDateWindow", () => {
  it("generates an explicit date range inclusive of both ends", () => {
    const dates = resolveDateWindow(undefined, "2026-05-01", "2026-05-03");
    expect(dates).toEqual(["2026-05-01", "2026-05-02", "2026-05-03"]);
  });

  it("generates a single-day window when start === end", () => {
    expect(resolveDateWindow(undefined, "2026-05-04", "2026-05-04")).toEqual(["2026-05-04"]);
  });

  it("throws when the date range exceeds 90 days", () => {
    expect(() => resolveDateWindow(undefined, "2026-01-01", "2026-04-10")).toThrow(
      "Date window must be between 1 and 90 days."
    );
  });

  it("throws when end is before start (0-day window)", () => {
    expect(() => resolveDateWindow(undefined, "2026-05-04", "2026-05-03")).toThrow(
      "Date window must be between 1 and 90 days."
    );
  });

  it("returns periodDays dates ending today when no startDate given", () => {
    const today = toIsoDate(new Date());
    const dates = resolveDateWindow(3);
    expect(dates).toHaveLength(3);
    expect(dates[2]).toBe(today);
  });

  it("defaults to 7 days when no arguments supplied", () => {
    expect(resolveDateWindow()).toHaveLength(7);
  });
});

// ---------------------------------------------------------------------------
// takeLast
// ---------------------------------------------------------------------------
describe("takeLast", () => {
  it("returns the last n items", () => {
    expect(takeLast([1, 2, 3, 4, 5], 3)).toEqual([3, 4, 5]);
  });

  it("returns the whole array when n >= length", () => {
    expect(takeLast([1, 2], 10)).toEqual([1, 2]);
  });

  it("returns an empty array when n is 0", () => {
    expect(takeLast([1, 2, 3], 0)).toEqual([]);
  });

  it("returns an empty array for an empty input", () => {
    expect(takeLast([], 5)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// avg
// ---------------------------------------------------------------------------
describe("avg", () => {
  it("returns the average of a number array", () => {
    expect(avg([60, 62, 64])).toBe(62);
  });

  it("ignores null values", () => {
    expect(avg([60, null, 64])).toBe(62);
  });

  it("returns null for an all-null array", () => {
    expect(avg([null, null])).toBeNull();
  });

  it("returns null for an empty array", () => {
    expect(avg([])).toBeNull();
  });

  it("rounds to 2 decimal places", () => {
    expect(avg([1, 2, 3])).toBe(2);
    expect(avg([1, 2])).toBe(1.5);
    expect(avg([1, 1, 2])).toBe(1.33);
  });
});

// ---------------------------------------------------------------------------
// latest
// ---------------------------------------------------------------------------
describe("latest", () => {
  it("returns the last non-null value", () => {
    expect(latest([1, 2, null, 3, null])).toBe(3);
  });

  it("returns null when all values are null", () => {
    expect(latest([null, null])).toBeNull();
  });

  it("returns null for an empty array", () => {
    expect(latest([])).toBeNull();
  });

  it("returns the only value in a single-element array", () => {
    expect(latest([42])).toBe(42);
  });
});

// ---------------------------------------------------------------------------
// observationStatus
// ---------------------------------------------------------------------------
describe("observationStatus", () => {
  it("returns 'unavailable' for null", () => {
    expect(observationStatus(null)).toBe("unavailable");
  });

  it("returns 'ok' for a number", () => {
    expect(observationStatus(55)).toBe("ok");
  });

  it("returns 'ok' for an object with at least one numeric value", () => {
    expect(observationStatus({ charged: 54, drained: null, current: 47 })).toBe("ok");
  });

  it("returns 'unavailable' for an object where all values are null", () => {
    expect(observationStatus({ charged: null, drained: null, current: null })).toBe("unavailable");
  });
});

// ---------------------------------------------------------------------------
// observationReason
// ---------------------------------------------------------------------------
describe("observationReason", () => {
  it("returns 'no_data' for null", () => {
    expect(observationReason(null)).toBe("no_data");
  });

  it("returns undefined for a number", () => {
    expect(observationReason(55)).toBeUndefined();
  });

  it("returns undefined for an object with at least one numeric value", () => {
    expect(observationReason({ charged: 54, current: null })).toBeUndefined();
  });

  it("returns 'no_data' for an all-null object", () => {
    expect(observationReason({ charged: null, current: null })).toBe("no_data");
  });
});

// ---------------------------------------------------------------------------
// isSupportedMetric
// ---------------------------------------------------------------------------
describe("isSupportedMetric", () => {
  it("returns true for legacy supported metrics", () => {
    expect(isSupportedMetric("steps")).toBe(true);
    expect(isSupportedMetric("restingHeartRate")).toBe(true);
    expect(isSupportedMetric("sleepDuration")).toBe(true);
    expect(isSupportedMetric("dailyVo2Max")).toBe(true);
  });

  it("returns false for new wellness metrics (handled separately)", () => {
    expect(isSupportedMetric("hrv")).toBe(false);
    expect(isSupportedMetric("bodyBattery")).toBe(false);
    expect(isSupportedMetric("sleepStages")).toBe(false);
    expect(isSupportedMetric("trainingLoadDaily")).toBe(false);
    expect(isSupportedMetric("aerobicTrainingEffect")).toBe(false);
  });

  it("returns false for activity-scoped metrics", () => {
    expect(isSupportedMetric("trainingLoadActivity")).toBe(false);
  });
});

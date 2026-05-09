import { describe, expect, it } from "vitest";
import {
  GarminClient,
  type ActivityStreamsResult,
  type AnalyzeRunOptions,
  type RunTrendResult,
  type UnitSystem
} from "./garminClient.js";

class MockGarminClient extends GarminClient {
  constructor(
    private readonly streamById: Record<string, ActivityStreamsResult>,
    private readonly sessions: Array<{
      id: string;
      exerciseType: string;
      startTime: string;
      endTime: string | null;
      localDate: string;
      distanceKm: number | null;
      steps: number | null;
      caloriesKcal: number | null;
      averageHeartRateBpm: number | null;
      averagePaceMinPerKm: number | null;
      activeMinutes: number | null;
    }>
  ) {
    super();
  }

  override async getActivityStreams(
    activityId: string,
    options: {
      streamIds: Array<"heartRateBpm" | "cadenceSpm" | "paceMinPerKm" | "powerWatts" | "elevationMeters" | "gradePercent">;
      resolutionSeconds: number;
      units: UnitSystem;
    }
  ): Promise<ActivityStreamsResult | null> {
    const base = this.streamById[activityId];
    if (!base) return null;

    return {
      ...base,
      sampleIntervalSeconds: options.resolutionSeconds,
      streams: base.streams.filter((s) => options.streamIds.includes(s.streamId))
    };
  }

  override async getExerciseSessions(periodDays: number, units: UnitSystem) {
    void periodDays;
    void units;
    return this.sessions;
  }
}

function makeRunStreams(
  activityId: string,
  hr: number[],
  pace: number[],
  cadence: number[],
  power?: number[]
): ActivityStreamsResult {
  const points = hr.map((_, i) => ({ elapsedSeconds: i * 60, timestamp: `2026-05-09T06:${String(i).padStart(2, "0")}:00Z` }));
  const powerPoints = power ?? hr.map((v) => Math.round(v * 1.6));
  return {
    activityId,
    sampleIntervalSeconds: 60,
    source: "tcx",
    trackpointCount: hr.length,
    streams: [
      {
        streamId: "heartRateBpm",
        unit: "bpm",
        points: points.map((p, i) => ({ ...p, value: hr[i] }))
      },
      {
        streamId: "paceMinPerKm",
        unit: "min/km",
        points: points.map((p, i) => ({ ...p, value: pace[i] }))
      },
      {
        streamId: "cadenceSpm",
        unit: "spm",
        points: points.map((p, i) => ({ ...p, value: cadence[i] }))
      },
      {
        streamId: "powerWatts",
        unit: "watts",
        points: points.map((p, i) => ({ ...p, value: powerPoints[i] }))
      }
    ]
  };
}

describe("GarminClient.analyzeRun", () => {
  it("computes drift, decoupling, pace fade, and cadence stability", async () => {
    const streams = makeRunStreams(
      "run-1",
      [140, 142, 144, 148, 150, 152],
      [6.0, 6.0, 6.05, 6.2, 6.25, 6.3],
      [168, 169, 170, 169, 168, 167],
      [220, 235, 245, 260, 275, 290]
    );

    const client = new MockGarminClient(
      { "run-1": streams },
      []
    );

    const analysis = await client.analyzeRun("run-1", {
      resolutionSeconds: 60,
      units: "metric",
      maxHeartRateBpm: 183
    } as AnalyzeRunOptions);

    expect(analysis).not.toBeNull();
    expect(analysis?.heartRate.averageBpm).toBe(146);
    expect(analysis?.heartRate.maxBpm).toBe(152);
    expect(analysis?.heartRate.driftPercent).toBeGreaterThan(0);
    expect(analysis?.heartRate.decouplingPercent).toBeGreaterThan(0);
    expect(analysis?.pace.fadePercent).toBeGreaterThan(0);
    expect(analysis?.cadence.averageSpm).toBe(168.5);
    expect(analysis?.cadence.stabilityCvPercent).toBeGreaterThan(0);
    expect(analysis?.power.averageWatts).toBeGreaterThan(0);
    const highPowerZoneMinutes =
      (analysis?.power.timeInZonesMinutes.z4 ?? 0) +
      (analysis?.power.timeInZonesMinutes.z5 ?? 0);
    expect(highPowerZoneMinutes).toBeGreaterThan(0);
    const highZoneMinutes =
      (analysis?.heartRate.timeInZonesMinutes.z3 ?? 0) +
      (analysis?.heartRate.timeInZonesMinutes.z4 ?? 0) +
      (analysis?.heartRate.timeInZonesMinutes.z5 ?? 0);
    expect(highZoneMinutes).toBeGreaterThan(0);
  });

  it("returns null when stream data is unavailable", async () => {
    const client = new MockGarminClient({}, []);
    const analysis = await client.analyzeRun("missing", {
      resolutionSeconds: 5,
      units: "metric"
    });
    expect(analysis).toBeNull();
  });
});

describe("GarminClient.getRunTrends", () => {
  it("aggregates trends from recent run sessions", async () => {
    const run1 = makeRunStreams(
      "a1",
      [138, 140, 142, 144],
      [6.3, 6.25, 6.2, 6.2],
      [166, 167, 167, 166]
    );
    const run2 = makeRunStreams(
      "a2",
      [145, 146, 148, 150],
      [6.0, 6.0, 6.05, 6.1],
      [168, 169, 169, 168]
    );

    const client = new MockGarminClient(
      { a1: run1, a2: run2 },
      [
        {
          id: "a1",
          exerciseType: "street_running",
          startTime: "2026-05-05T06:00:00Z",
          endTime: null,
          localDate: "2026-05-05",
          distanceKm: 8.1,
          steps: 9000,
          caloriesKcal: 520,
          averageHeartRateBpm: 141,
          averagePaceMinPerKm: 6.23,
          activeMinutes: 50
        },
        {
          id: "a2",
          exerciseType: "street_running",
          startTime: "2026-05-08T06:00:00Z",
          endTime: null,
          localDate: "2026-05-08",
          distanceKm: 7.5,
          steps: 8400,
          caloriesKcal: 500,
          averageHeartRateBpm: 147,
          averagePaceMinPerKm: 6.04,
          activeMinutes: 46
        }
      ]
    );

    const trends = await client.getRunTrends({
      periodDays: 28,
      maxRuns: 10,
      resolutionSeconds: 60,
      units: "metric"
    });

    expect(trends).not.toBeNull();
    const safe = trends as RunTrendResult;
    expect(safe.runCount).toBe(2);
    expect(safe.runs).toHaveLength(2);
    expect(safe.trends.avgHeartRateBpm).toBeGreaterThan(0);
    expect(safe.trends.avgPace).toBeGreaterThan(0);
    expect(safe.trends.avgPowerWatts).toBeGreaterThan(0);
    expect(safe.trends.avgPowerZone4PlusMinutes).toBeGreaterThanOrEqual(0);
  });
});

describe("GarminClient.getCoachingDecision", () => {
  it("returns red decision when multiple fatigue flags are triggered", async () => {
    const run1 = makeRunStreams(
      "r1",
      [140, 142, 146, 151, 155, 158],
      [6.0, 6.0, 6.1, 6.35, 6.45, 6.55],
      [168, 168, 167, 166, 165, 165],
      [220, 230, 245, 270, 285, 295]
    );

    const run2 = makeRunStreams(
      "r2",
      [142, 144, 149, 153, 157, 160],
      [5.95, 6.0, 6.1, 6.3, 6.42, 6.5],
      [169, 168, 167, 166, 166, 165],
      [225, 235, 250, 275, 288, 300]
    );

    const client = new MockGarminClient(
      { r1: run1, r2: run2 },
      [
        {
          id: "r1",
          exerciseType: "street_running",
          startTime: "2026-05-06T06:00:00Z",
          endTime: null,
          localDate: "2026-05-06",
          distanceKm: 8.3,
          steps: 9100,
          caloriesKcal: 540,
          averageHeartRateBpm: 149,
          averagePaceMinPerKm: 6.24,
          activeMinutes: 52
        },
        {
          id: "r2",
          exerciseType: "street_running",
          startTime: "2026-05-08T06:00:00Z",
          endTime: null,
          localDate: "2026-05-08",
          distanceKm: 7.9,
          steps: 8700,
          caloriesKcal: 525,
          averageHeartRateBpm: 151,
          averagePaceMinPerKm: 6.21,
          activeMinutes: 49
        }
      ]
    );

    const decision = await client.getCoachingDecision({
      periodDays: 28,
      maxRuns: 10,
      minRunsForConfidence: 2,
      maxHeartRateBpm: 183,
      ftpWatts: 250,
      resolutionSeconds: 60,
      units: "metric"
    });

    expect(decision.decision).toBe("red");
    expect(decision.flags.length).toBeGreaterThanOrEqual(2);
    expect(decision.confidence).toBe("medium");
  });
});

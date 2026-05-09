import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { XMLParser } from "fast-xml-parser";

// CJS interop: garmin-connect is a CommonJS package
const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { GarminConnect } = require("garmin-connect") as {
  GarminConnect: new (credentials?: { username: string; password: string }) => GarminConnectInstance;
};

// Minimal type surface we use from the garmin-connect library
interface GarminActivity {
  activityId: number;
  activityName: string;
  startTimeLocal: string;
  startTimeGMT: string;
  activityType: { typeKey: string };
  distance: number;       // metres
  duration: number;       // seconds
  calories: number;
  averageHR: number;
  maxHR: number;
  steps: number;
  averageSpeed: number;   // m/s
  trainingLoadScore?: number;
  aerobicTrainingEffect?: number;
}

interface GarminSleepDTO {
  sleepTimeSeconds: number;
  sleepStartTimestampGMT: number;
  sleepEndTimestampGMT: number;
  deepSleepSeconds: number;
  lightSleepSeconds: number;
  remSleepSeconds: number;
}

interface GarminSleepData {
  dailySleepDTO: GarminSleepDTO;
  restingHeartRate: number;
  avgOvernightHrv: number;
}

interface GarminHeartRate {
  restingHeartRate: number;
}

interface GarminActivityDetail {
  activityId: number;
  metadataDTO?: {
    hasSplits?: boolean;
    hasHrTimeInZones?: boolean;
  };
  summaryDTO?: {
    trainingEffect?: number;      // aerobic training effect
    anaerobicTrainingEffect?: number;
    activityTrainingLoad?: number; // actual Garmin API field name
    trainingLoad?: number;
    trainingStressScore?: number;
    vo2MaxValue?: number;
    averageHR?: number;
    maxHR?: number;
    averageSpeed?: number;
    averageRunCadence?: number;
    maxRunCadence?: number;
    strideLength?: number;
    groundContactTime?: number;
    verticalOscillation?: number;
    duration?: number;
    distance?: number;
    calories?: number;
  };
  splitSummaries?: Array<{
    distance?: number;
    duration?: number;
    averageSpeed?: number;
    averageHR?: number;
    maxHR?: number;
    averageRunCadence?: number;
    maxRunCadence?: number;
    strideLength?: number;
    groundContactTime?: number;
    verticalOscillation?: number;
    splitType?: string;
  }>;
  // field names vary by firmware version
  aerobicTrainingEffect?: number;
  trainingEffect?: number;
  trainingLoad?: number;
  trainingStressScore?: number;
}

interface GarminBodyBatteryEvent {
  bodyBatteryLevel: number;
  eventType: string;
  eventTimestampGMT: string;
}

interface GarminConnectInstance {
  login(username?: string, password?: string): Promise<GarminConnectInstance>;
  exportTokenToFile(dirPath: string): void;
  loadTokenByFile(dirPath: string): void;
  getUserProfile(): Promise<{ displayName: string }>;
  getActivities(start?: number, limit?: number, activityType?: string): Promise<GarminActivity[]>;
  getSteps(date?: Date): Promise<number>;
  getSleepData(date?: Date): Promise<GarminSleepData>;
  getHeartRate(date?: Date): Promise<GarminHeartRate>;
  get<T>(url: string, data?: unknown): Promise<T>;
}

// --- Public types ---

export const SUPPORTED_METRICS = [
  "steps",
  "distance",
  "restingHeartRate",
  "sleepDuration",
  "activeMinutes",
  "calories",
  "sleepEfficiency",
  "dailyVo2Max",
  "runVo2Max"
] as const;

export type SupportedMetric = (typeof SUPPORTED_METRICS)[number];
export type UnitSystem = "metric" | "imperial";

export interface MetricPoint {
  date: string;
  value: number | null;
}

export interface MetricResult {
  metric: SupportedMetric;
  metricLabel: string;
  displayUnit: string;
  points: MetricPoint[];
  source: "sample" | "live";
}

export interface SingleMetricResult {
  metric: SupportedMetric;
  metricLabel: string;
  displayUnit: string;
  date: string;
  value: number | null;
  source: "sample" | "live";
}

export interface ExerciseSession {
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
}

export type ActivityStreamId =
  | "heartRateBpm"
  | "cadenceSpm"
  | "paceMinPerKm"
  | "powerWatts"
  | "elevationMeters"
  | "gradePercent";

export interface AnalyzeRunOptions {
  maxHeartRateBpm?: number;
  ftpWatts?: number;
  resolutionSeconds: number;
  units: UnitSystem;
}

export interface RunAnalysisResult {
  activityId: string;
  units: UnitSystem;
  heartRate: {
    averageBpm: number | null;
    maxBpm: number | null;
    driftPercent: number | null;
    decouplingPercent: number | null;
    timeInZonesMinutes: Record<"z1" | "z2" | "z3" | "z4" | "z5", number>;
    zoneBoundariesBpm: {
      z1Max: number;
      z2Max: number;
      z3Max: number;
      z4Max: number;
      z5Max: number;
      maxHr: number;
    };
  };
  pace: {
    average: number | null;
    unit: "min/km" | "min/mi";
    firstThirdAverage: number | null;
    lastThirdAverage: number | null;
    fadePercent: number | null;
  };
  cadence: {
    averageSpm: number | null;
    stabilityCvPercent: number | null;
  };
  power: {
    averageWatts: number | null;
    maxWatts: number | null;
    ftpWatts: number;
    timeInZonesMinutes: Record<"z1" | "z2" | "z3" | "z4" | "z5", number>;
    zoneBoundariesWatts: {
      z1Max: number;
      z2Max: number;
      z3Max: number;
      z4Max: number;
      z5Max: number;
    };
  };
}

export interface RunTrendOptions {
  periodDays: number;
  maxRuns: number;
  maxHeartRateBpm?: number;
  ftpWatts?: number;
  resolutionSeconds: number;
  units: UnitSystem;
}

export interface CoachingDecisionOptions extends RunTrendOptions {
  minRunsForConfidence: number;
}

export interface CoachingDecisionResult {
  decision: "green" | "amber" | "red";
  confidence: "low" | "medium" | "high";
  flags: string[];
  thresholds: {
    maxAvgDecouplingPercent: number;
    maxAvgPaceFadePercent: number;
    maxAvgHeartRateDriftPercent: number;
  };
  trends: RunTrendResult | null;
}

export interface RunTrendResult {
  periodDays: number;
  units: UnitSystem;
  runCount: number;
  runs: Array<{
    activityId: string;
    localDate: string;
    distance: number | null;
    distanceUnit: "km" | "mi";
    averagePace: number | null;
    paceUnit: "min/km" | "min/mi";
    averageHeartRateBpm: number | null;
    averagePowerWatts: number | null;
    powerZone4PlusMinutes: number | null;
    heartRateDriftPercent: number | null;
    decouplingPercent: number | null;
    paceFadePercent: number | null;
  }>;
  trends: {
    avgHeartRateBpm: number | null;
    avgPace: number | null;
    avgHeartRateDriftPercent: number | null;
    avgDecouplingPercent: number | null;
    avgPaceFadePercent: number | null;
    avgPowerWatts: number | null;
    avgPowerZone4PlusMinutes: number | null;
  };
}

export interface ActivityDetailResult {
  hasSplits: boolean;
  hasHrTimeInZones: boolean;
  summary: {
    durationSeconds: number | null;
    distance: number | null;
    distanceUnit: "km" | "mi";
    averageHeartRateBpm: number | null;
    maxHeartRateBpm: number | null;
    averageCadenceSpm: number | null;
    maxCadenceSpm: number | null;
    strideLengthMeters: number | null;
    groundContactTimeMs: number | null;
    verticalOscillationCm: number | null;
    averagePace: number | null;
    averagePaceUnit: "min/km" | "min/mi";
  };
  splits: Array<{
    splitIndex: number;
    splitType: string | null;
    durationSeconds: number | null;
    distance: number | null;
    distanceUnit: "km" | "mi";
    averageHeartRateBpm: number | null;
    maxHeartRateBpm: number | null;
    averageCadenceSpm: number | null;
    maxCadenceSpm: number | null;
    strideLengthMeters: number | null;
    groundContactTimeMs: number | null;
    verticalOscillationCm: number | null;
    averagePace: number | null;
    averagePaceUnit: "min/km" | "min/mi";
  }>;
}

export interface ActivityStreamPoint {
  elapsedSeconds: number;
  timestamp: string;
  value: number;
}

export interface ActivityStreamSeries {
  streamId: ActivityStreamId;
  unit: "bpm" | "spm" | "min/km" | "min/mi" | "watts" | "m" | "%";
  points: ActivityStreamPoint[];
}

export interface ActivityStreamsResult {
  activityId: string;
  sampleIntervalSeconds: number;
  source: "tcx";
  streams: ActivityStreamSeries[];
  trackpointCount: number;
}

interface ParsedTrackpoint {
  timestamp: string;
  elapsedSeconds: number;
  heartRateBpm: number | null;
  cadenceSpm: number | null;
  paceMinPerKm: number | null;
  powerWatts: number | null;
  elevationMeters: number | null;
  gradePercent: number | null;
}

// --- Metric metadata ---

const METRIC_META: Record<SupportedMetric, { label: string; unitMetric: string; unitImperial: string }> = {
  steps:            { label: "Steps",             unitMetric: "steps",     unitImperial: "steps" },
  distance:         { label: "Distance",           unitMetric: "km",        unitImperial: "mi" },
  restingHeartRate: { label: "Resting Heart Rate", unitMetric: "bpm",       unitImperial: "bpm" },
  sleepDuration:    { label: "Sleep Duration",     unitMetric: "h",         unitImperial: "h" },
  activeMinutes:    { label: "Active Minutes",     unitMetric: "min",       unitImperial: "min" },
  calories:         { label: "Calories",           unitMetric: "kcal",      unitImperial: "kcal" },
  sleepEfficiency:  { label: "Sleep Efficiency",   unitMetric: "%",         unitImperial: "%" },
  dailyVo2Max:      { label: "Daily VO2 Max",      unitMetric: "ml/kg/min", unitImperial: "ml/kg/min" },
  runVo2Max:        { label: "Run VO2 Max",         unitMetric: "ml/kg/min", unitImperial: "ml/kg/min" }
};

// --- Daily user summary type (from usersummary-service) ---

interface GarminDailySummary {
  totalKilocalories: number;
  activeKilocalories: number;
  totalSteps: number;
  activeSeconds: number;
  moderateIntensityMinutes: number;
  vigorousIntensityMinutes: number;
  vo2MaxValue: number | null;
  // body battery fields (names confirmed from usersummary-service response)
  bodyBatteryChargedValue: number | null;
  bodyBatteryDrainedValue: number | null;
  bodyBatteryHighestValue: number | null;
  bodyBatteryLowestValue: number | null;
  bodyBatteryMostRecentValue: number | null;
  bodyBatteryAtWakeTime: number | null;
}

// --- Module-level session singleton (shared across all GarminClient instances per process) ---

let _moduleGC: GarminConnectInstance | null = null;
let _moduleGCInitialising: Promise<GarminConnectInstance> | null = null;
let _moduleUserHash: string | null = null;

async function getModuleGC(): Promise<GarminConnectInstance> {
  if (_moduleGC) return _moduleGC;
  // Coalesce concurrent calls into one init
  if (_moduleGCInitialising) return _moduleGCInitialising;

  _moduleGCInitialising = (async () => {
    const gc = new GarminConnect({
      username: process.env.GARMIN_USERNAME!,
      password: process.env.GARMIN_PASSWORD!,
    });

    const tokenDir = process.env.GARMIN_TOKEN_DIR;
    let loadedFromToken = false;

    if (tokenDir) {
      try {
        gc.loadTokenByFile(tokenDir);
        loadedFromToken = true;
      } catch {
        // no token file yet — will login fresh
      }
    }

    // Only hit SSO if we don't have cached tokens — avoids triggering Cloudflare rate limits
    if (!loadedFromToken) {
      await gc.login();
      if (tokenDir) {
        try { gc.exportTokenToFile(tokenDir); } catch { /* non-fatal */ }
      }
    }

    _moduleGC = gc;
    _moduleGCInitialising = null;
    return gc;
  })();

  return _moduleGCInitialising;
}

// --- GarminClient ---

export class GarminClient {
  // connectapi.garmin.com is the library's own API base (used in UrlClass.GC_API).
  // Do NOT use connect.garmin.com/modern/proxy — that is the old web proxy and
  // returns a sign-in HTML page for unauthenticated requests instead of 401,
  // bypassing the library's OAuth2 token-refresh interceptor.
  private readonly _gcApiBase = "https://connectapi.garmin.com";

  private get hasCredentials(): boolean {
    return Boolean(process.env.GARMIN_USERNAME && process.env.GARMIN_PASSWORD);
  }

  private get hasSampleData(): boolean {
    return Boolean(process.env.GARMIN_SAMPLE_DATA_FILE);
  }

  // --- Auth ---

  private async getGC(): Promise<GarminConnectInstance> {
    return getModuleGC();
  }

  private async getUserHash(): Promise<string> {
    if (_moduleUserHash) return _moduleUserHash;
    const gc = await this.getGC();
    const profile = await gc.getUserProfile();
    _moduleUserHash = profile.displayName;
    return _moduleUserHash;
  }

  // --- Public API ---

  async checkConnection(): Promise<{ ok: boolean; mode: "sample" | "live"; message: string }> {
    if (this.hasCredentials) {
      try {
        const gc = await this.getGC();
        const profile = await gc.getUserProfile();
        return { ok: true, mode: "live", message: `Connected to Garmin Connect as ${profile.displayName}.` };
      } catch (err) {
        return {
          ok: false,
          mode: "live",
          message: `Garmin Connect login failed: ${(err as Error).message}. Check GARMIN_USERNAME / GARMIN_PASSWORD.`
        };
      }
    }

    if (this.hasSampleData) {
      const data = await this.loadSampleData();
      return data
        ? { ok: true,  mode: "sample", message: "Sample data loaded." }
        : { ok: false, mode: "sample", message: "Sample data file not readable." };
    }

    return {
      ok: false,
      mode: "sample",
      message: "No credentials or sample data configured. Set GARMIN_USERNAME + GARMIN_PASSWORD for live mode, or GARMIN_SAMPLE_DATA_FILE for sample mode."
    };
  }

  async getMetric(metric: SupportedMetric, periodDays: number, units: UnitSystem): Promise<MetricResult> {
    const meta = METRIC_META[metric];
    const dates = this.lastNDays(periodDays);

    const points = this.hasCredentials
      ? await this.fetchLiveMetric(metric, dates)
      : await this.fetchSampleMetric(metric, dates);

    if (metric === "distance" && units === "imperial") {
      for (const pt of points) {
        if (typeof pt.value === "number") {
          pt.value = Number((pt.value * 0.621371).toFixed(2));
        }
      }
    }

    return {
      metric,
      metricLabel: meta.label,
      displayUnit: units === "imperial" ? meta.unitImperial : meta.unitMetric,
      points,
      source: this.hasCredentials ? "live" : "sample"
    };
  }

  async getMetricForDate(metric: SupportedMetric, date: Date, units: UnitSystem): Promise<SingleMetricResult> {
    const meta = METRIC_META[metric];
    const dateStr = this.dateToIso(date);
    const points = this.hasCredentials
      ? await this.fetchLiveMetric(metric, [dateStr])
      : await this.fetchSampleMetric(metric, [dateStr]);

    let value = points[0]?.value ?? null;
    if (metric === "distance" && units === "imperial" && typeof value === "number") {
      value = Number((value * 0.621371).toFixed(2));
    }

    return {
      metric,
      metricLabel: meta.label,
      displayUnit: units === "imperial" ? meta.unitImperial : meta.unitMetric,
      date: dateStr,
      value,
      source: this.hasCredentials ? "live" : "sample"
    };
  }

  async getExerciseSessions(periodDays: number, units: UnitSystem): Promise<ExerciseSession[]> {
    return this.hasCredentials
      ? this.fetchLiveSessions(periodDays, units)
      : this.fetchSampleSessions(periodDays, units);
  }

  // --- Raw diagnostic ---

  async getRawDailySummary(date?: Date): Promise<Record<string, unknown> | null> {
    if (!this.hasCredentials) return null;
    try {
      const userHash = await this.getUserHash();
      const dateStr = this.dateToIso(date ?? new Date());
      const url = `${this._gcApiBase}/usersummary-service/usersummary/daily/${userHash}?calendarDate=${dateStr}`;
      const gc = await this.getGC();
      return await gc.get<Record<string, unknown>>(url);
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  async getRawActivityDetail(activityId: string): Promise<Record<string, unknown> | null> {
    if (!this.hasCredentials) return null;
    try {
      const gc = await this.getGC();
      const url = `${this._gcApiBase}/activity-service/activity/${activityId}`;
      return await gc.get<Record<string, unknown>>(url);
    } catch (err) {
      return { error: (err as Error).message };
    }
  }

  async getActivityDetail(activityId: string, units: UnitSystem): Promise<ActivityDetailResult | null> {
    if (!this.hasCredentials) return null;

    try {
      const gc = await this.getGC();
      const detailUrl = `${this._gcApiBase}/activity-service/activity/${activityId}`;
      const detail = await gc.get<GarminActivityDetail>(detailUrl);
      const summary = detail?.summaryDTO;
      const splitSummaries = Array.isArray(detail?.splitSummaries) ? detail.splitSummaries : [];

      return {
        hasSplits: Boolean(detail?.metadataDTO?.hasSplits),
        hasHrTimeInZones: Boolean(detail?.metadataDTO?.hasHrTimeInZones),
        summary: {
          durationSeconds: numberOrNull(summary?.duration),
          distance: this.convertDistance(summary?.distance, units),
          distanceUnit: units === "imperial" ? "mi" : "km",
          averageHeartRateBpm: numberOrNull(summary?.averageHR),
          maxHeartRateBpm: numberOrNull(summary?.maxHR),
          averageCadenceSpm: numberOrNull(summary?.averageRunCadence),
          maxCadenceSpm: numberOrNull(summary?.maxRunCadence),
          strideLengthMeters: numberOrNull(summary?.strideLength),
          groundContactTimeMs: numberOrNull(summary?.groundContactTime),
          verticalOscillationCm: numberOrNull(summary?.verticalOscillation),
          averagePace: this.paceFromSpeed(summary?.averageSpeed, units),
          averagePaceUnit: units === "imperial" ? "min/mi" : "min/km"
        },
        splits: splitSummaries.map((split, idx) => ({
          splitIndex: idx + 1,
          splitType: typeof split?.splitType === "string" ? split.splitType : null,
          durationSeconds: numberOrNull(split?.duration),
          distance: this.convertDistance(split?.distance, units),
          distanceUnit: units === "imperial" ? "mi" : "km",
          averageHeartRateBpm: numberOrNull(split?.averageHR),
          maxHeartRateBpm: numberOrNull(split?.maxHR),
          averageCadenceSpm: numberOrNull(split?.averageRunCadence),
          maxCadenceSpm: numberOrNull(split?.maxRunCadence),
          strideLengthMeters: numberOrNull(split?.strideLength),
          groundContactTimeMs: numberOrNull(split?.groundContactTime),
          verticalOscillationCm: numberOrNull(split?.verticalOscillation),
          averagePace: this.paceFromSpeed(split?.averageSpeed, units),
          averagePaceUnit: units === "imperial" ? "min/mi" : "min/km"
        }))
      };
    } catch {
      return null;
    }
  }

  async getActivityStreams(
    activityId: string,
    options: {
      streamIds: ActivityStreamId[];
      resolutionSeconds: number;
      units: UnitSystem;
    }
  ): Promise<ActivityStreamsResult | null> {
    if (!this.hasCredentials) return null;

    try {
      const tcxXml = await this.getActivityTcx(activityId);
      if (!tcxXml) return null;

      const parsed = this.parseTcxTrackpoints(tcxXml);
      const downsampled = this.downsampleTrackpoints(parsed, options.resolutionSeconds);
      const series: ActivityStreamSeries[] = [];

      if (options.streamIds.includes("heartRateBpm")) {
        series.push({
          streamId: "heartRateBpm",
          unit: "bpm",
          points: downsampled
            .filter((p) => typeof p.heartRateBpm === "number")
            .map((p) => ({ elapsedSeconds: p.elapsedSeconds, timestamp: p.timestamp, value: p.heartRateBpm as number }))
        });
      }

      if (options.streamIds.includes("cadenceSpm")) {
        series.push({
          streamId: "cadenceSpm",
          unit: "spm",
          points: downsampled
            .filter((p) => typeof p.cadenceSpm === "number")
            .map((p) => ({ elapsedSeconds: p.elapsedSeconds, timestamp: p.timestamp, value: p.cadenceSpm as number }))
        });
      }

      if (options.streamIds.includes("paceMinPerKm")) {
        series.push({
          streamId: "paceMinPerKm",
          unit: options.units === "imperial" ? "min/mi" : "min/km",
          points: downsampled
            .filter((p) => typeof p.paceMinPerKm === "number")
            .map((p) => ({
              elapsedSeconds: p.elapsedSeconds,
              timestamp: p.timestamp,
              value: options.units === "imperial"
                ? Number(((p.paceMinPerKm as number) * 1.60934).toFixed(2))
                : (p.paceMinPerKm as number)
            }))
        });
      }

      if (options.streamIds.includes("powerWatts")) {
        series.push({
          streamId: "powerWatts",
          unit: "watts",
          points: downsampled
            .filter((p) => typeof p.powerWatts === "number")
            .map((p) => ({ elapsedSeconds: p.elapsedSeconds, timestamp: p.timestamp, value: p.powerWatts as number }))
        });
      }

      if (options.streamIds.includes("elevationMeters")) {
        series.push({
          streamId: "elevationMeters",
          unit: "m",
          points: downsampled
            .filter((p) => typeof p.elevationMeters === "number")
            .map((p) => ({ elapsedSeconds: p.elapsedSeconds, timestamp: p.timestamp, value: p.elevationMeters as number }))
        });
      }

      if (options.streamIds.includes("gradePercent")) {
        series.push({
          streamId: "gradePercent",
          unit: "%",
          points: downsampled
            .filter((p) => typeof p.gradePercent === "number")
            .map((p) => ({ elapsedSeconds: p.elapsedSeconds, timestamp: p.timestamp, value: p.gradePercent as number }))
        });
      }

      return {
        activityId,
        source: "tcx",
        sampleIntervalSeconds: options.resolutionSeconds,
        streams: series,
        trackpointCount: parsed.length
      };
    } catch {
      return null;
    }
  }

  async analyzeRun(activityId: string, options: AnalyzeRunOptions): Promise<RunAnalysisResult | null> {
    const streams = await this.getActivityStreams(activityId, {
      streamIds: ["heartRateBpm", "paceMinPerKm", "cadenceSpm", "powerWatts"],
      resolutionSeconds: options.resolutionSeconds,
      units: options.units
    });
    if (!streams) return null;

    const hrSeries = streams.streams.find((s) => s.streamId === "heartRateBpm")?.points ?? [];
    const paceSeries = streams.streams.find((s) => s.streamId === "paceMinPerKm")?.points ?? [];
    const cadenceSeries = streams.streams.find((s) => s.streamId === "cadenceSpm")?.points ?? [];
    const powerSeries = streams.streams.find((s) => s.streamId === "powerWatts")?.points ?? [];

    const maxHr = Math.max(120, options.maxHeartRateBpm ?? 183);
    const zoneBoundaries = {
      z1Max: Math.round(maxHr * 0.6),
      z2Max: Math.round(maxHr * 0.7),
      z3Max: Math.round(maxHr * 0.8),
      z4Max: Math.round(maxHr * 0.9),
      z5Max: maxHr,
      maxHr
    };

    const hrValues = hrSeries.map((p) => p.value);
    const avgHr = mean(hrValues);
    const maxSeenHr = maxValue(hrValues);

    const hrHalfStats = this.splitSeriesByElapsedHalf(hrSeries);
    const paceHalfStats = this.splitSeriesByElapsedHalf(paceSeries);
    const hrDriftPercent =
      hrHalfStats.firstAvg !== null && hrHalfStats.secondAvg !== null && hrHalfStats.firstAvg > 0
        ? round2(((hrHalfStats.secondAvg - hrHalfStats.firstAvg) / hrHalfStats.firstAvg) * 100)
        : null;

    const firstHalfSpeed = paceHalfStats.firstAvg !== null && paceHalfStats.firstAvg > 0 ? 1 / paceHalfStats.firstAvg : null;
    const secondHalfSpeed = paceHalfStats.secondAvg !== null && paceHalfStats.secondAvg > 0 ? 1 / paceHalfStats.secondAvg : null;
    const decouplingPercent =
      hrHalfStats.firstAvg !== null &&
      hrHalfStats.secondAvg !== null &&
      firstHalfSpeed !== null &&
      secondHalfSpeed !== null &&
      firstHalfSpeed > 0 &&
      secondHalfSpeed > 0
        ? round2((((hrHalfStats.secondAvg / secondHalfSpeed) / (hrHalfStats.firstAvg / firstHalfSpeed)) - 1) * 100)
        : null;

    const zoneTimes = this.computeZoneTimesMinutes(hrSeries, zoneBoundaries);

    const ftpWatts = Math.max(120, options.ftpWatts ?? 250);
    const powerZoneBoundaries = {
      z1Max: Math.round(ftpWatts * 0.8),
      z2Max: Math.round(ftpWatts * 0.9),
      z3Max: Math.round(ftpWatts * 1.0),
      z4Max: Math.round(ftpWatts * 1.1),
      z5Max: Math.round(ftpWatts * 10)
    };
    const powerZoneTimes = this.computePowerZoneTimesMinutes(powerSeries, powerZoneBoundaries);

    const paceThirdStats = this.splitSeriesByElapsedThirds(paceSeries);
    const paceFadePercent =
      paceThirdStats.firstAvg !== null && paceThirdStats.lastAvg !== null && paceThirdStats.firstAvg > 0
        ? round2(((paceThirdStats.lastAvg - paceThirdStats.firstAvg) / paceThirdStats.firstAvg) * 100)
        : null;

    const avgPace = mean(paceSeries.map((p) => p.value));
    const avgCadence = mean(cadenceSeries.map((p) => p.value));
    const cadenceCv = coefficientOfVariationPercent(cadenceSeries.map((p) => p.value));
    const avgPower = mean(powerSeries.map((p) => p.value));
    const maxPower = maxValue(powerSeries.map((p) => p.value));

    return {
      activityId,
      units: options.units,
      heartRate: {
        averageBpm: avgHr,
        maxBpm: maxSeenHr,
        driftPercent: hrDriftPercent,
        decouplingPercent,
        timeInZonesMinutes: zoneTimes,
        zoneBoundariesBpm: zoneBoundaries
      },
      pace: {
        average: avgPace,
        unit: options.units === "imperial" ? "min/mi" : "min/km",
        firstThirdAverage: paceThirdStats.firstAvg,
        lastThirdAverage: paceThirdStats.lastAvg,
        fadePercent: paceFadePercent
      },
      cadence: {
        averageSpm: avgCadence,
        stabilityCvPercent: cadenceCv
      },
      power: {
        averageWatts: avgPower,
        maxWatts: maxPower,
        ftpWatts,
        timeInZonesMinutes: powerZoneTimes,
        zoneBoundariesWatts: powerZoneBoundaries
      }
    };
  }

  async getRunTrends(options: RunTrendOptions): Promise<RunTrendResult | null> {
    const sessions = await this.getExerciseSessions(options.periodDays, options.units);
    const runSessions = sessions
      .filter((s) => typeof s.exerciseType === "string" && s.exerciseType.toLowerCase().includes("run"))
      .sort((a, b) => (a.startTime < b.startTime ? -1 : 1))
      .slice(-options.maxRuns);

    const runs: RunTrendResult["runs"] = [];

    for (const session of runSessions) {
      const analysis = await this.analyzeRun(session.id, {
        maxHeartRateBpm: options.maxHeartRateBpm,
        ftpWatts: options.ftpWatts,
        resolutionSeconds: options.resolutionSeconds,
        units: options.units
      });

      runs.push({
        activityId: session.id,
        localDate: session.localDate,
        distance: session.distanceKm,
        distanceUnit: options.units === "imperial" ? "mi" : "km",
        averagePace: analysis?.pace.average ?? session.averagePaceMinPerKm,
        paceUnit: options.units === "imperial" ? "min/mi" : "min/km",
        averageHeartRateBpm: analysis?.heartRate.averageBpm ?? session.averageHeartRateBpm,
        averagePowerWatts: analysis?.power.averageWatts ?? null,
        powerZone4PlusMinutes: analysis
          ? round2(analysis.power.timeInZonesMinutes.z4 + analysis.power.timeInZonesMinutes.z5)
          : null,
        heartRateDriftPercent: analysis?.heartRate.driftPercent ?? null,
        decouplingPercent: analysis?.heartRate.decouplingPercent ?? null,
        paceFadePercent: analysis?.pace.fadePercent ?? null
      });
    }

    return {
      periodDays: options.periodDays,
      units: options.units,
      runCount: runs.length,
      runs,
      trends: {
        avgHeartRateBpm: mean(runs.map((r) => r.averageHeartRateBpm).filter((v): v is number => typeof v === "number")),
        avgPace: mean(runs.map((r) => r.averagePace).filter((v): v is number => typeof v === "number")),
        avgHeartRateDriftPercent: mean(
          runs.map((r) => r.heartRateDriftPercent).filter((v): v is number => typeof v === "number")
        ),
        avgDecouplingPercent: mean(runs.map((r) => r.decouplingPercent).filter((v): v is number => typeof v === "number")),
        avgPaceFadePercent: mean(runs.map((r) => r.paceFadePercent).filter((v): v is number => typeof v === "number")),
        avgPowerWatts: mean(runs.map((r) => r.averagePowerWatts).filter((v): v is number => typeof v === "number")),
        avgPowerZone4PlusMinutes: mean(
          runs.map((r) => r.powerZone4PlusMinutes).filter((v): v is number => typeof v === "number")
        )
      }
    };
  }

  async getCoachingDecision(options: CoachingDecisionOptions): Promise<CoachingDecisionResult> {
    const trends = await this.getRunTrends(options);
    const flags: string[] = [];
    const thresholds = {
      maxAvgDecouplingPercent: 5,
      maxAvgPaceFadePercent: 4,
      maxAvgHeartRateDriftPercent: 4
    };

    if (!trends || trends.runCount === 0) {
      return {
        decision: "amber",
        confidence: "low",
        flags: ["No runs found in selected window."],
        thresholds,
        trends
      };
    }

    if (trends.trends.avgDecouplingPercent !== null && trends.trends.avgDecouplingPercent > thresholds.maxAvgDecouplingPercent) {
      flags.push("Average decoupling is elevated.");
    }
    if (trends.trends.avgPaceFadePercent !== null && trends.trends.avgPaceFadePercent > thresholds.maxAvgPaceFadePercent) {
      flags.push("Average pace fade is elevated.");
    }
    if (
      trends.trends.avgHeartRateDriftPercent !== null &&
      trends.trends.avgHeartRateDriftPercent > thresholds.maxAvgHeartRateDriftPercent
    ) {
      flags.push("Average HR drift is elevated.");
    }

    let decision: "green" | "amber" | "red" = "green";
    if (flags.length >= 2) decision = "red";
    else if (flags.length === 1) decision = "amber";

    const confidence: "low" | "medium" | "high" =
      trends.runCount >= Math.max(6, options.minRunsForConfidence)
        ? "high"
        : trends.runCount >= options.minRunsForConfidence
          ? "medium"
          : "low";

    return {
      decision,
      confidence,
      flags,
      thresholds,
      trends
    };
  }

  // --- New wellness/readiness metrics ---

  async getBodyBattery(date?: Date): Promise<{ charged: number | null; drained: number | null; current: number | null }> {
    if (!this.hasCredentials) return { charged: null, drained: null, current: null };
    try {
      const gc = await this.getGC();
      const dateStr = this.dateToIso(date ?? new Date());

      // Try dedicated body battery endpoint first
      try {
        const bbUrl = `${this._gcApiBase}/wellness-service/wellness/bodyBattery/events?date=${dateStr}`;
        const events = await gc.get<GarminBodyBatteryEvent[]>(bbUrl);
        if (Array.isArray(events) && events.length > 0) {
          const sorted = [...events].sort((a, b) =>
            a.eventTimestampGMT < b.eventTimestampGMT ? -1 : 1
          );
          const charged = sorted.find((e) => e.eventType === "CHARGED")?.bodyBatteryLevel ?? null;
          const current = sorted[sorted.length - 1]?.bodyBatteryLevel ?? null;
          return { charged, drained: null, current };
        }
      } catch { /* fall through to daily summary */ }

      // Fall back to daily summary — field names confirmed from usersummary-service
      const userHash = await this.getUserHash();
      const url = `${this._gcApiBase}/usersummary-service/usersummary/daily/${userHash}?calendarDate=${dateStr}`;
      const summary = await gc.get<GarminDailySummary>(url);
      if (!summary) return { charged: null, drained: null, current: null };

      return {
        charged: summary.bodyBatteryChargedValue ?? summary.bodyBatteryHighestValue ?? null,
        drained: summary.bodyBatteryDrainedValue ?? summary.bodyBatteryLowestValue ?? null,
        current: summary.bodyBatteryMostRecentValue ?? null
      };
    } catch {
      return { charged: null, drained: null, current: null };
    }
  }

  async getHRV(date?: Date): Promise<number | null> {
    if (!this.hasCredentials) return null;
    try {
      const gc = await this.getGC();
      const sleep = await gc.getSleepData(date ?? new Date());
      return sleep?.avgOvernightHrv > 0 ? sleep.avgOvernightHrv : null;
    } catch {
      return null;
    }
  }

  async getSleepStages(date?: Date): Promise<{ deep: number | null; light: number | null; rem: number | null } | null> {
    if (!this.hasCredentials) return null;
    try {
      const gc = await this.getGC();
      const sleep = await gc.getSleepData(date ?? new Date());
      const dto = sleep?.dailySleepDTO;
      if (!dto) return null;
      return {
        deep: typeof dto.deepSleepSeconds === "number" ? Number((dto.deepSleepSeconds / 3600).toFixed(2)) : null,
        light: typeof dto.lightSleepSeconds === "number" ? Number((dto.lightSleepSeconds / 3600).toFixed(2)) : null,
        rem: typeof dto.remSleepSeconds === "number" ? Number((dto.remSleepSeconds / 3600).toFixed(2)) : null
      };
    } catch {
      return null;
    }
  }

  async getTrainingLoadForDate(date?: Date): Promise<number | null> {
    if (!this.hasCredentials) return null;
    try {
      const dateStr = this.dateToIso(date ?? new Date());
      const gc = await this.getGC();
      const activities = await gc.getActivities(0, 50);
      const dayActivities = activities.filter((a) => a.startTimeLocal.slice(0, 10) === dateStr);
      if (dayActivities.length === 0) return null;

      let totalLoad = 0;
      let found = false;

      for (const act of dayActivities) {
        // Try activity detail for richer training load fields
        try {
          const detailUrl = `${this._gcApiBase}/activity-service/activity/${act.activityId}`;
          const detail = await gc.get<GarminActivityDetail>(detailUrl);
          const load =
            detail?.summaryDTO?.activityTrainingLoad ??
            detail?.summaryDTO?.trainingLoad ??
            detail?.summaryDTO?.trainingStressScore ??
            detail?.trainingLoad ??
            detail?.trainingStressScore ??
            act.trainingLoadScore;
          if (typeof load === "number") {
            totalLoad += load;
            found = true;
          }
        } catch {
          if (typeof act.trainingLoadScore === "number") {
            totalLoad += act.trainingLoadScore;
            found = true;
          }
        }
      }

      return found ? totalLoad : null;
    } catch {
      return null;
    }
  }

  async getActivityAerobicEffect(activityId: string): Promise<number | null> {
    if (!this.hasCredentials) return null;
    try {
      const gc = await this.getGC();
      const detailUrl = `${this._gcApiBase}/activity-service/activity/${activityId}`;
      const detail = await gc.get<GarminActivityDetail>(detailUrl);
      const fromDetail =
        detail?.summaryDTO?.trainingEffect ??
        detail?.aerobicTrainingEffect ??
        detail?.trainingEffect ??
        null;
      if (typeof fromDetail === "number") return fromDetail;

      // Fall back to activity list
      const activities = await gc.getActivities(0, 50);
      const activity = activities.find((a) => String(a.activityId) === activityId);
      return activity?.aerobicTrainingEffect ?? null;
    } catch {
      return null;
    }
  }

  async getActivityTrainingLoad(activityId: string): Promise<number | null> {
    if (!this.hasCredentials) return null;
    try {
      const gc = await this.getGC();
      const detailUrl = `${this._gcApiBase}/activity-service/activity/${activityId}`;
      const detail = await gc.get<GarminActivityDetail>(detailUrl);
      const fromDetail =
        detail?.summaryDTO?.activityTrainingLoad ??
        detail?.summaryDTO?.trainingLoad ??
        detail?.summaryDTO?.trainingStressScore ??
        detail?.trainingLoad ??
        detail?.trainingStressScore ??
        null;
      if (typeof fromDetail === "number") return fromDetail;

      // Fall back to activity list field
      const activities = await gc.getActivities(0, 50);
      const activity = activities.find((a) => String(a.activityId) === activityId);
      return typeof activity?.trainingLoadScore === "number" ? activity.trainingLoadScore : null;
    } catch {
      return null;
    }
  }

  // --- Live metric fetchers ---

  private async fetchLiveMetric(metric: SupportedMetric, dates: string[]): Promise<MetricPoint[]> {
    if (metric === "runVo2Max") {
      return this.fetchRunVo2FromActivities(dates);
    }

    const results: MetricPoint[] = [];

    for (const dateStr of dates) {
      const date = new Date(dateStr + "T12:00:00Z");
      let value: number | null = null;

      try {
        switch (metric) {
          case "steps":
            value = await this.fetchSteps(date);
            break;
          case "restingHeartRate":
            value = await this.fetchRestingHR(date);
            break;
          case "sleepDuration":
            value = await this.fetchSleepHours(date);
            break;
          case "sleepEfficiency":
            value = await this.fetchSleepEfficiency(date);
            break;
          case "calories":
          case "activeMinutes":
          case "distance":
            value = await this.fetchDailySummaryField(date, metric);
            break;
          case "dailyVo2Max":
            value = await this.fetchDailyVo2(date);
            break;
        }
      } catch {
        value = null;
      }

      results.push({ date: dateStr, value });
    }

    return results;
  }

  private async fetchSteps(date: Date): Promise<number | null> {
    const gc = await this.getGC();
    try {
      const steps = await gc.getSteps(date);
      return typeof steps === "number" ? steps : null;
    } catch {
      return null;
    }
  }

  private async fetchRestingHR(date: Date): Promise<number | null> {
    try {
      const gc = await this.getGC();
      const sleep = await gc.getSleepData(date);
      if (sleep?.restingHeartRate && sleep.restingHeartRate > 0) {
        return sleep.restingHeartRate;
      }
      const hr = await gc.getHeartRate(date);
      return hr?.restingHeartRate > 0 ? hr.restingHeartRate : null;
    } catch {
      return null;
    }
  }

  private async fetchSleepHours(date: Date): Promise<number | null> {
    try {
      const gc = await this.getGC();
      const sleep = await gc.getSleepData(date);
      const secs = sleep?.dailySleepDTO?.sleepTimeSeconds;
      return typeof secs === "number" && secs > 0
        ? Number((secs / 3600).toFixed(2))
        : null;
    } catch {
      return null;
    }
  }

  private async fetchSleepEfficiency(date: Date): Promise<number | null> {
    try {
      const gc = await this.getGC();
      const sleep = await gc.getSleepData(date);
      const dto = sleep?.dailySleepDTO;
      if (!dto) return null;
      const windowSecs = (dto.sleepEndTimestampGMT - dto.sleepStartTimestampGMT) / 1000;
      if (!dto.sleepTimeSeconds || !windowSecs || windowSecs <= 0) return null;
      return Number(((dto.sleepTimeSeconds / windowSecs) * 100).toFixed(1));
    } catch {
      return null;
    }
  }

  private async fetchDailySummaryField(
    date: Date,
    field: "calories" | "activeMinutes" | "distance"
  ): Promise<number | null> {
    try {
      const userHash = await this.getUserHash();
      const dateStr = this.dateToIso(date);
      const url = `${this._gcApiBase}/usersummary-service/usersummary/daily/${userHash}?calendarDate=${dateStr}`;
      const gc = await this.getGC();
      const summary = await gc.get<GarminDailySummary>(url);
      if (!summary) return null;

      switch (field) {
        case "calories":
          return typeof summary.totalKilocalories === "number" ? Math.round(summary.totalKilocalories) : null;
        case "activeMinutes": {
          const moderate = summary.moderateIntensityMinutes ?? 0;
          const vigorous = summary.vigorousIntensityMinutes ?? 0;
          const total = moderate + vigorous * 2;
          return total > 0 ? total : Math.round((summary.activeSeconds ?? 0) / 60);
        }
        case "distance":
          return null; // not reliably in usersummary; derive from activities if needed
      }
    } catch {
      return null;
    }
  }

  private async fetchDailyVo2(date: Date): Promise<number | null> {
    try {
      const userHash = await this.getUserHash();
      const dateStr = this.dateToIso(date);
      const url = `${this._gcApiBase}/usersummary-service/usersummary/daily/${userHash}?calendarDate=${dateStr}`;
      const gc = await this.getGC();
      const summary = await gc.get<GarminDailySummary>(url);
      const val = summary?.vo2MaxValue;
      return typeof val === "number" && val > 0 ? val : null;
    } catch {
      return null;
    }
  }

  private async fetchRunVo2FromActivities(dates: string[]): Promise<MetricPoint[]> {
    // VO2 Max from runs is not returned in the activity list; left null for now.
    // A future enhancement could call getActivity(id) per run to get the estimate.
    return dates.map((date) => ({ date, value: null }));
  }

  private async getActivityTcx(activityId: string): Promise<string | null> {
    const gc = await this.getGC();
    const tcxUrl = `${this._gcApiBase}/download-service/export/tcx/activity/${activityId}`;
    const payload = await gc.get<Buffer | string>(tcxUrl);

    if (typeof payload === "string") return payload;
    if (Buffer.isBuffer(payload)) return payload.toString("utf8");
    return null;
  }

  private parseTcxTrackpoints(tcxXml: string): ParsedTrackpoint[] {
    const parser = new XMLParser({
      ignoreAttributes: false,
      removeNSPrefix: true,
      parseTagValue: true,
      trimValues: true
    });
    const parsed = parser.parse(tcxXml) as Record<string, unknown>;
    const root = parsed?.TrainingCenterDatabase as Record<string, unknown> | undefined;
    const activities = root?.Activities as Record<string, unknown> | undefined;
    const firstActivity = firstAsArray(activities?.Activity);
    if (!firstActivity || typeof firstActivity !== "object") return [];

    const laps = asArray((firstActivity as Record<string, unknown>).Lap);
    const allTrackpoints: Array<Record<string, unknown>> = [];
    for (const lap of laps) {
      if (!lap || typeof lap !== "object") continue;
      const tracks = asArray((lap as Record<string, unknown>).Track);
      for (const track of tracks) {
        if (!track || typeof track !== "object") continue;
        const points = asArray((track as Record<string, unknown>).Trackpoint);
        for (const point of points) {
          if (point && typeof point === "object") {
            allTrackpoints.push(point as Record<string, unknown>);
          }
        }
      }
    }

    let firstEpochMs: number | null = null;
    const rawPoints: Array<{
      timestamp: string;
      elapsedSeconds: number;
      distanceMeters: number | null;
      heartRateBpm: number | null;
      cadenceSpm: number | null;
      powerWatts: number | null;
      elevationMeters: number | null;
      gradePercent: number | null;
    }> = [];

    for (const point of allTrackpoints) {
      const timestamp = stringOrNull(point.Time);
      if (!timestamp) continue;

      const epochMs = Date.parse(timestamp);
      if (!Number.isFinite(epochMs)) continue;
      if (firstEpochMs === null) firstEpochMs = epochMs;

      const elapsedSeconds = Math.max(0, Math.round((epochMs - (firstEpochMs as number)) / 1000));
      const distanceMeters = numberOrNull(point.DistanceMeters);
      const elevationMeters = numberOrNull(point.AltitudeMeters);

      const hrObj = point.HeartRateBpm;
      const heartRateBpm =
        hrObj && typeof hrObj === "object"
          ? numberOrNull((hrObj as Record<string, unknown>).Value)
          : null;

      const cadenceFromBase = numberOrNull(point.Cadence);
      const extensions = point.Extensions;
      let cadenceFromExt: number | null = null;
      let powerWatts: number | null = null;
      if (extensions && typeof extensions === "object") {
        const tpx = (extensions as Record<string, unknown>).TPX;
        if (tpx && typeof tpx === "object") {
          cadenceFromExt = numberOrNull((tpx as Record<string, unknown>).RunCadence);
          powerWatts = numberOrNull((tpx as Record<string, unknown>).Watts);
        }
      }

      rawPoints.push({
        timestamp,
        elapsedSeconds,
        distanceMeters,
        elevationMeters,
        heartRateBpm,
        cadenceSpm: cadenceFromBase ?? cadenceFromExt,
        powerWatts,
        gradePercent: null
      });
    }

    const points: ParsedTrackpoint[] = [];
    for (let i = 0; i < rawPoints.length; i += 1) {
      const current = rawPoints[i];
      const prev = i > 0 ? rawPoints[i - 1] : null;
      let paceMinPerKm: number | null = null;

      if (
        prev &&
        typeof current.distanceMeters === "number" &&
        typeof prev.distanceMeters === "number" &&
        current.elapsedSeconds > prev.elapsedSeconds
      ) {
        const deltaDistanceM = current.distanceMeters - prev.distanceMeters;
        const deltaSeconds = current.elapsedSeconds - prev.elapsedSeconds;
        if (deltaDistanceM > 0 && deltaSeconds > 0) {
          const speedMs = deltaDistanceM / deltaSeconds;
          if (speedMs > 0) {
            paceMinPerKm = Number((1000 / speedMs / 60).toFixed(2));
          }
        }
      }

      let gradePercent: number | null = null;
      if (
        prev &&
        typeof current.distanceMeters === "number" &&
        typeof prev.distanceMeters === "number" &&
        typeof current.elevationMeters === "number" &&
        typeof prev.elevationMeters === "number"
      ) {
        const deltaDistanceM = current.distanceMeters - prev.distanceMeters;
        const deltaElevationM = current.elevationMeters - prev.elevationMeters;
        if (deltaDistanceM > 0.5) {
          gradePercent = round2(clamp((deltaElevationM / deltaDistanceM) * 100, -30, 30));
        }
      }

      points.push({
        timestamp: current.timestamp,
        elapsedSeconds: current.elapsedSeconds,
        heartRateBpm: current.heartRateBpm,
        cadenceSpm: current.cadenceSpm,
        paceMinPerKm,
        powerWatts: current.powerWatts,
        elevationMeters: current.elevationMeters,
        gradePercent
      });
    }

    return points;
  }

  private downsampleTrackpoints(points: ParsedTrackpoint[], resolutionSeconds: number): ParsedTrackpoint[] {
    if (resolutionSeconds <= 1 || points.length <= 1) return points;

    const out: ParsedTrackpoint[] = [];
    let lastKept = -Infinity;

    for (const point of points) {
      if (out.length === 0 || point.elapsedSeconds - lastKept >= resolutionSeconds) {
        out.push(point);
        lastKept = point.elapsedSeconds;
      }
    }

    const last = points[points.length - 1];
    const outLast = out[out.length - 1];
    if (last && outLast && last.timestamp !== outLast.timestamp) {
      out.push(last);
    }

    return out;
  }

  private splitSeriesByElapsedHalf(points: ActivityStreamPoint[]): { firstAvg: number | null; secondAvg: number | null } {
    if (points.length < 2) return { firstAvg: null, secondAvg: null };
    const maxElapsed = points[points.length - 1]?.elapsedSeconds ?? 0;
    const mid = maxElapsed / 2;
    const first = points.filter((p) => p.elapsedSeconds <= mid).map((p) => p.value);
    const second = points.filter((p) => p.elapsedSeconds > mid).map((p) => p.value);
    return { firstAvg: mean(first), secondAvg: mean(second) };
  }

  private splitSeriesByElapsedThirds(points: ActivityStreamPoint[]): { firstAvg: number | null; lastAvg: number | null } {
    if (points.length < 3) return { firstAvg: null, lastAvg: null };
    const maxElapsed = points[points.length - 1]?.elapsedSeconds ?? 0;
    const oneThird = maxElapsed / 3;
    const twoThird = oneThird * 2;
    const first = points.filter((p) => p.elapsedSeconds <= oneThird).map((p) => p.value);
    const last = points.filter((p) => p.elapsedSeconds > twoThird).map((p) => p.value);
    return { firstAvg: mean(first), lastAvg: mean(last) };
  }

  private computeZoneTimesMinutes(
    hrPoints: ActivityStreamPoint[],
    zones: { z1Max: number; z2Max: number; z3Max: number; z4Max: number; z5Max: number }
  ): Record<"z1" | "z2" | "z3" | "z4" | "z5", number> {
    const totals = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
    if (hrPoints.length < 2) return totals;

    for (let i = 1; i < hrPoints.length; i += 1) {
      const prev = hrPoints[i - 1];
      const curr = hrPoints[i];
      const deltaSec = Math.max(0, curr.elapsedSeconds - prev.elapsedSeconds);
      if (deltaSec <= 0) continue;
      const hr = curr.value;
      if (!Number.isFinite(hr)) continue;

      if (hr <= zones.z1Max) totals.z1 += deltaSec;
      else if (hr <= zones.z2Max) totals.z2 += deltaSec;
      else if (hr <= zones.z3Max) totals.z3 += deltaSec;
      else if (hr <= zones.z4Max) totals.z4 += deltaSec;
      else totals.z5 += deltaSec;
    }

    return {
      z1: round2(totals.z1 / 60),
      z2: round2(totals.z2 / 60),
      z3: round2(totals.z3 / 60),
      z4: round2(totals.z4 / 60),
      z5: round2(totals.z5 / 60)
    };
  }

  private computePowerZoneTimesMinutes(
    powerPoints: ActivityStreamPoint[],
    zones: { z1Max: number; z2Max: number; z3Max: number; z4Max: number; z5Max: number }
  ): Record<"z1" | "z2" | "z3" | "z4" | "z5", number> {
    const totals = { z1: 0, z2: 0, z3: 0, z4: 0, z5: 0 };
    if (powerPoints.length < 2) return totals;

    for (let i = 1; i < powerPoints.length; i += 1) {
      const prev = powerPoints[i - 1];
      const curr = powerPoints[i];
      const deltaSec = Math.max(0, curr.elapsedSeconds - prev.elapsedSeconds);
      if (deltaSec <= 0) continue;

      const watts = curr.value;
      if (!Number.isFinite(watts)) continue;

      if (watts <= zones.z1Max) totals.z1 += deltaSec;
      else if (watts <= zones.z2Max) totals.z2 += deltaSec;
      else if (watts <= zones.z3Max) totals.z3 += deltaSec;
      else if (watts <= zones.z4Max) totals.z4 += deltaSec;
      else totals.z5 += deltaSec;
    }

    return {
      z1: round2(totals.z1 / 60),
      z2: round2(totals.z2 / 60),
      z3: round2(totals.z3 / 60),
      z4: round2(totals.z4 / 60),
      z5: round2(totals.z5 / 60)
    };
  }

  private paceFromSpeed(speedMetersPerSecond: unknown, units: UnitSystem): number | null {
    const speed = numberOrNull(speedMetersPerSecond);
    if (speed === null || speed <= 0) return null;

    const minPerKm = 1000 / speed / 60;
    if (units === "imperial") {
      return Number((minPerKm * 1.60934).toFixed(2));
    }
    return Number(minPerKm.toFixed(2));
  }

  private convertDistance(distanceMeters: unknown, units: UnitSystem): number | null {
    const meters = numberOrNull(distanceMeters);
    if (meters === null || meters < 0) return null;

    const km = meters / 1000;
    if (units === "imperial") {
      return Number((km * 0.621371).toFixed(2));
    }
    return Number(km.toFixed(2));
  }

  private async fetchLiveSessions(periodDays: number, units: UnitSystem): Promise<ExerciseSession[]> {
    const gc = await this.getGC();
    const fromDate = this.offsetIsoDate(-(periodDays - 1));
    const activities = await gc.getActivities(0, 50);
    const sessions: ExerciseSession[] = [];

    for (const act of activities) {
      const localDate = act.startTimeLocal.slice(0, 10);
      if (localDate < fromDate) continue;

      const distanceKm = act.distance > 0 ? Number((act.distance / 1000).toFixed(2)) : null;
      const avgSpeedMs = act.averageSpeed ?? 0;
      const avgPaceMinPerKm = avgSpeedMs > 0
        ? Number((1000 / avgSpeedMs / 60).toFixed(2))
        : null;

      const displayDistanceKm =
        units === "imperial" && distanceKm !== null
          ? Number((distanceKm * 0.621371).toFixed(2))
          : distanceKm;

      sessions.push({
        id: String(act.activityId),
        exerciseType: act.activityType?.typeKey ?? "unknown",
        startTime: act.startTimeGMT,
        endTime: null,
        localDate,
        distanceKm: displayDistanceKm,
        steps: act.steps > 0 ? act.steps : null,
        caloriesKcal: act.calories > 0 ? Math.round(act.calories) : null,
        averageHeartRateBpm: act.averageHR > 0 ? Math.round(act.averageHR) : null,
        averagePaceMinPerKm: avgPaceMinPerKm,
        activeMinutes: act.duration > 0 ? Math.round(act.duration / 60) : null,
      });
    }

    return sessions.sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
  }

  // --- Sample data fallback ---

  private async fetchSampleMetric(metric: SupportedMetric, dates: string[]): Promise<MetricPoint[]> {
    const sampleData = await this.loadSampleData();
    return dates.map((date) => {
      const value = sampleData?.metrics?.[metric]?.find((p) => p.date === date)?.value ?? null;
      return { date, value: value as number | null };
    });
  }

  private async fetchSampleSessions(periodDays: number, units: UnitSystem): Promise<ExerciseSession[]> {
    const sampleData = await this.loadSampleData();
    const fromDate = this.offsetIsoDate(-(periodDays - 1));
    return (sampleData?.sessions ?? [])
      .filter((s) => s.localDate >= fromDate)
      .map((s) => {
        if (units !== "imperial") return s;
        return {
          ...s,
          distanceKm: typeof s.distanceKm === "number"
            ? Number((s.distanceKm * 0.621371).toFixed(2))
            : null
        };
      })
      .sort((a, b) => (a.startTime < b.startTime ? -1 : 1));
  }

  private async loadSampleData(): Promise<SampleData | null> {
    const filePath = process.env.GARMIN_SAMPLE_DATA_FILE;
    if (!filePath) return null;
    try {
      const raw = await readFile(filePath, "utf8");
      return JSON.parse(raw) as SampleData;
    } catch {
      return null;
    }
  }

  // --- Helpers ---

  private lastNDays(days: number): string[] {
    return Array.from({ length: days }, (_, i) => this.offsetIsoDate(-(days - 1 - i)));
  }

  private offsetIsoDate(offsetDays: number): string {
    const date = new Date();
    date.setUTCDate(date.getUTCDate() + offsetDays);
    return date.toISOString().slice(0, 10);
  }

  private dateToIso(date: Date): string {
    return date.toISOString().slice(0, 10);
  }
}

// --- Sample data types ---

interface SampleData {
  metrics?: Partial<Record<SupportedMetric, MetricPoint[]>>;
  sessions?: ExerciseSession[];
}

function asArray(value: unknown): unknown[] {
  if (Array.isArray(value)) return value;
  if (value === null || value === undefined) return [];
  return [value];
}

function firstAsArray(value: unknown): unknown | null {
  const arr = asArray(value);
  return arr.length > 0 ? arr[0] : null;
}

function numberOrNull(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function stringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.length > 0 ? value : null;
}

function mean(values: number[]): number | null {
  if (values.length === 0) return null;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round2(sum / values.length);
}

function maxValue(values: number[]): number | null {
  if (values.length === 0) return null;
  return round2(Math.max(...values));
}

function coefficientOfVariationPercent(values: number[]): number | null {
  if (values.length < 2) return null;
  const m = mean(values);
  if (m === null || m === 0) return null;
  const variance = values.reduce((acc, v) => acc + (v - m) * (v - m), 0) / values.length;
  const sd = Math.sqrt(variance);
  return round2((sd / m) * 100);
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

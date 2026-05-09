import { Server } from "@modelcontextprotocol/sdk/server/index.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { CallToolRequestSchema, ListToolsRequestSchema } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { GarminClient, type ActivityStreamId, type SupportedMetric, type UnitSystem } from "./garminClient.js";
import {
  type MetricId,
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

const server = new Server(
  {
    name: "garmin-mcp-server",
    version: "0.2.0"
  },
  {
    capabilities: {
      tools: {}
    }
  }
);

type MetricScope = "daily" | "activity";
type ValueType = "scalar" | "object";

interface Capability {
  metricId: MetricId;
  label: string;
  scope: MetricScope;
  valueType: ValueType;
  unit: string;
  available: boolean;
  reason?: string;
}

interface Observation {
  metricId: MetricId;
  scope: MetricScope;
  date?: string;
  activityId?: string;
  value: number | Record<string, number | null> | null;
  unit: string;
  source: "sample" | "live";
  status: "ok" | "unavailable" | "estimated";
  reason?: string;
}

const CAPABILITIES: Capability[] = [
  { metricId: "steps", label: "Steps", scope: "daily", valueType: "scalar", unit: "steps", available: true },
  { metricId: "distance", label: "Distance", scope: "daily", valueType: "scalar", unit: "km", available: false, reason: "daily_distance_not_reliably_exposed_by_usersummary" },
  { metricId: "restingHeartRate", label: "Resting Heart Rate", scope: "daily", valueType: "scalar", unit: "bpm", available: true },
  { metricId: "sleepDuration", label: "Sleep Duration", scope: "daily", valueType: "scalar", unit: "h", available: true },
  { metricId: "activeMinutes", label: "Active Minutes", scope: "daily", valueType: "scalar", unit: "min", available: true },
  { metricId: "calories", label: "Calories", scope: "daily", valueType: "scalar", unit: "kcal", available: true },
  { metricId: "sleepEfficiency", label: "Sleep Efficiency", scope: "daily", valueType: "scalar", unit: "%", available: true },
  { metricId: "dailyVo2Max", label: "Daily VO2 Max", scope: "daily", valueType: "scalar", unit: "ml/kg/min", available: true },
  { metricId: "runVo2Max", label: "Run VO2 Max", scope: "daily", valueType: "scalar", unit: "ml/kg/min", available: false, reason: "run_vo2_max_not_available_from_activity_list" },
  { metricId: "hrv", label: "Overnight HRV", scope: "daily", valueType: "scalar", unit: "milliseconds", available: true },
  { metricId: "bodyBattery", label: "Body Battery", scope: "daily", valueType: "object", unit: "score", available: true },
  { metricId: "sleepStages", label: "Sleep Stages", scope: "daily", valueType: "object", unit: "hours", available: true },
  { metricId: "trainingLoadDaily", label: "Training Load (Daily)", scope: "daily", valueType: "scalar", unit: "score", available: true },
  { metricId: "trainingLoadActivity", label: "Training Load (Activity)", scope: "activity", valueType: "scalar", unit: "score", available: true },
  { metricId: "aerobicTrainingEffect", label: "Aerobic Training Effect", scope: "activity", valueType: "scalar", unit: "score", available: true }
];

const CAPABILITY_MAP = new Map<MetricId, Capability>(CAPABILITIES.map((c) => [c.metricId, c]));

const MetricIdEnum = z.enum([
  "steps",
  "distance",
  "restingHeartRate",
  "sleepDuration",
  "activeMinutes",
  "calories",
  "sleepEfficiency",
  "dailyVo2Max",
  "runVo2Max",
  "hrv",
  "bodyBattery",
  "sleepStages",
  "trainingLoadDaily",
  "trainingLoadActivity",
  "aerobicTrainingEffect"
]);

const UnitsInput = z.enum(["metric", "imperial"]).optional();

const GetObservationsInput = z.object({
  metricIds: z.array(MetricIdEnum).min(1),
  periodDays: z.number().int().min(1).max(90).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  activityIds: z.array(z.string().min(1)).optional(),
  units: UnitsInput
});

const GetActivityInput = z.object({
  activityId: z.string().min(1),
  units: UnitsInput
});

const ActivityStreamIdEnum = z.enum([
  "heartRateBpm",
  "cadenceSpm",
  "paceMinPerKm",
  "powerWatts",
  "elevationMeters",
  "gradePercent"
]);

const GetActivityStreamsInput = z.object({
  activityId: z.string().min(1),
  streamIds: z.array(ActivityStreamIdEnum).min(1).default(["heartRateBpm"]),
  resolutionSeconds: z.number().int().min(1).max(60).default(5),
  units: UnitsInput
});

const AnalyzeRunInput = z.object({
  activityId: z.string().min(1),
  maxHeartRateBpm: z.number().int().min(120).max(240).optional(),
  ftpWatts: z.number().int().min(120).max(700).optional(),
  resolutionSeconds: z.number().int().min(1).max(60).default(5),
  units: UnitsInput
});

const GetRunTrendsInput = z.object({
  periodDays: z.number().int().min(7).max(90).default(28),
  maxRuns: z.number().int().min(1).max(30).default(10),
  maxHeartRateBpm: z.number().int().min(120).max(240).optional(),
  ftpWatts: z.number().int().min(120).max(700).optional(),
  resolutionSeconds: z.number().int().min(1).max(60).default(5),
  units: UnitsInput
});

const GetCoachingDecisionInput = z.object({
  periodDays: z.number().int().min(7).max(90).default(28),
  maxRuns: z.number().int().min(1).max(30).default(10),
  minRunsForConfidence: z.number().int().min(2).max(12).default(4),
  maxHeartRateBpm: z.number().int().min(120).max(240).optional(),
  ftpWatts: z.number().int().min(120).max(700).optional(),
  resolutionSeconds: z.number().int().min(1).max(60).default(5),
  units: UnitsInput
});

const DayInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  units: UnitsInput
});

const WeeklyCoachingPacketInput = z.object({
  athleteId: z.string().min(1).default("athlete"),
  units: z.enum(["metric", "imperial"]).optional(),
  weekEndDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  targetSleepMinutesPerDay: z.number().int().min(300).max(600).default(420)
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: "garmin_list_capabilities",
      description: "List Garmin metric capabilities, scopes, units, and availability status.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} }
    },
    {
      name: "garmin_get_observations",
      description: "Fetch canonical Garmin observations across daily and activity scopes.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          metricIds: {
            type: "array",
            items: { type: "string", enum: [...MetricIdEnum.options] },
            description: "One or more metric identifiers to fetch"
          },
          periodDays: { type: "integer", minimum: 1, maximum: 90, description: "Daily lookback window" },
          startDate: { type: "string", description: "Optional start date YYYY-MM-DD" },
          endDate: { type: "string", description: "Optional end date YYYY-MM-DD (defaults to today)" },
          activityIds: {
            type: "array",
            items: { type: "string" },
            description: "Optional activity IDs for activity-scoped metrics"
          },
          units: {
            type: "string",
            enum: ["metric", "imperial"],
            description: "Unit system for compatible metrics"
          }
        },
        required: ["metricIds"]
      }
    },
    {
      name: "garmin_get_activity",
      description: "Fetch a composite activity object with session summary, detailed running dynamics, training load, and aerobic effect.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          activityId: { type: "string", description: "Garmin activity ID" },
          units: { type: "string", enum: ["metric", "imperial"] }
        },
        required: ["activityId"]
      }
    },
    {
      name: "garmin_get_activity_streams",
      description: "Fetch per-point activity streams from Garmin TCX export (heart rate, cadence, pace, power, elevation, grade).",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          activityId: { type: "string", description: "Garmin activity ID" },
          streamIds: {
            type: "array",
            items: { type: "string", enum: [...ActivityStreamIdEnum.options] },
            description: "One or more stream identifiers"
          },
          resolutionSeconds: {
            type: "integer",
            minimum: 1,
            maximum: 60,
            description: "Downsample interval in seconds (default 5)"
          },
          units: { type: "string", enum: ["metric", "imperial"] }
        },
        required: ["activityId", "streamIds"]
      }
    },
    {
      name: "garmin_analyze_run",
      description: "Analyze one run using streams and return HR drift, zone time, pace fade, and cadence stability.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          activityId: { type: "string", description: "Garmin activity ID" },
          maxHeartRateBpm: {
            type: "integer",
            minimum: 120,
            maximum: 240,
            description: "Optional max HR anchor used for zone-time calculations"
          },
          ftpWatts: {
            type: "integer",
            minimum: 120,
            maximum: 700,
            description: "Optional FTP anchor used for power-zone calculations"
          },
          resolutionSeconds: {
            type: "integer",
            minimum: 1,
            maximum: 60,
            description: "Downsample interval in seconds (default 5)"
          },
          units: { type: "string", enum: ["metric", "imperial"] }
        },
        required: ["activityId"]
      }
    },
    {
      name: "garmin_get_run_trends",
      description: "Aggregate recent run analyses to show trend-level pacing, HR, drift, and decoupling signals.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          periodDays: {
            type: "integer",
            minimum: 7,
            maximum: 90,
            description: "Lookback window for run selection (default 28)"
          },
          maxRuns: {
            type: "integer",
            minimum: 1,
            maximum: 30,
            description: "Maximum number of most recent runs to include (default 10)"
          },
          maxHeartRateBpm: {
            type: "integer",
            minimum: 120,
            maximum: 240,
            description: "Optional max HR anchor used for per-run zone calculations"
          },
          ftpWatts: {
            type: "integer",
            minimum: 120,
            maximum: 700,
            description: "Optional FTP anchor used for per-run power-zone calculations"
          },
          resolutionSeconds: {
            type: "integer",
            minimum: 1,
            maximum: 60,
            description: "Downsample interval in seconds for underlying run analyses (default 5)"
          },
          units: { type: "string", enum: ["metric", "imperial"] }
        }
      }
    },
    {
      name: "garmin_get_coaching_decision",
      description: "Build a compact green/amber/red coaching decision from recent run trends and thresholds.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          periodDays: {
            type: "integer",
            minimum: 7,
            maximum: 90,
            description: "Lookback window for trend evaluation (default 28)"
          },
          maxRuns: {
            type: "integer",
            minimum: 1,
            maximum: 30,
            description: "Maximum number of most recent runs to include (default 10)"
          },
          minRunsForConfidence: {
            type: "integer",
            minimum: 2,
            maximum: 12,
            description: "Minimum runs required before confidence increases (default 4)"
          },
          maxHeartRateBpm: { type: "integer", minimum: 120, maximum: 240 },
          ftpWatts: { type: "integer", minimum: 120, maximum: 700 },
          resolutionSeconds: {
            type: "integer",
            minimum: 1,
            maximum: 60,
            description: "Downsample interval in seconds for underlying analyses (default 5)"
          },
          units: { type: "string", enum: ["metric", "imperial"] }
        }
      }
    },
    {
      name: "garmin_get_day_summary",
      description: "Fetch a composite daily summary object for one date.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          date: { type: "string", description: "Target date in YYYY-MM-DD; defaults to today" },
          units: { type: "string", enum: ["metric", "imperial"] }
        }
      }
    },
    {
      name: "garmin_check_connection",
      description: "Validate Garmin MCP connectivity and configured mode.",
      inputSchema: { type: "object", additionalProperties: false, properties: {} }
    },
    {
      name: "garmin_debug_raw",
      description: "Return raw JSON from Garmin API endpoints for field-name diagnosis. Use when a metric returns null unexpectedly.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          endpoint: {
            type: "string",
            enum: ["daily_summary", "activity_detail"],
            description: "Which raw endpoint to dump"
          },
          date: { type: "string", description: "Date in YYYY-MM-DD for daily_summary" },
          activityId: { type: "string", description: "Activity ID for activity_detail" }
        },
        required: ["endpoint"]
      }
    },
    {
      name: "garmin_get_weekly_coaching_packet",
      description: "Build a weekly coaching packet with raw metrics, derived indicators, risk flags, and a conservative plan decision.",
      inputSchema: {
        type: "object",
        additionalProperties: false,
        properties: {
          athleteId: { type: "string", description: "Athlete identifier included in the packet" },
          units: { type: "string", enum: ["metric", "imperial"], description: "Unit system for compatible metrics" },
          weekEndDate: { type: "string", description: "Optional packet end date in YYYY-MM-DD; defaults to today" },
          targetSleepMinutesPerDay: {
            type: "integer",
            minimum: 300,
            maximum: 600,
            description: "Daily sleep target in minutes used for sleep debt"
          }
        }
      }
    }
  ]
}));

server.setRequestHandler(CallToolRequestSchema, async (request) => {
  const name = request.params.name;
  const args = request.params.arguments ?? {};

  if (name === "garmin_list_capabilities") {
    return textResult(
      JSON.stringify(
        {
          capabilities: CAPABILITIES,
          defaultUnits: "metric"
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_check_connection") {
    const client = new GarminClient();
    return textResult(JSON.stringify(await client.checkConnection(), null, 2));
  }

  if (name === "garmin_debug_raw") {
    const DebugRawInput = z.object({
      endpoint: z.enum(["daily_summary", "activity_detail"]),
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
      activityId: z.string().min(1).optional()
    });
    const a = DebugRawInput.parse(args);
    const client = new GarminClient();
    if (a.endpoint === "daily_summary") {
      const d = a.date ? new Date(a.date + "T12:00:00Z") : new Date();
      const raw = await client.getRawDailySummary(d);
      return textResult(JSON.stringify({ endpoint: "daily_summary", date: a.date ?? toIsoDate(new Date()), raw }, null, 2));
    }
    if (a.endpoint === "activity_detail") {
      if (!a.activityId) throw new Error("activityId required for activity_detail");
      const raw = await client.getRawActivityDetail(a.activityId);
      return textResult(JSON.stringify({ endpoint: "activity_detail", activityId: a.activityId, raw }, null, 2));
    }
    throw new Error("Unknown endpoint.");
  }

  if (name === "garmin_get_observations") {
    const input = GetObservationsInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);
    const source = (await client.checkConnection()).mode;

    const dailyDates = resolveDateWindow(input.periodDays, input.startDate, input.endDate);
    const observations: Observation[] = [];

    for (const metricId of input.metricIds) {
      const capability = CAPABILITY_MAP.get(metricId);
      if (!capability) continue;

      if (!capability.available) {
        if (capability.scope === "daily") {
          for (const date of dailyDates) {
            observations.push(unavailableObservation(metricId, "daily", source, capability.unit, capability.reason, date));
          }
        } else {
          const ids = input.activityIds ?? [];
          for (const activityId of ids) {
            observations.push(unavailableObservation(metricId, "activity", source, capability.unit, capability.reason, undefined, activityId));
          }
        }
        continue;
      }

      if (capability.scope === "daily") {
        observations.push(...(await fetchDailyObservations(client, metricId, dailyDates, units, source)));
      } else {
        observations.push(...(await fetchActivityObservations(client, metricId, input.activityIds ?? [], units, source)));
      }
    }

    return textResult(
      JSON.stringify(
        {
          units,
          observations
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_activity") {
    const input = GetActivityInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);

    const sessions = await client.getExerciseSessions(90, units);
    const session = sessions.find((s) => s.id === input.activityId) ?? null;
    const [aerobicTrainingEffect, trainingLoad, detail] = await Promise.all([
      client.getActivityAerobicEffect(input.activityId),
      client.getActivityTrainingLoad(input.activityId),
      client.getActivityDetail(input.activityId, units)
    ]);

    return textResult(
      JSON.stringify(
        {
          activityId: input.activityId,
          units,
          session,
          detail,
          metrics: {
            aerobicTrainingEffect,
            trainingLoad
          }
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_activity_streams") {
    const input = GetActivityStreamsInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);
    const streamIds = Array.from(new Set(input.streamIds)) as ActivityStreamId[];

    const streamData = await client.getActivityStreams(input.activityId, {
      streamIds,
      resolutionSeconds: input.resolutionSeconds,
      units
    });

    return textResult(
      JSON.stringify(
        {
          activityId: input.activityId,
          units,
          streamIds,
          resolutionSeconds: input.resolutionSeconds,
          streamData
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_analyze_run") {
    const input = AnalyzeRunInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);

    const analysis = await client.analyzeRun(input.activityId, {
      maxHeartRateBpm: input.maxHeartRateBpm,
      ftpWatts: input.ftpWatts,
      resolutionSeconds: input.resolutionSeconds,
      units
    });

    return textResult(
      JSON.stringify(
        {
          activityId: input.activityId,
          units,
          maxHeartRateBpm: input.maxHeartRateBpm ?? 183,
          ftpWatts: input.ftpWatts ?? 250,
          resolutionSeconds: input.resolutionSeconds,
          analysis
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_run_trends") {
    const input = GetRunTrendsInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);

    const trends = await client.getRunTrends({
      periodDays: input.periodDays,
      maxRuns: input.maxRuns,
      maxHeartRateBpm: input.maxHeartRateBpm,
      ftpWatts: input.ftpWatts,
      resolutionSeconds: input.resolutionSeconds,
      units
    });

    return textResult(
      JSON.stringify(
        {
          periodDays: input.periodDays,
          maxRuns: input.maxRuns,
          maxHeartRateBpm: input.maxHeartRateBpm ?? 183,
          ftpWatts: input.ftpWatts ?? 250,
          resolutionSeconds: input.resolutionSeconds,
          units,
          trends
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_coaching_decision") {
    const input = GetCoachingDecisionInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);

    const decision = await client.getCoachingDecision({
      periodDays: input.periodDays,
      maxRuns: input.maxRuns,
      minRunsForConfidence: input.minRunsForConfidence,
      maxHeartRateBpm: input.maxHeartRateBpm,
      ftpWatts: input.ftpWatts,
      resolutionSeconds: input.resolutionSeconds,
      units
    });

    return textResult(
      JSON.stringify(
        {
          periodDays: input.periodDays,
          maxRuns: input.maxRuns,
          minRunsForConfidence: input.minRunsForConfidence,
          maxHeartRateBpm: input.maxHeartRateBpm ?? 183,
          ftpWatts: input.ftpWatts ?? 250,
          resolutionSeconds: input.resolutionSeconds,
          units,
          decision
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_day_summary") {
    const input = DayInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);
    const date = input.date ?? toIsoDate(new Date());
    const d = new Date(date + "T12:00:00Z");

    const [
      steps,
      restingHeartRate,
      sleepDuration,
      activeMinutes,
      calories,
      sleepEfficiency,
      dailyVo2Max,
      hrv,
      bodyBattery,
      sleepStages,
      trainingLoad
    ] = await Promise.all([
      getSingleDailyMetric(client, "steps", d, units),
      getSingleDailyMetric(client, "restingHeartRate", d, units),
      getSingleDailyMetric(client, "sleepDuration", d, units),
      getSingleDailyMetric(client, "activeMinutes", d, units),
      getSingleDailyMetric(client, "calories", d, units),
      getSingleDailyMetric(client, "sleepEfficiency", d, units),
      getSingleDailyMetric(client, "dailyVo2Max", d, units),
      client.getHRV(d),
      client.getBodyBattery(d),
      client.getSleepStages(d),
      client.getTrainingLoadForDate(d)
    ]);

    return textResult(
      JSON.stringify(
        {
          date,
          units,
          summary: {
            steps,
            restingHeartRate,
            sleepDuration,
            activeMinutes,
            calories,
            sleepEfficiency,
            dailyVo2Max,
            hrv,
            bodyBattery,
            sleepStages,
            trainingLoad
          }
        },
        null,
        2
      )
    );
  }

  if (name === "garmin_get_weekly_coaching_packet") {
    const input = WeeklyCoachingPacketInput.parse(args);
    const client = new GarminClient();
    const units = resolveUnits(input.units);
    const packet = await buildWeeklyCoachingPacket(client, {
      athleteId: input.athleteId,
      units,
      weekEndDate: input.weekEndDate,
      targetSleepMinutesPerDay: input.targetSleepMinutesPerDay
    });
    return textResult(JSON.stringify(packet, null, 2));
  }

  throw new Error(`Unknown tool: ${name}`);
});

function textResult(text: string) {
  return {
    content: [{ type: "text", text }]
  };
}

function resolveUnits(units: UnitSystem | undefined): UnitSystem {
  return (units ?? (process.env.GARMIN_UNITS === "imperial" ? "imperial" : "metric")) as UnitSystem;
}

async function fetchDailyObservations(
  client: GarminClient,
  metricId: MetricId,
  dates: string[],
  units: UnitSystem,
  source: "sample" | "live"
): Promise<Observation[]> {
  const observations: Observation[] = [];

  for (const date of dates) {
    const d = new Date(date + "T12:00:00Z");
    let value: number | Record<string, number | null> | null = null;
    let unit = CAPABILITY_MAP.get(metricId)?.unit ?? "";

    if (isSupportedMetric(metricId)) {
      const result = await client.getMetricForDate(metricId, d, units);
      value = result.value;
      unit = result.displayUnit;
    } else {
      switch (metricId) {
        case "hrv":
          value = await client.getHRV(d);
          unit = "milliseconds";
          break;
        case "bodyBattery":
          value = await client.getBodyBattery(d);
          unit = "score";
          break;
        case "sleepStages":
          value = await client.getSleepStages(d);
          unit = "hours";
          break;
        case "trainingLoadDaily":
          value = await client.getTrainingLoadForDate(d);
          unit = "score";
          break;
      }
    }

    observations.push({
      metricId,
      scope: "daily",
      date,
      value,
      unit,
      source,
      status: observationStatus(value),
      reason: observationReason(value)
    });
  }

  return observations;
}

async function fetchActivityObservations(
  client: GarminClient,
  metricId: MetricId,
  activityIds: string[],
  _units: UnitSystem,
  source: "sample" | "live"
): Promise<Observation[]> {
  const observations: Observation[] = [];

  for (const activityId of activityIds) {
    let value: number | null = null;

    switch (metricId) {
      case "aerobicTrainingEffect":
        value = await client.getActivityAerobicEffect(activityId);
        break;
      case "trainingLoadActivity":
        value = await client.getActivityTrainingLoad(activityId);
        break;
    }

    observations.push({
      metricId,
      scope: "activity",
      activityId,
      value,
      unit: CAPABILITY_MAP.get(metricId)?.unit ?? "score",
      source,
      status: observationStatus(value),
      reason: observationReason(value)
    });
  }

  return observations;
}

async function getSingleDailyMetric(
  client: GarminClient,
  metric: SupportedMetric,
  date: Date,
  units: UnitSystem
): Promise<number | null> {
  const result = await client.getMetric(metric, 1, units);
  return result.points[0]?.value ?? null;
}

function unavailableObservation(
  metricId: MetricId,
  scope: MetricScope,
  source: "sample" | "live",
  unit: string,
  reason?: string,
  date?: string,
  activityId?: string
): Observation {
  return {
    metricId,
    scope,
    date,
    activityId,
    value: null,
    unit,
    source,
    status: "unavailable",
    reason: reason ?? "not_supported"
  };
}

async function buildWeeklyCoachingPacket(
  client: GarminClient,
  options: {
    athleteId: string;
    units: UnitSystem;
    weekEndDate?: string;
    targetSleepMinutesPerDay: number;
  }
) {
  const weekEndDate = options.weekEndDate ?? toIsoDate(new Date());
  const today = toIsoDate(new Date());
  if (weekEndDate > today) {
    throw new Error("weekEndDate cannot be in the future.");
  }

  const days = daysBetweenIso(weekEndDate, today) + 1;
  const lookbackDays = Math.max(14, days);

  const [steps, distance, restingHeartRate, sleepDuration, activeMinutes, dailyVo2Max, runVo2Max] = await Promise.all([
    client.getMetric("steps", lookbackDays, options.units),
    client.getMetric("distance", lookbackDays, options.units),
    client.getMetric("restingHeartRate", lookbackDays, options.units),
    client.getMetric("sleepDuration", lookbackDays, options.units),
    client.getMetric("activeMinutes", lookbackDays, options.units),
    client.getMetric("dailyVo2Max", lookbackDays, options.units),
    client.getMetric("runVo2Max", lookbackDays, options.units)
  ]);

  const weeklySlices = {
    steps: takeLast(steps.points, 7),
    distance: takeLast(distance.points, 7),
    restingHeartRate: takeLast(restingHeartRate.points, 7),
    sleepDuration: takeLast(sleepDuration.points, 7),
    activeMinutes: takeLast(activeMinutes.points, 7),
    dailyVo2Max: takeLast(dailyVo2Max.points, 7),
    runVo2Max: takeLast(runVo2Max.points, 7)
  };

  const sleepDebtMinutes = Math.max(
    0,
    weeklySlices.sleepDuration.reduce((acc, p) => {
      const minutes = typeof p.value === "number" ? p.value * 60 : 0;
      const debt = Math.max(0, options.targetSleepMinutesPerDay - minutes);
      return acc + debt;
    }, 0)
  );

  const rhr7 = avg(weeklySlices.restingHeartRate.map((p) => p.value));
  const rhr14 = avg(restingHeartRate.points.slice(-14).map((p) => p.value));
  const vo2Current = latest(weeklySlices.dailyVo2Max.map((p) => p.value));
  const vo2Prev = latest(dailyVo2Max.points.slice(-14, -7).map((p) => p.value));
  const vo2Delta =
    typeof vo2Current === "number" && typeof vo2Prev === "number" ? Number((vo2Current - vo2Prev).toFixed(2)) : null;

  const flags: string[] = [];
  if (typeof rhr7 === "number" && typeof rhr14 === "number" && rhr7 - rhr14 >= 3) {
    flags.push("Resting HR elevated vs 14d baseline.");
  }
  if (sleepDebtMinutes >= 180) {
    flags.push("Sleep debt exceeds 180 minutes over last 7 days.");
  }
  if (typeof vo2Delta === "number" && vo2Delta <= -1) {
    flags.push("VO2 trend declining week-over-week.");
  }

  const decision = flags.length >= 2 ? "amber" : "green";

  return {
    athleteId: options.athleteId,
    source: "garmin-starter",
    units: options.units,
    weekEndDate,
    metrics: weeklySlices,
    derived: {
      restingHeartRate7dAvg: rhr7,
      restingHeartRate14dAvg: rhr14,
      sleepDebtMinutes,
      dailyVo2Delta7d: vo2Delta
    },
    flags,
    decision,
    suggestedVolumeAdjustment: decision === "amber" ? "hold_or_reduce_5_to_10_percent" : "maintain_or_plus_0_to_5_percent"
  };
}
async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});

# AGENTS.md — Garmin MCP Server

## Purpose
Standalone stdio MCP server providing Garmin Connect metrics to Copilot coaching agents. Mirrors the tool shape of the Google Health MCP server so coaching prompts work against either source.

## Build & Run

```powershell
npm run build   # tsc → dist/
npm run dev     # tsx src/index.ts (no build needed, used during development)
npm run start   # node dist/index.js (built output only)
npm test        # vitest run --exclude 'dist/**'
npm run test:watch
```

Prefer npm scripts over direct tool invocations so flags stay consistent with `package.json`.

## Agent Workflow (Do This First)

1. Use sample mode during local/offline development by setting `GARMIN_SAMPLE_DATA_FILE=examples/sample-data.json`.
2. After changing metric mapping or tool handlers, run `npm test`.
3. Before shipping runtime changes, run `npm run build` to verify TypeScript emits cleanly to `dist/`.
4. For live mode validation, run `login.mjs` once to seed token cache, then call `garmin_check_connection`.

## Source Layout

| File | Responsibility |
|---|---|
| `src/index.ts` | MCP server, all tool handlers, CAPABILITIES array, Zod input schemas |
| `src/garminClient.ts` | `GarminClient` class, CJS interop for `garmin-connect`, raw API calls |
| `src/utils.ts` | `MetricId` type, date helpers, aggregation helpers (`avg`, `latest`, `takeLast`) |

`utils.ts` owns `MetricId` specifically to avoid a circular dependency between `garminClient.ts` and `index.ts`.

## Data Modes

Controlled by env vars:

| Mode | Trigger | Use |
|---|---|---|
| **live** | `GARMIN_USERNAME` + `GARMIN_PASSWORD` set | Real Garmin Connect API |
| **sample** | `GARMIN_SAMPLE_DATA_FILE` set | Reads local JSON, offline dev |

Token caching: `GARMIN_TOKEN_DIR` (optional). Tokens are written to `.tokens/` by default. Run `login.mjs` once to populate the cache interactively.

## Metrics

### Daily scope (`scope: "daily"`)

| MetricId | Available | Notes |
|---|---|---|
| `steps` | ✅ | |
| `restingHeartRate` | ✅ | |
| `sleepDuration` | ✅ | Hours |
| `activeMinutes` | ✅ | |
| `calories` | ✅ | kcal |
| `sleepEfficiency` | ✅ | % |
| `dailyVo2Max` | ✅ | |
| `hrv` | ✅ | Overnight, ms |
| `bodyBattery` | ✅ | Object: `{start, end, min, max}` |
| `sleepStages` | ✅ | Object: `{deep, light, rem, awake}` |
| `trainingLoadDaily` | ✅ | |
| `distance` | ❌ | Not reliably exposed by userSummary API |
| `runVo2Max` | ❌ | Not available from activity list |

### Activity scope (`scope: "activity"`)

| MetricId | Notes |
|---|---|
| `trainingLoadActivity` | Per-activity |
| `aerobicTrainingEffect` | Per-activity |

## Adding a New Metric

1. Add a `Capability` entry to the `CAPABILITIES` array in `index.ts` (set `available: true` and correct `scope` / `valueType`).
2. Add the metric string to `MetricIdEnum` in `index.ts` and to `MetricId` union in `utils.ts`.
3. Add fetch logic in `garminClient.ts`.
4. Add the observation-building case in the `garmin_get_observations` handler in `index.ts`.

## Adding a New Tool

1. Define a Zod input schema at the top of `index.ts`.
2. Add the tool descriptor to the `ListToolsRequestSchema` handler.
3. Add the `case` in the `CallToolRequestSchema` handler.
4. Keep tool names prefixed `garmin_` to match the MCP registration in `mcp.json`.

## Activity Streams

- `garmin_get_activity` now includes a richer `detail` object with running dynamics and split summaries when Garmin provides them.
- `garmin_get_activity_streams` returns per-point streams parsed from TCX export:
	- `heartRateBpm`
	- `cadenceSpm`
	- `paceMinPerKm`
	- `powerWatts`
	- `elevationMeters`
	- `gradePercent`
- Stream payloads support downsampling through `resolutionSeconds` (1-60).
- `garmin_analyze_run` computes run-level indicators from stream data (HR drift, decoupling, zone time, pace fade, cadence stability, power zones).
- `garmin_get_run_trends` aggregates recent run analyses to produce trend-level HR, pace, drift, decoupling, and power summaries.
- `garmin_get_coaching_decision` returns a compact green/amber/red decision with confidence and flags based on trend thresholds.

## Key Constraints

- `garmin-connect` is a **CommonJS** package. Always use the `createRequire` wrapper in `garminClient.ts`; do not attempt a direct ESM import.
- `summaryDTO` field names vary by firmware (e.g. `activityTrainingLoad` vs `trainingLoad`). The client nullish-coalesces all known variants — preserve this pattern when adding fields.
- Max lookback window: **90 days** (enforced in Zod schemas).
- All dates are ISO 8601 (`YYYY-MM-DD`). UTC is used internally; `toIsoDate()` in `utils.ts` is the canonical formatter.
- Always use `metric` units by default (`GARMIN_UNITS=metric`).
- If a metric unexpectedly returns null, use `garmin_debug_raw` first and check firmware-specific field name variants before changing logic.

## Where To Look Next

- `README.md` for starter usage and sample payload shape.
- `examples/sample-data.json` for offline data contract examples.
- `src/garminClient.analysis.test.ts` for run analysis expectations and edge-case behavior.

## Environment Variables

| Variable | Required | Purpose |
|---|---|---|
| `GARMIN_USERNAME` | Live mode | Garmin Connect email |
| `GARMIN_PASSWORD` | Live mode | Garmin Connect password |
| `GARMIN_TOKEN_DIR` | Optional | Directory for cached tokens |
| `GARMIN_SAMPLE_DATA_FILE` | Sample mode | Path to sample JSON |
| `GARMIN_UNITS` | Optional | `metric` (default) or `imperial` |

Copy `.env.example` → `.env` and fill in values before running.

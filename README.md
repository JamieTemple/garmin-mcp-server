# Garmin MCP Server (Starter)

Standalone stdio MCP server intended to mirror the Google Health server tool shape for Garmin data.

## Why this starter exists

Garmin Connect APIs are available via the Garmin Connect Developer Program (business onboarding + approval). This starter lets you:

- keep the same MCP tool contract as your Google Health flow
- begin wiring coaching logic now
- swap in official Garmin API calls once credentials and access are available

## Current tool surface

- `garmin_list_capabilities`
- `garmin_get_observations`
- `garmin_get_activity`
- `garmin_get_activity_streams`
- `garmin_analyze_run`
- `garmin_get_run_trends`
- `garmin_get_coaching_decision`
- `garmin_get_day_summary`
- `garmin_get_weekly_coaching_packet`
- `garmin_check_connection`
- `garmin_debug_raw`

## Data modes

This starter supports:

1. `sample` mode: reads from `GARMIN_SAMPLE_DATA_FILE` JSON
2. `live` mode: reads from Garmin Connect via the `garmin-connect` client library

Live mode requires `GARMIN_USERNAME` + `GARMIN_PASSWORD`. Optional token caching is supported via `GARMIN_TOKEN_DIR`.

## Project status

Public read-only use is supported. External code contributions are not being accepted yet.

## Install

```bash
npm install
npm run build
```

## Configure

Set environment values from `.env.example` in your MCP client config.

For immediate local testing, set `GARMIN_SAMPLE_DATA_FILE` to a JSON file with this shape:

```bash
GARMIN_SAMPLE_DATA_FILE=examples/sample-data.json
```

```json
{
  "metrics": {
    "steps": [{ "date": "2026-05-03", "value": 12034 }],
    "distance": [{ "date": "2026-05-03", "value": 8.4 }],
    "restingHeartRate": [{ "date": "2026-05-03", "value": 67 }],
    "sleepDuration": [{ "date": "2026-05-03", "value": 7.1 }],
    "activeMinutes": [{ "date": "2026-05-03", "value": 54 }],
    "calories": [{ "date": "2026-05-03", "value": 2305 }],
    "sleepEfficiency": [{ "date": "2026-05-03", "value": 89 }],
    "dailyVo2Max": [{ "date": "2026-05-03", "value": 43.2 }],
    "runVo2Max": [{ "date": "2026-05-03", "value": 43.7 }]
  },
  "sessions": [
    {
      "id": "run-2026-05-03",
      "exerciseType": "RUN",
      "startTime": "2026-05-03T06:42:00Z",
      "endTime": "2026-05-03T07:28:00Z",
      "localDate": "2026-05-03",
      "distanceKm": 8.4,
      "steps": 9570,
      "caloriesKcal": 612,
      "averageHeartRateBpm": 149,
      "averagePaceMinPerKm": 5.48,
      "activeMinutes": 46
    }
  ]
}
```

## Suggested next implementation steps

1. Add CI workflows for build, test, and vulnerability checks.
2. Expand tests around live-mode error handling and field-name drift.
3. Consider formal packaging and release tagging conventions for downstream users.

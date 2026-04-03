---
name: meta-api-explorer
description: >
  Bridge to the Meta Graph API (v25.0) for performing authenticated GET and POST
  requests against any Meta node — Facebook Pages, Instagram Business accounts,
  Ad Accounts, and more. Use this skill whenever the user wants to query Meta
  APIs, fetch Instagram insights or media, pull Facebook Ad Account performance
  data, retrieve page metrics, or debug Meta API errors. Also trigger when the
  user mentions "Graph API", "Meta API", "IG insights", "ad account insights",
  "Facebook marketing API", access tokens for Meta, or wants raw JSON from any
  /{node-id}/{edge} endpoint. Even if the user just says "pull my Instagram
  stats" or "get my ad spend from Meta", this skill applies.
---

# Meta API Explorer v3 — Multi-Brand Analytics Pipeline

MCP server for the **Meta Graph API v25.0**, purpose-built for multi-brand
marketing pipelines. Extracts Instagram + Facebook metrics across account,
content, and demographic layers with PostgreSQL-ready flattened output.

---

## Architecture Overview

The server exposes **five specialized tools** instead of one generic endpoint.
Each tool encodes the correct v25.0 metric names, period types, and field
structures so callers never need to memorize API schemas.

| Tool                         | Layer                        | Platform  |
|------------------------------|------------------------------|-----------|
| `ig_account_insights`        | Account-level KPIs + demos   | Instagram |
| `ig_media_insights`          | Post / Reel / Story metrics  | Instagram |
| `fb_page_insights`           | Page-level daily metrics     | Facebook  |
| `fb_post_insights`           | Individual post performance  | Facebook  |
| `meta_api_request`           | Raw / custom endpoint        | Any       |

Every tool injects a `brand_id` column into the output so rows from
Supertiendas, Licores, and Moda+Hogar can be merged into a single table
without ambiguity.

---

## Common Parameters (all tools)

| Param          | Type    | Required | Default | Description                            |
|----------------|---------|----------|---------|----------------------------------------|
| `accessToken`  | string  | yes      | —       | Valid Meta token with required scopes   |
| `brandId`      | string  | no       | `""`    | Tag every row (e.g. `"supertiendas"`)  |
| `autoPaginate` | boolean | no       | `true`  | Follow `paging.next` cursors           |
| `since` / `until` | string | no    | —       | Relative: `"yesterday"`, `"last 7 days"`, `"last 28 days"`, or `YYYY-MM-DD` |

---

## Tool 1 — `ig_account_insights`

Fetches account-level Instagram KPIs, follower count, demographics, and
online-followers peak-activity data in a single call.

| Param          | Type   | Required | Description                              |
|----------------|--------|----------|------------------------------------------|
| `igUserId`     | string | yes      | Instagram Business/Creator user ID       |
| `since`        | string | no       | Start date (default: `"last 7 days"`)    |
| `until`        | string | no       | End date (default: `"today"`)            |
| `includeDemographics` | boolean | no | `true` — also pull follower/engaged demographics |
| `includeOnlineFollowers` | boolean | no | `true` — pull `online_followers` hourly data |

**Metrics extracted (period: day, metric_type: total_value):**
`reach`, `views`, `total_interactions`, `accounts_engaged`,
`website_clicks`, `profile_views`, `follows_and_unfollows`

**Plus:** `followers_count` from the user node, and optionally
`follower_demographics` + `engaged_audience_demographics` (lifetime,
this_month) broken out by `age`, `city`, `country`, `gender`.

---

## Tool 2 — `ig_media_insights`

Fetches content-level metrics for a specific post, reel, or image.
Auto-detects `media_product_type` and selects the correct metric set.

| Param     | Type   | Required | Description                          |
|-----------|--------|----------|--------------------------------------|
| `mediaId` | string | yes      | The media object ID                  |

**Fields always returned:**
`like_count`, `comments_count`, `media_product_type`, `timestamp`,
`permalink`, `shortcode`

**Reel / Video insights (auto-selected when media_product_type = REELS):**
`views`, `saved`, `shares`, `total_interactions`,
`ig_reels_avg_watch_time`, `reach`, `ig_reels_video_view_total_time`,
`reposts`, `reels_skip_rate`

**Feed / Image insights (auto-selected otherwise):**
`views`, `saved`, `shares`, `total_interactions`, `profile_visits`,
`profile_activity`, `follows`, `reach`, `reposts`

**Autonomy enrichment:** If the API returns additional high-impact metrics
(`replies`, `navigation`, `clips_replays_count`) they are included
automatically in the output.

---

## Tool 3 — `fb_page_insights`

Daily Facebook Page performance metrics.

| Param    | Type   | Required | Description               |
|----------|--------|----------|---------------------------|
| `pageId` | string | yes      | Facebook Page ID          |
| `since`  | string | no       | Default: `"last 7 days"`  |
| `until`  | string | no       | Default: `"today"`        |

**Metrics (period: day):**
`page_posts_impressions`, `page_impressions_unique`,
`page_post_engagements`, `page_views_total`,
`page_daily_follows_unique`, `page_daily_unfollows_unique`,
`page_negative_feedback`

---

## Tool 4 — `fb_post_insights`

Individual Facebook post performance with reaction breakdowns.

| Param    | Type   | Required | Description          |
|----------|--------|----------|----------------------|
| `postId` | string | yes      | Facebook Post ID     |

**Fields:** `id`, `message`, `created_time`, `permalink_url`

**Insights:**
`post_impressions_organic_unique`, `post_clicks`,
`post_reactions_by_type_total`, `post_activity_by_action_type`,
`post_clicks_by_type` *(autonomy enrichment)*

---

## Tool 5 — `meta_api_request` (raw)

For any custom endpoint not covered by the specialized tools above.
Identical to the v2 generic tool — see `references/raw-tool-usage.md`.

---

## Output Format

All tools return **flattened JSON arrays** where every record contains:

```json
{
  "brand_id": "supertiendas",
  "platform": "instagram",
  "layer": "account",
  "metric": "reach",
  "value": 14523,
  "end_time": "2025-06-15T07:00:00+0000",
  "extracted_at": "2025-06-16T02:30:00Z"
}
```

Numerics are always `int` or `float`. Dates are ISO-8601.
Demographic breakdowns are exploded into one row per dimension value.

---

## Error Resilience

The server uses **metric-level error isolation**: if one metric in a batch
returns an error (e.g. `online_followers` requires a permission you lack),
it is logged as a warning row in the output but the remaining metrics still
return successfully. This ensures 100% data continuity for your daily jobs.

Warning rows look like:
```json
{
  "brand_id": "licores",
  "metric": "online_followers",
  "value": null,
  "error": true,
  "diagnosis": "Missing permission: instagram_manage_insights",
  "suggestion": "Submit for App Review"
}
```

For the full error code reference, see `references/meta-error-codes.md`.

---

## Permissions Matrix

| Tool                    | Required Permissions                                    |
|-------------------------|---------------------------------------------------------|
| `ig_account_insights`   | `instagram_basic`, `instagram_manage_insights`          |
| `ig_media_insights`     | `instagram_basic`, `instagram_manage_insights`          |
| `fb_page_insights`      | `pages_read_engagement`, `read_insights`                |
| `fb_post_insights`      | `pages_read_engagement`, `read_insights`                |
| `meta_api_request`      | Depends on endpoint                                     |

---

## Local Setup

```bash
cd scripts && npm install && npm run build && npm start
```

Claude Desktop config:
```json
{
  "mcpServers": {
    "meta-api-explorer": {
      "command": "node",
      "args": ["/path/to/meta-api-explorer/scripts/dist/index.js"]
    }
  }
}
```

## Python Ingestion

```python
import json, pandas as pd

records = json.loads(tool_output)
df = pd.DataFrame(records)
# Ready for: df.to_sql("ig_account_insights", engine, if_exists="append")
```

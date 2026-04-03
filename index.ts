#!/usr/bin/env node

/**
 * meta-api-explorer v3.0 — Multi-Brand Analytics Pipeline
 *
 * MCP Server for the Meta Graph API v25.0 with five specialized tools
 * for Instagram + Facebook data extraction, optimised for PostgreSQL
 * ingestion and Pandas workflows.
 *
 * Tools:
 *   1. ig_account_insights   — IG account KPIs + demographics
 *   2. ig_media_insights     — IG post/reel/story metrics
 *   3. fb_page_insights      — FB page daily metrics
 *   4. fb_post_insights      — FB individual post performance
 *   5. meta_api_request      — Raw/custom endpoint
 */

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

// ═══════════════════════════════════════════════════════════════════
//  CONSTANTS & METRIC DEFINITIONS
// ═══════════════════════════════════════════════════════════════════

const BASE = "https://graph.facebook.com/v25.0";
const MAX_PAGES = 50;

/** IG Account — daily KPI metrics (period: day, metric_type: total_value) */
const IG_ACCOUNT_METRICS = [
  "reach",
  "views",
  "total_interactions",
  "accounts_engaged",
  "website_clicks",
  "profile_views",
  "follows_and_unfollows",
];

/** IG Account — demographic metrics (period: lifetime) */
const IG_DEMO_METRICS = [
  "follower_demographics",
  "engaged_audience_demographics",
];

/** IG Reels / Video insight metrics */
const IG_REELS_METRICS = [
  "views",
  "saved",
  "shares",
  "total_interactions",
  "ig_reels_avg_watch_time",
  "reach",
  "ig_reels_video_view_total_time",
  "reposts",
  "reels_skip_rate",
  // Autonomy enrichment — high-impact additions available in v25.0
  "replies",
  "clips_replays_count",
];

/** IG Feed / Image insight metrics */
const IG_FEED_METRICS = [
  "views",
  "saved",
  "shares",
  "total_interactions",
  "profile_visits",
  "profile_activity",
  "follows",
  "reach",
  "reposts",
  // Autonomy enrichment
  "replies",
  "navigation",
];

/** IG Media fields to fetch from the media node itself */
const IG_MEDIA_FIELDS = [
  "like_count",
  "comments_count",
  "media_product_type",
  "timestamp",
  "permalink",
  "shortcode",
];

/** FB Page — daily insight metrics */
const FB_PAGE_METRICS = [
  "page_posts_impressions",
  "page_impressions_unique",
  "page_post_engagements",
  "page_views_total",
  "page_daily_follows_unique",
  "page_daily_unfollows_unique",
  "page_negative_feedback",
];

/** FB Post — insight metrics */
const FB_POST_METRICS = [
  "post_impressions_organic_unique",
  "post_clicks",
  "post_reactions_by_type_total",
  "post_activity_by_action_type",
  // Autonomy enrichment
  "post_clicks_by_type",
];

/** FB Post — fields from the post node */
const FB_POST_FIELDS = ["id", "message", "created_time", "permalink_url"];

// ═══════════════════════════════════════════════════════════════════
//  UTILITIES
// ═══════════════════════════════════════════════════════════════════

function nowISO(): string {
  return new Date().toISOString();
}

/**
 * Resolve relative time strings → Unix timestamp strings.
 *   "today" | "yesterday" | "last N days" | "YYYY-MM-DD" | passthrough
 */
function resolveTime(input: string): string {
  const t = input.trim().toLowerCase();
  if (/^\d{8,}$/.test(t)) return t; // already unix

  const sod = new Date();
  sod.setUTCHours(0, 0, 0, 0);

  if (t === "today" || t === "now") {
    return String(Math.floor(sod.getTime() / 1000));
  }
  if (t === "yesterday") {
    sod.setUTCDate(sod.getUTCDate() - 1);
    return String(Math.floor(sod.getTime() / 1000));
  }
  const m = t.match(/^last\s+(\d+)\s+days?$/);
  if (m) {
    sod.setUTCDate(sod.getUTCDate() - parseInt(m[1], 10));
    return String(Math.floor(sod.getTime() / 1000));
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
    const d = new Date(t + "T00:00:00Z");
    if (!isNaN(d.getTime())) return String(Math.floor(d.getTime() / 1000));
  }
  return input; // passthrough
}

// ═══════════════════════════════════════════════════════════════════
//  HTTP LAYER — fetch with Bearer auth
// ═══════════════════════════════════════════════════════════════════

interface MetaApiError {
  message: string;
  type: string;
  code: number;
  error_subcode?: number;
  fbtrace_id?: string;
}

interface MetaErrorEnvelope {
  error: MetaApiError;
}

interface FetchResult {
  ok: boolean;
  data?: unknown;
  error?: MetaApiError;
}

async function metaGet(
  endpoint: string,
  token: string,
  params: Record<string, string> = {}
): Promise<FetchResult> {
  const url = new URL(`${BASE}/${endpoint.replace(/^\/+/, "")}`);
  for (const [k, v] of Object.entries(params)) {
    url.searchParams.set(k, v);
  }

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}` },
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return {
      ok: false,
      error: { message: `Non-JSON (HTTP ${res.status})`, type: "ParseError", code: -1 },
    };
  }

  const obj = json as Record<string, unknown>;
  if (obj.error && typeof obj.error === "object") {
    return { ok: false, error: (obj as MetaErrorEnvelope).error };
  }
  return { ok: true, data: json };
}

async function metaPost(
  endpoint: string,
  token: string,
  params: Record<string, string> = {}
): Promise<FetchResult> {
  const url = new URL(`${BASE}/${endpoint.replace(/^\/+/, "")}`);
  const body = new URLSearchParams(params);

  const res = await fetch(url.toString(), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body,
  });

  let json: unknown;
  try {
    json = await res.json();
  } catch {
    return {
      ok: false,
      error: { message: `Non-JSON (HTTP ${res.status})`, type: "ParseError", code: -1 },
    };
  }

  const obj = json as Record<string, unknown>;
  if (obj.error && typeof obj.error === "object") {
    return { ok: false, error: (obj as MetaErrorEnvelope).error };
  }
  return { ok: true, data: json };
}

/**
 * Fetch with auto-pagination: follows paging.next up to MAX_PAGES.
 * Merges all `data` arrays into one.
 */
async function metaGetPaginated(
  endpoint: string,
  token: string,
  params: Record<string, string> = {},
  paginate = true
): Promise<FetchResult> {
  const first = await metaGet(endpoint, token, params);
  if (!first.ok || !paginate) return first;

  const body = first.data as Record<string, unknown>;
  if (!Array.isArray(body?.data)) return first; // single-object response

  let allData = [...(body.data as unknown[])];
  let nextUrl = (body.paging as Record<string, unknown>)?.next as string | undefined;
  let pages = 1;

  while (nextUrl && pages < MAX_PAGES) {
    const res = await fetch(nextUrl, {
      headers: { Authorization: `Bearer ${token}` },
    });
    let json: unknown;
    try {
      json = await res.json();
    } catch {
      break;
    }
    const page = json as Record<string, unknown>;
    if (page.error) break;
    if (Array.isArray(page.data)) {
      allData = allData.concat(page.data);
    }
    nextUrl = (page.paging as Record<string, unknown>)?.next as string | undefined;
    pages++;
  }

  return { ok: true, data: { ...body, data: allData } };
}

// ═══════════════════════════════════════════════════════════════════
//  ERROR DIAGNOSTICS
// ═══════════════════════════════════════════════════════════════════

function diagnose(err: MetaApiError): {
  diagnosis: string;
  suggestion: string;
  required_permission?: string;
} {
  const permHint = err.message.match(
    /(?:permission|scope)[:\s]*[`'"]?([\w_]+)[`'"]?/i
  )?.[1];

  switch (err.code) {
    case 4:
    case 32:
      return {
        diagnosis: "API rate limit reached.",
        suggestion: "Back off ~1 hour or use a System User token.",
      };
    case 190:
      return {
        diagnosis: "Invalid or expired access token.",
        suggestion:
          err.error_subcode === 463
            ? "Token expired — exchange for a long-lived token."
            : "Regenerate at developers.facebook.com/tools/explorer/",
      };
    case 10:
      return {
        diagnosis: "Missing required permission.",
        suggestion: "Submit the permission for App Review.",
        required_permission: permHint,
      };
    case 100:
      return {
        diagnosis:
          err.error_subcode === 33
            ? "Unsupported GET — try method POST."
            : "Invalid parameter.",
        suggestion: "Check field names, IDs, date formats.",
      };
    case 200:
    case 299:
      return {
        diagnosis: "Insufficient token scope.",
        suggestion: "Re-authenticate with the required permission.",
        required_permission: permHint,
      };
    case 803:
      return {
        diagnosis: "Node ID does not exist or is not visible.",
        suggestion: "Verify the ID and token access.",
      };
    default:
      return {
        diagnosis: `Meta error code ${err.code}.`,
        suggestion:
          "See developers.facebook.com/docs/graph-api/guides/error-handling",
      };
  }
}

/** Build a structured error text response for MCP */
function errorResponse(err: MetaApiError, brandId: string, platform: string) {
  const d = diagnose(err);
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            ok: false,
            brand_id: brandId,
            platform,
            meta_error_code: err.code,
            meta_error_subcode: err.error_subcode,
            meta_error_type: err.type,
            message: err.message,
            ...d,
            fbtrace_id: err.fbtrace_id,
          },
          null,
          2
        ),
      },
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════
//  FLATTENING ENGINE
// ═══════════════════════════════════════════════════════════════════

interface FlatRow {
  [key: string]: unknown;
}

/**
 * Core flattener for insights responses.
 * Handles:
 *   - Standard insights: { data: [{ name, values: [{value, end_time}] }] }
 *   - v25 total_value:   { data: [{ name, total_value: { value: N } }] }
 *   - Demographics:      { data: [{ name, total_value: { breakdowns: [{dimension_keys, results}] } }] }
 */
function flattenInsights(
  data: unknown[],
  base: Record<string, unknown>
): FlatRow[] {
  const rows: FlatRow[] = [];

  for (const item of data as Record<string, unknown>[]) {
    const metricName = item.name as string;
    const period = (item.period as string) ?? null;

    // ── Shape 1: Classic values array ──
    if (Array.isArray(item.values)) {
      for (const v of item.values as Record<string, unknown>[]) {
        rows.push({
          ...base,
          metric: metricName,
          period,
          value: v.value ?? null,
          end_time: v.end_time ?? null,
        });
      }
      continue;
    }

    // ── Shape 2: total_value (v25+ format) ──
    const tv = item.total_value as Record<string, unknown> | undefined;
    if (tv) {
      // Plain scalar
      if (tv.value !== undefined && !tv.breakdowns) {
        rows.push({
          ...base,
          metric: metricName,
          period,
          value: tv.value,
          end_time: (item.end_time as string) ?? null,
        });
        continue;
      }

      // Demographic breakdowns
      if (Array.isArray(tv.breakdowns)) {
        for (const bd of tv.breakdowns as Record<string, unknown>[]) {
          const dimKeys = bd.dimension_keys as string[];
          const results = bd.results as Record<string, unknown>[];
          if (!dimKeys || !results) continue;

          for (const r of results) {
            const dimValues = r.dimension_values as string[];
            const row: FlatRow = {
              ...base,
              metric: metricName,
              period,
              value: r.value ?? null,
              end_time: (item.end_time as string) ?? null,
            };
            // Explode dimension keys into columns
            dimKeys.forEach((dk, i) => {
              row[`dimension_${dk}`] = dimValues?.[i] ?? null;
            });
            rows.push(row);
          }
        }
        continue;
      }
    }

    // ── Fallback: include the raw item ──
    rows.push({
      ...base,
      metric: metricName,
      period,
      value: item.value ?? item.total_value ?? null,
      end_time: (item.end_time as string) ?? null,
    });
  }

  return rows;
}

/**
 * Generic list flattener (media feeds, post lists, etc.)
 * Flattens one level of nesting and injects base columns.
 */
function flattenList(
  data: unknown[],
  base: Record<string, unknown>
): FlatRow[] {
  return (data as Record<string, unknown>[]).map((item) => {
    const flat: FlatRow = { ...base };
    for (const [k, v] of Object.entries(item)) {
      if (typeof v === "object" && v !== null && !Array.isArray(v)) {
        // Flatten one level of nested objects (e.g. reactions breakdown)
        for (const [nk, nv] of Object.entries(v as Record<string, unknown>)) {
          flat[`${k}_${nk}`] = nv;
        }
      } else {
        flat[k] = v;
      }
    }
    return flat;
  });
}

// ═══════════════════════════════════════════════════════════════════
//  METRIC-LEVEL ERROR ISOLATION
// ═══════════════════════════════════════════════════════════════════

/**
 * Attempt to fetch insights for a list of metrics. If the batch call fails
 * (e.g. one metric is invalid), fall back to fetching each metric individually,
 * yielding warning rows for any that fail.
 */
async function resilientInsightsFetch(
  endpoint: string,
  token: string,
  metrics: string[],
  extraParams: Record<string, string>,
  base: Record<string, unknown>
): Promise<FlatRow[]> {
  // Try batch first
  const batchParams = {
    ...extraParams,
    metric: metrics.join(","),
  };
  const batchResult = await metaGetPaginated(endpoint, token, batchParams);

  if (batchResult.ok) {
    const body = batchResult.data as Record<string, unknown>;
    if (Array.isArray(body.data)) {
      return flattenInsights(body.data as unknown[], base);
    }
    return [];
  }

  // Batch failed — fall back to per-metric calls for isolation
  const rows: FlatRow[] = [];

  for (const metric of metrics) {
    const params = { ...extraParams, metric };
    const result = await metaGet(endpoint, token, params);

    if (result.ok) {
      const body = result.data as Record<string, unknown>;
      if (Array.isArray(body.data)) {
        rows.push(...flattenInsights(body.data as unknown[], base));
      }
    } else {
      // Warning row — preserves data continuity
      const d = result.error ? diagnose(result.error) : { diagnosis: "Unknown", suggestion: "" };
      rows.push({
        ...base,
        metric,
        value: null,
        end_time: null,
        error: true,
        error_code: result.error?.code ?? -1,
        diagnosis: d.diagnosis,
        suggestion: d.suggestion,
        required_permission: d.required_permission ?? null,
      });
    }
  }

  return rows;
}

// ═══════════════════════════════════════════════════════════════════
//  MCP SERVER + TOOL REGISTRATION
// ═══════════════════════════════════════════════════════════════════

const server = new McpServer({
  name: "meta-api-explorer",
  version: "3.0.0",
});

// ───────────────────────────────────────────────────────────────
// TOOL 1: ig_account_insights
// ───────────────────────────────────────────────────────────────
server.tool(
  "ig_account_insights",
  "Fetch Instagram account-level KPIs (reach, views, interactions, " +
    "follows, profile_views, website_clicks), follower_count, demographics, " +
    "and online_followers. Returns flattened rows tagged with brand_id.",
  {
    igUserId: z.string().describe("Instagram Business/Creator user ID"),
    accessToken: z.string().describe("Meta access token"),
    brandId: z.string().default("").describe("Brand identifier for multi-brand pipelines"),
    since: z.string().default("last 7 days").describe("Start date (relative or YYYY-MM-DD)"),
    until: z.string().default("today").describe("End date"),
    includeDemographics: z.boolean().default(true).describe("Include follower & engaged demographics"),
    includeOnlineFollowers: z.boolean().default(true).describe("Include online_followers hourly data"),
    autoPaginate: z.boolean().default(true),
  },
  async ({ igUserId, accessToken, brandId, since, until, includeDemographics, includeOnlineFollowers, autoPaginate }) => {
    try {
      const extractedAt = nowISO();
      const base = {
        brand_id: brandId,
        platform: "instagram",
        layer: "account",
        ig_user_id: igUserId,
        extracted_at: extractedAt,
      };

      const allRows: FlatRow[] = [];

      // ── 1. Daily KPI metrics ──
      const kpiMetrics = [...IG_ACCOUNT_METRICS];
      if (includeOnlineFollowers) kpiMetrics.push("online_followers");

      const kpiRows = await resilientInsightsFetch(
        `${igUserId}/insights`,
        accessToken,
        kpiMetrics,
        {
          period: "day",
          metric_type: "total_value",
          since: resolveTime(since),
          until: resolveTime(until),
        },
        base
      );
      allRows.push(...kpiRows);

      // ── 2. followers_count from user node ──
      const userResult = await metaGet(igUserId, accessToken, {
        fields: "followers_count",
      });
      if (userResult.ok) {
        const userData = userResult.data as Record<string, unknown>;
        allRows.push({
          ...base,
          metric: "followers_count",
          period: "snapshot",
          value: userData.followers_count ?? null,
          end_time: extractedAt,
        });
      }

      // ── 3. Demographics (lifetime, this_month) ──
      if (includeDemographics) {
        const demoRows = await resilientInsightsFetch(
          `${igUserId}/insights`,
          accessToken,
          IG_DEMO_METRICS,
          {
            period: "lifetime",
            timeframe: "this_month",
            metric_type: "total_value",
          },
          { ...base, layer: "demographics" }
        );
        allRows.push(...demoRows);
      }

      return {
        content: [{ type: "text" as const, text: JSON.stringify(allRows, null, 2) }],
      };
    } catch (err: unknown) {
      return networkError(err, brandId, "instagram");
    }
  }
);

// ───────────────────────────────────────────────────────────────
// TOOL 2: ig_media_insights
// ───────────────────────────────────────────────────────────────
server.tool(
  "ig_media_insights",
  "Fetch content-level Instagram metrics for a specific post, reel, " +
    "or story. Auto-detects media_product_type and selects the correct " +
    "metric set (reels vs feed). Returns flattened rows.",
  {
    mediaId: z.string().describe("Instagram media object ID"),
    accessToken: z.string().describe("Meta access token"),
    brandId: z.string().default(""),
  },
  async ({ mediaId, accessToken, brandId }) => {
    try {
      const extractedAt = nowISO();
      const base = {
        brand_id: brandId,
        platform: "instagram",
        layer: "media",
        media_id: mediaId,
        extracted_at: extractedAt,
      };

      const allRows: FlatRow[] = [];

      // ── 1. Fetch media fields ──
      const mediaResult = await metaGet(mediaId, accessToken, {
        fields: IG_MEDIA_FIELDS.join(","),
      });

      let mediaType = "FEED"; // default

      if (mediaResult.ok) {
        const mediaData = mediaResult.data as Record<string, unknown>;
        mediaType = (mediaData.media_product_type as string) ?? "FEED";

        // Add a row with the media metadata
        allRows.push({
          ...base,
          metric: "__media_metadata",
          media_product_type: mediaType,
          like_count: mediaData.like_count ?? null,
          comments_count: mediaData.comments_count ?? null,
          timestamp: mediaData.timestamp ?? null,
          permalink: mediaData.permalink ?? null,
          shortcode: mediaData.shortcode ?? null,
          value: null,
          end_time: (mediaData.timestamp as string) ?? null,
        });
      }

      // ── 2. Select metrics by type ──
      const metricSet =
        mediaType === "REELS" || mediaType === "IGTV"
          ? IG_REELS_METRICS
          : IG_FEED_METRICS;

      const insightRows = await resilientInsightsFetch(
        `${mediaId}/insights`,
        accessToken,
        metricSet,
        {},
        base
      );
      allRows.push(...insightRows);

      return {
        content: [{ type: "text" as const, text: JSON.stringify(allRows, null, 2) }],
      };
    } catch (err: unknown) {
      return networkError(err, brandId, "instagram");
    }
  }
);

// ───────────────────────────────────────────────────────────────
// TOOL 3: fb_page_insights
// ───────────────────────────────────────────────────────────────
server.tool(
  "fb_page_insights",
  "Fetch Facebook Page daily insights: impressions, engagements, " +
    "page views, follows/unfollows, and negative feedback. " +
    "Returns flattened rows tagged with brand_id.",
  {
    pageId: z.string().describe("Facebook Page ID"),
    accessToken: z.string().describe("Meta access token (Page token)"),
    brandId: z.string().default(""),
    since: z.string().default("last 7 days"),
    until: z.string().default("today"),
    autoPaginate: z.boolean().default(true),
  },
  async ({ pageId, accessToken, brandId, since, until }) => {
    try {
      const base = {
        brand_id: brandId,
        platform: "facebook",
        layer: "page",
        page_id: pageId,
        extracted_at: nowISO(),
      };

      const rows = await resilientInsightsFetch(
        `${pageId}/insights`,
        accessToken,
        FB_PAGE_METRICS,
        {
          period: "day",
          since: resolveTime(since),
          until: resolveTime(until),
        },
        base
      );

      return {
        content: [{ type: "text" as const, text: JSON.stringify(rows, null, 2) }],
      };
    } catch (err: unknown) {
      return networkError(err, brandId, "facebook");
    }
  }
);

// ───────────────────────────────────────────────────────────────
// TOOL 4: fb_post_insights
// ───────────────────────────────────────────────────────────────
server.tool(
  "fb_post_insights",
  "Fetch individual Facebook post performance: organic impressions, " +
    "clicks, reactions by type, activity by action type. " +
    "Returns flattened rows.",
  {
    postId: z.string().describe("Facebook Post ID"),
    accessToken: z.string().describe("Meta access token"),
    brandId: z.string().default(""),
  },
  async ({ postId, accessToken, brandId }) => {
    try {
      const extractedAt = nowISO();
      const base = {
        brand_id: brandId,
        platform: "facebook",
        layer: "post",
        post_id: postId,
        extracted_at: extractedAt,
      };

      const allRows: FlatRow[] = [];

      // ── 1. Post fields ──
      const postResult = await metaGet(postId, accessToken, {
        fields: FB_POST_FIELDS.join(","),
      });

      if (postResult.ok) {
        const postData = postResult.data as Record<string, unknown>;
        allRows.push({
          ...base,
          metric: "__post_metadata",
          message: postData.message ?? null,
          created_time: postData.created_time ?? null,
          permalink_url: postData.permalink_url ?? null,
          value: null,
          end_time: (postData.created_time as string) ?? null,
        });
      }

      // ── 2. Post insights with resilient fetch ──
      const insightRows = await resilientInsightsFetch(
        `${postId}/insights`,
        accessToken,
        FB_POST_METRICS,
        {},
        base
      );
      allRows.push(...insightRows);

      return {
        content: [{ type: "text" as const, text: JSON.stringify(allRows, null, 2) }],
      };
    } catch (err: unknown) {
      return networkError(err, brandId, "facebook");
    }
  }
);

// ───────────────────────────────────────────────────────────────
// TOOL 5: meta_api_request (raw / custom)
// ───────────────────────────────────────────────────────────────
server.tool(
  "meta_api_request",
  "Raw Meta Graph API v25.0 request for any endpoint not covered " +
    "by the specialised tools. Supports GET/POST, auto-pagination, " +
    "relative time, and optional output flattening.",
  {
    endpoint: z.string().describe("Graph API path, e.g. 'me/accounts'"),
    accessToken: z.string().describe("Meta access token"),
    method: z.enum(["GET", "POST"]).default("GET"),
    queryParams: z.record(z.string()).default({}),
    brandId: z.string().default(""),
    autoPaginate: z.boolean().default(true),
    flattenOutput: z.boolean().default(true),
  },
  async ({ endpoint, accessToken, method, queryParams, brandId, autoPaginate, flattenOutput }) => {
    try {
      // Resolve time params
      const params = { ...queryParams };
      if (params.since) params.since = resolveTime(params.since);
      if (params.until) params.until = resolveTime(params.until);

      // Handle business_discovery helper
      if (params.target_username) {
        const username = params.target_username;
        const dFields = params.discovery_fields || "followers_count,media_count";
        delete params.target_username;
        delete params.discovery_fields;
        params.fields = `business_discovery.fields(${dFields}).username(${username})`;
      }

      let result: FetchResult;
      if (method === "POST") {
        result = await metaPost(endpoint, accessToken, params);
      } else {
        result = await metaGetPaginated(endpoint, accessToken, params, autoPaginate);
      }

      if (!result.ok && result.error) {
        return errorResponse(result.error, brandId, "meta");
      }

      let output = result.data;
      if (flattenOutput && typeof output === "object" && output !== null) {
        const obj = output as Record<string, unknown>;
        if (Array.isArray(obj.data)) {
          const base = {
            brand_id: brandId,
            platform: "meta",
            layer: "custom",
            extracted_at: nowISO(),
          };
          // Detect insights vs list
          const first = (obj.data as Record<string, unknown>[])[0];
          if (first && (Array.isArray(first.values) || first.total_value)) {
            output = flattenInsights(obj.data as unknown[], base);
          } else {
            output = flattenList(obj.data as unknown[], base);
          }
        }
      }

      return {
        content: [{ type: "text" as const, text: JSON.stringify(output, null, 2) }],
      };
    } catch (err: unknown) {
      return networkError(err, brandId, "meta");
    }
  }
);

// ═══════════════════════════════════════════════════════════════════
//  HELPERS
// ═══════════════════════════════════════════════════════════════════

function networkError(err: unknown, brandId: string, platform: string) {
  const message = err instanceof Error ? err.message : "Unknown error";
  return {
    isError: true,
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            ok: false,
            brand_id: brandId,
            platform,
            meta_error_code: -1,
            meta_error_type: "NetworkError",
            message,
            diagnosis: "Request failed before reaching Meta.",
            suggestion: "Check network. Ensure graph.facebook.com is reachable.",
          },
          null,
          2
        ),
      },
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════
//  START
// ═══════════════════════════════════════════════════════════════════

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error(
    "meta-api-explorer v3.0.0 (Graph API v25.0) — multi-brand pipeline — running on stdio"
  );
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});

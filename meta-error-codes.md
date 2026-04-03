# Meta Graph API v25.0 — Error Codes Reference

## Table of Contents
1. [Authentication & Authorization](#authentication--authorization)
2. [Rate Limiting](#rate-limiting)
3. [Request Errors](#request-errors)
4. [Business / Policy](#business--policy)
5. [Transient Errors](#transient-errors)
6. [v25.0 Insights-Specific Errors](#v250-insights-specific)
7. [Debug Endpoints](#debug-endpoints)

---

## Authentication & Authorization

| Code | Sub  | Meaning                         | Recovery                                         |
|------|------|---------------------------------|--------------------------------------------------|
| 190  | 463  | Token expired                   | Exchange for long-lived token or re-auth          |
| 190  | 467  | Token invalid / revoked         | Regenerate via Graph API Explorer                 |
| 190  | 460  | Password change invalidated it  | User must re-authenticate                         |
| 10   | —    | Permission not granted          | Submit for App Review                             |
| 200  | —    | Insufficient scope              | Re-auth with required scope                       |
| 299  | —    | Permission removed after grant  | Re-request login                                  |

## Rate Limiting

| Code | Sub  | Meaning                         | Recovery                                         |
|------|------|---------------------------------|--------------------------------------------------|
| 4    | —    | App-level rate limit            | Wait ~1 hour or use System User token             |
| 32   | —    | Per-user rate limit             | Spread across tokens                              |
| 613  | —    | Custom endpoint rate limit      | Exponential backoff                               |
| 80004| —    | Business Use Case rate limit    | Review BUC tier in Business Manager               |

## Request Errors

| Code | Sub  | Meaning                         | Recovery                                         |
|------|------|---------------------------------|--------------------------------------------------|
| 100  | —    | Invalid parameter               | Check field names, IDs, date formats              |
| 100  | 33   | Unsupported GET; use POST       | Switch method                                     |
| 803  | —    | Object does not exist           | Verify node ID and token visibility               |
| 2500 | —    | Unrecognized endpoint           | Check API version and path                        |

## Business / Policy

| Code | Sub  | Meaning                         | Recovery                                         |
|------|------|---------------------------------|--------------------------------------------------|
| 368  | —    | Temporarily blocked (policy)    | Wait; check Business Manager policy               |
| 1487 | —    | Ad account disabled             | Appeal via Meta Business Help Center              |

## Transient Errors

| Code | Sub  | Meaning                         | Recovery                                         |
|------|------|---------------------------------|--------------------------------------------------|
| 1    | —    | Unknown error                   | Retry with backoff                                |
| 2    | —    | Temporary service error         | Retry after a few seconds                         |

## v25.0 Insights-Specific

| Scenario                           | Behaviour                                       |
|------------------------------------|-------------------------------------------------|
| Metric unavailable for media type  | Returns `error.code: 100` — use metric isolation |
| `metric_type: total_value` missing | Falls back to `values` array format              |
| `timeframe` not supported          | Omit and use `since`/`until` instead             |
| Demographics on non-business acct  | Returns `error.code: 10` — permission needed     |

## Debug Endpoints

```
GET /debug_token?input_token={TOKEN}&access_token={APP_TOKEN}
GET /me/permissions?access_token={TOKEN}
GET /{app-id}/subscriptions?access_token={APP_TOKEN}
```

## Links

- Error handling: https://developers.facebook.com/docs/graph-api/guides/error-handling
- IG Insights v25: https://developers.facebook.com/docs/instagram-platform/insights
- Access tokens: https://developers.facebook.com/docs/facebook-login/guides/access-tokens
- Permissions: https://developers.facebook.com/docs/permissions/reference

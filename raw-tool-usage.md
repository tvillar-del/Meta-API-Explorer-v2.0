# Raw Tool Usage — `meta_api_request`

Use this tool for any endpoint not covered by the four specialised tools.

## Parameters

| Param          | Type    | Required | Default | Description                                |
|----------------|---------|----------|---------|--------------------------------------------|
| `endpoint`     | string  | yes      | —       | Graph API path (e.g. `me/accounts`)        |
| `accessToken`  | string  | yes      | —       | Valid Meta access token                    |
| `method`       | string  | no       | `GET`   | `GET` or `POST`                            |
| `queryParams`  | object  | no       | `{}`    | Key-value pairs for query/body params      |
| `brandId`      | string  | no       | `""`    | Brand tag injected into output rows        |
| `autoPaginate` | boolean | no       | `true`  | Follow `paging.next` cursors               |
| `flattenOutput`| boolean | no       | `true`  | Flatten insights/list responses            |

## Time Resolution

`since` and `until` in `queryParams` accept:
- `"today"`, `"yesterday"`, `"last 7 days"`, `"last 28 days"`
- `"YYYY-MM-DD"` (ISO date)
- Unix timestamp strings

## Business Discovery

Pass `target_username` and `discovery_fields` in `queryParams`:
```
queryParams: {
  target_username: "competitor_handle",
  discovery_fields: "followers_count,media_count,media.limit(10){like_count}"
}
```
The server builds the nested `business_discovery.fields(...)` syntax.

## Examples

### List all Pages you manage
```
endpoint: "me/accounts"
queryParams: { fields: "id,name,access_token" }
```

### Ad Account campaign insights
```
endpoint: "act_123456/insights"
queryParams: {
  fields: "campaign_name,impressions,spend,cpc",
  level: "campaign",
  since: "last 28 days",
  until: "today"
}
```

### Publish a Page post (POST)
```
endpoint: "{page-id}/feed"
method: "POST"
queryParams: { message: "Hello from the pipeline!" }
```

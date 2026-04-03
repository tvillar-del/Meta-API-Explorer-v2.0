# meta-api-explorer v3.0

> Multi-brand MCP server for the **Meta Graph API v25.0** — purpose-built for
> Instagram + Facebook analytics pipelines with PostgreSQL-ready output.

## Quick Start

```bash
cd scripts
npm install
npm run build
npm start
```

## Tools

| Tool                    | Purpose                                   |
|-------------------------|-------------------------------------------|
| `ig_account_insights`   | IG account KPIs + demographics            |
| `ig_media_insights`     | IG post/reel/story metrics (auto-detect)  |
| `fb_page_insights`      | FB page daily metrics                     |
| `fb_post_insights`      | FB individual post performance            |
| `meta_api_request`      | Raw custom endpoint                       |

## Key Features

- **Multi-brand tagging** — every row includes `brand_id`
- **Metric-level error isolation** — one bad metric won't kill the batch
- **Auto media-type detection** — reels vs feed metrics auto-selected
- **Demographic flattening** — age/city/gender exploded into rows
- **v25.0 total_value support** — handles both classic and new formats
- **Relative time** — `"yesterday"`, `"last 7 days"` → Unix timestamps
- **Auto-pagination** — follows cursors up to 50 pages

## Claude Desktop Config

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

## Structure

```
meta-api-explorer/
├── SKILL.md
├── README.md
├── references/
│   ├── meta-error-codes.md
│   └── raw-tool-usage.md
└── scripts/
    ├── package.json
    ├── tsconfig.json
    └── src/
        └── index.ts          (≈530 lines)
```

## License

MIT

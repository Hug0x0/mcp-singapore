# Changelog

## Unreleased

## 0.2.1

- First version published on npm, as `mcp-singapore` (the source previously used the unpublished name `@hug0x0/mcp-singapore`).
- Retry HTTP 429 and temporary storage errors when downloading a ready dataset export: up to three attempts, honoring Retry-After, within the existing 60-second deadline (#60, contributed by @Sinkleberg).
- Stream CSV chunks and cancel export downloads cleanly.
- Update dependencies to patched versions, including security fixes for cross-spawn, hono, and @hono/node-server.
- Add 288 dataset guides across 74 agencies, with a reproducible generator and checks.
- Standardize all repository documentation, generated text, examples, issue templates, query keywords, and maintainer-authored issue content on English.

## 0.2.0

- Structured MCP results, provider validation, actionable errors, HTTP provenance, and bounded caching.
- Configurable budgets, cancellation, deadlines, and explicit request rates.
- Catalog discovery, coverage filters, normalized schemas, collections, and detailed ACRA search.
- Ordered and filtered SingStat periods and validated World Bank year ranges.
- Weather stations and filters, transport pagination, LTA parameters, and OneMap/LTA contract tests.
- Nearby facilities and carparks, SVY21/WGS84 conversion, and complete-export HDB aggregates.
- Controlled exports, catalog maintenance, accurate verification reports, and generated documentation.
- Isolated npm package installation checks, contribution guidance, and manual workflows.

## 0.1.0

- Initial local server with 55 tools, a 4,664-dataset catalog, and 22 specialized datasets.

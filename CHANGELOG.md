# Changelog

## Unreleased

## 0.4.2 - 2026-12-25

- Releases are now published automatically from GitHub, with a signed proof of origin.

## 0.4.1

- Add the metadata needed to list the server in the official MCP Registry: `mcpName` and `server.json`.
- Document installation with npx and add a weather example.

## 0.4.0

- Add `singapore_plan_relocation`: compare towns for a move to Singapore by recent HDB rents, share of income, distance and starting MRT fare to a workplace, and school counts, with typical resident income, household spending, and utility tariffs.
- Add the `move-to-singapore` prompt.
- Check the fields of the additional official datasets in `check:schema`.

## 0.3.1

- Apply one deadline to a whole tool call, including every request, wait, export poll, and CSV parse. It defaults to 120 seconds, can be set with `MCP_SG_OPERATION_TIMEOUT_MS`, and returns the new `OPERATION_TIMEOUT` error without partial results (#55).
- Keep a shared export running when one of its callers cancels, and stop it when none remain (#59).
- Reject CSV exports with blank, duplicate, or missing required headers (#62).
- Prevent an old success report from standing for a verification run that failed to start (#100).

## 0.3.0

- Replace ended sources with current ones for hotel statistics, waste and recycling, hawker centres, and private property prices by locality. **The fields returned by the hotel, recycling, and hawker centre tools have changed.**
- Add tools for COE bidding results, consumer prices, private property price and rental indices, private property transactions, job vacancies by industry, and electricity tariffs.
- Extend `singapore_compare_hdb_prices` to every month since January 1990, with an optional breakdown by year, and add `singapore_query_hdb_resale_history` for transactions from 1990 to 2016 (#67).
- Return the newest periods by default from tables with one column per period, with `latest_periods`, `from_period`, and `to_period`.
- Fix requests with `fields`, which failed because the provider returns empty column descriptions.
- Warn when the provider ignores a sort order and when a series has ended.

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

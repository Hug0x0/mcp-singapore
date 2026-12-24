# mcp-singapore

A TypeScript MCP server for Singapore public data: specialized tools, catalog discovery, official statistics, real-time feeds, and controlled dataset exports. Uses the `stdio` transport and requires Node.js 22.12 or later.

<!-- coverage-summary:start -->
**73 tools · 29 specialized datasets · 4664 datasets · 74 agencies.** Snapshot: 2026-10-21.
<!-- coverage-summary:end -->

The bundled index contains dataset metadata, not a copy of every observation. Records are retrieved on demand. Coverage dates, update frequency, formats, and definitions vary by provider. See [COVERAGE.md](COVERAGE.md) for the generated inventory.

## Quick start

Requires Node.js. No API key is needed for most tools.

```bash
claude mcp add singapore -- npx -y mcp-singapore
```

Other MCP clients:

```json
{"mcpServers":{"singapore":{"command":"npx","args":["-y","mcp-singapore"]}}}
```

### Example: weather

Ask: "I am visiting Singapore today. What is the weather like, and when is it best to be outside?"

The model combines `singapore_get_forecast_24h`, `singapore_get_air_temperature`, `singapore_get_psi`, and `singapore_get_forecast_4day`. With the data of 24 December 2026 at 10:18 Singapore time, an answer can be:

> **Go out this morning and plan for shelter in the afternoon.** It is 28 to 31 °C across the island. Air quality is good, with a 24-hour PSI of 29 to 36.
>
> | Today | Central, south, west | North, east |
> |---|---|---|
> | 6 am to midday | Partly cloudy | Partly cloudy |
> | Midday to 6 pm | **Thundery showers** | Cloudy |
> | Evening and night | Partly cloudy | Partly cloudy |

More questions to try: "Will it rain in Bedok in the next two hours?", "What is the UV index now?", "Where is it raining in Singapore?"

## Data coverage

| Domain | Available data |
|---|---|
| Housing | HDB resale transactions since 1990, rentals, median rents, private property price and rental indices, private sales volumes, HDB population |
| Business | UEN/ACRA entity registry and detailed alphabetical ACRA partitions |
| Education | School directory, preschool locations, catalog and SingStat education statistics |
| Food | Hawker centres and closure dates |
| Health | Infectious disease bulletins and healthcare schemes |
| Culture and sports | Museum attendance and sports facilities |
| Tourism | Visitor arrivals and hotel statistics |
| Environment | Waste and recycling, electricity tariffs, greenhouse gas emissions, annual air quality |
| Weather | Temperature, rain, humidity, wind, 2-hour/24-hour/four-day forecasts, PSI, PM2.5, UV |
| Transport | COE bidding results, available taxis, parking spaces, traffic cameras; authenticated LTA bus and traffic feeds |
| Geography | OneMap geocoding, geographic exports, nearby facilities, SVY21/WGS84 conversion |
| Economy and society | Consumer prices, job vacancies by industry, unemployment, government spending, SingStat tables |
| International comparisons | World Bank indicators for Singapore and up to five comparison countries |

The full catalog also covers census data, incomes, trade, energy, CPF, infrastructure, urban planning, and other topics. Historical observations are not presented as current measurements.

## Dataset reference library

Browse [303 dataset guides across 74 agencies](docs/datasets/README.md) for publisher descriptions, snapshot coverage, source links, and schema-validated MCP request examples. The selection includes all 29 specialized datasets. Guides describe discovery and access; live data availability must be checked with the provider.

## Install from source

```sh
git clone https://github.com/Hug0x0/mcp-singapore.git
cd mcp-singapore
npm ci
npm run build
npm test
```

Configure a compatible MCP client with an absolute path to the cloned project:

```json
{
  "mcpServers": {
    "singapore": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-singapore/dist/index.js"]
    }
  }
}
```

The package is published on npm as [`mcp-singapore`](https://www.npmjs.com/package/mcp-singapore). To run it without cloning the repository, use `npx` as the command and `["-y", "mcp-singapore"]` as the arguments in the configuration above.

## Credentials

Public data.gov.sg, SingStat, and World Bank endpoints support public exploration subject to provider quotas. A data.gov.sg API key is recommended for production use. LTA and OneMap require their own credentials.

| Environment variable | Purpose |
|---|---|
| `DATA_GOV_SG_API_KEY` | Optional data.gov.sg key, sent in `x-api-key` |
| `LTA_ACCOUNT_KEY` | Required for LTA DataMall bus arrivals and other LTA tools |
| `ONEMAP_TOKEN` | Required for OneMap address search and reverse geocoding |

Set variables in the MCP client's `env` configuration or in the server process environment. `.env.example` is a template; the server does not automatically load `.env` files. Credentials are sent in request headers, never in tool arguments or request URLs.

```json
{
  "mcpServers": {
    "singapore": {
      "command": "node",
      "args": ["/absolute/path/to/mcp-singapore/dist/index.js"],
      "env": {
        "DATA_GOV_SG_API_KEY": "your-data-gov-sg-key",
        "LTA_ACCOUNT_KEY": "your-lta-key",
        "ONEMAP_TOKEN": "your-onemap-token"
      }
    }
  }
}
```

Request credentials from [data.gov.sg](https://guide.data.gov.sg/developer-guide/api-overview/how-to-request-an-api-key), [LTA DataMall](https://datamall.lta.gov.sg/), and [OneMap](https://www.onemap.gov.sg/apidocs/). Configure only the services you use. Renew expired OneMap tokens with the provider.

## Moving to Singapore

Ask in plain words, or use the `move-to-singapore` prompt: "I earn SGD 9,000 a month, work near Raffles Place and have a child in primary school. Where should I live?" `singapore_plan_relocation` compares recent HDB rents, distance and fares to work, and schools by town. See the [method and limits](docs/relocation.md).

## Research workflow

1. Use `singapore_find_relevant_tools` to route an English question to relevant tools.
2. Use `singapore_search_catalog` to search the bundled index by English keywords, agency, format, status, and coverage.
3. Use `singapore_inspect_dataset` to inspect current metadata and normalized field names. Field metadata is paginated; `include_raw` includes the original column mapping.
4. Use `singapore_query_dataset` or a specialized tool to retrieve records with filters, field searches, sorting, projection, and pagination.
5. Use `singapore_download_dataset` to initiate and poll an export when Datastore does not support the dataset.

Example catalog query:

```json
{"query":"resale flat prices","limit":5}
```

Then query `singapore_query_hdb_resale`:

```json
{"filters":{"town":"ANG MO KIO","flat_type":"4 ROOM"},"sort":"month desc","limit":10,"offset":0}
```

Filters use exact equality and preserve the provider's representation. Column search uses an object such as `{"school_name":"RAFFLES"}`. Inspect field names first. Numeric values may be strings; missing-value markers are preserved.

For SingStat, search `{"query":"population"}`, inspect resource `M810001`, then call `singapore_get_statistics` with `{"resource_id":"M810001","series_contains":"Total Population","period_limit":5}`. Series and period filtering occur locally after table retrieval; `period` can restrict the upstream request to an exact period.

## Analysis and nearby searches

`singapore_compare_hdb_prices` scans the complete official CSV export before calculating medians, quartiles, and prices per square metre. It reports exclusions and coverage rather than extrapolating from a single page.

`singapore_find_nearby_facilities` supports HDB carparks with live availability, hawker centres, preschools, park facilities, and sports facilities. Unsupported geometries and missing coordinates are counted. Preschool coverage does not include primary or secondary schools.

`singapore_convert_coordinates` converts SVY21 easting/northing to WGS84 longitude/latitude and back within supported Singapore bounds.

## MCP resources and results

Resources: `singapore://sources`, `singapore://coverage`, `singapore://usage`, `singapore://topics`.

Prompt: `research-singapore`, with a `question` argument.

Results contain `ok`, `served_at`, `data`, and `sources`, in both `structuredContent` and JSON text. `served_at` is the response emission time; HTTP provenance includes actual `fetched_at`, cache use, and cache age. Provider observation and update timestamps remain authoritative for the data itself.

The server bounds page sizes, request queues, output size, HTTP responses, and caches. It preserves continuation parameters and rejects oversized outputs explicitly. Requests use fixed provider origins and reject redirects. Credentials and request bodies are not sent to telemetry services.

## Maintenance and verification

```sh
npm run build
npm test
npm run docs:generate
npm run docs:check
npm run check:schema
npm run test:smoke
npm run test:smoke -- --all
npm run test:smoke -- --mode=auth
npm run test:package
npm audit
npm run refresh:catalog
```

Live verification is separate from ordinary pull-request tests. Authenticated checks are explicitly skipped when credentials are absent. The latest report is in [docs/live-verification.json](docs/live-verification.json). Successful checks do not guarantee future provider availability.

Catalog refresh validates complete pagination, dataset integrity, and required fields before replacing the index. Manual workflows provide catalog refresh proposals and provider verification artifacts. The source catalog and provider responses can change independently of this server.

## Documentation

- [Configuration and output contracts](docs/configuration.md)
- [Provider contracts and query behavior](docs/provider-contracts.md)
- [Analysis and geography](docs/analysis-and-geography.md)
- [Maintenance](docs/maintenance.md)
- [Release process](docs/release.md)
- [Implementation record](docs/issue-implementation.md)
- [Relocation assistant](docs/relocation.md)
- [Follow-up improvement ideas](docs/follow-up-backlog.md)
- [Contributing](CONTRIBUTING.md)
- [Changelog](CHANGELOG.md)

## Sources

- [data.gov.sg developer documentation](https://guide.data.gov.sg/developer-guide)
- [SingStat developer API](https://tablebuilder.singstat.gov.sg/view-api/for-developers/test)
- [LTA API guide](https://datamall.lta.gov.sg/content/dam/datamall/datasets/LTA_DataMall_API_User_Guide.pdf)
- [OneMap documentation](https://www.onemap.gov.sg/apidocs/)
- [World Bank API documentation](https://datahelpdesk.worldbank.org/knowledgebase/topics/125589-developer-information)

## License

MIT for the server code. Data remains subject to its providers' terms and attribution requirements. See the [Singapore Open Data Licence](https://data.gov.sg/open-data-license) and individual dataset metadata.

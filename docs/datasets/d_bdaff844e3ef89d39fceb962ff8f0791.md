# Consumer Price Index (CPI), 2024 As Base Year, Monthly

[Browse dataset guides](README.md) · [Server setup](../../README.md#install-from-source)

Official dataset: [data.gov.sg](https://data.gov.sg/datasets/d_bdaff844e3ef89d39fceb962ff8f0791/view).

| Catalog field | Snapshot value |
|---|---|
| Dataset ID | `d_bdaff844e3ef89d39fceb962ff8f0791` |
| Publishing agency | Singapore Department of Statistics |
| Format | CSV |
| Status | active |
| Provider update timestamp | 2026-09-23T00:00:00+08:00 |
| Coverage start | 1961-01-01T08:00:00+08:00 |
| Coverage end | 2026-08-01T08:00:00+08:00 |
| Catalog retrieved at | 2026-10-21T15:17:51.033Z |

These values describe the bundled catalog snapshot. Inspect live metadata before relying on coverage, availability, field names, or freshness. A recent update timestamp can refer to a revision of historical data.

## Publisher description

Source: SINGAPORE DEPARTMENT OF STATISTICS Footnotes: The weighting pattern of the Consumer Price Index (CPI) was derived from the expenditure values collected from the Household Expenditure Survey (HES) 2023 and updated to 2024 values by taking into account price changes between 2023 and 2024. Adapted from: https://tablebuilder.singstat.gov.sg/table/TS/M213751

Description excerpt from the bundled provider metadata; consult the official dataset for complete definitions, footnotes, and terms.

## Inspect before querying

MCP tool call (tool name and arguments):

```json
{
  "name": "singapore_inspect_dataset",
  "arguments": {
    "dataset_id": "d_bdaff844e3ef89d39fceb962ff8f0791",
    "fields_limit": 50,
    "fields_offset": 0
  }
}
```

Read the returned field identifiers, units, missing-value conventions, and coverage. If more fields are available, follow the returned pagination. Use the returned column names when constructing filters or projections.

## Request a small sample

For datasets supported by the provider datastore, start with a bounded page:

```json
{
  "name": "singapore_query_dataset",
  "arguments": {
    "dataset_id": "d_bdaff844e3ef89d39fceb962ff8f0791",
    "limit": 5,
    "offset": 0
  }
}
```

Inspect the response pagination before requesting another page. A sample is not a full dataset summary. CSV format alone does not guarantee datastore availability; use an export if the provider rejects record queries.

## Specialized tool

This dataset also has the `singapore_query_consumer_prices` tool in the economy topic. It accepts the same query options without a dataset ID:

```json
{
  "name": "singapore_query_consumer_prices",
  "arguments": {
    "limit": 5,
    "offset": 0
  }
}
```

## Export workflow

Use an export when the datastore is unavailable or a complete offline analysis is needed.

```json
{
  "name": "singapore_download_dataset",
  "arguments": {
    "dataset_id": "d_bdaff844e3ef89d39fceb962ff8f0791",
    "action": "initiate"
  }
}
```

If the result is pending, poll on a later call:

```json
{
  "name": "singapore_download_dataset",
  "arguments": {
    "dataset_id": "d_bdaff844e3ef89d39fceb962ff8f0791",
    "action": "poll"
  }
}
```

Wait for a ready result before using its download URL. URLs may expire. The tool returns export status and a URL; it does not load the entire exported file into the conversation. Provider availability and quota limits still apply.

## Suggested request

> Inspect dataset d_bdaff844e3ef89d39fceb962ff8f0791 (Consumer Price Index (CPI), 2024 As Base Year, Monthly). Explain its coverage, publisher definitions, and available fields. Retrieve five sample records if datastore access is supported. Cite the source and distinguish historical observations from current conditions.

## Interpretation

- Preserve provider units and missing values; do not interpret missing observations as zero.
- Check definitions and population coverage before comparing this dataset with another series.
- Attribute the publishing agency and retain source URLs and observation dates in any analysis.
- This guide contains metadata and request examples. Live record access and export completion have not been verified by generating this page.

# COE Bidding Results / Prices

[Browse dataset guides](README.md) · [Server setup](../../README.md#install-from-source)

Official dataset: [data.gov.sg](https://data.gov.sg/datasets/d_69b3380ad7e51aff3a7dcc84eba52b8a/view).

| Catalog field | Snapshot value |
|---|---|
| Dataset ID | `d_69b3380ad7e51aff3a7dcc84eba52b8a` |
| Publishing agency | Land Transport Authority |
| Format | CSV |
| Status | active |
| Provider update timestamp | 2026-10-21T17:25:34+08:00 |
| Coverage start | 2010-01-01T08:00:00+08:00 |
| Coverage end | 2026-10-01T08:00:00+08:00 |
| Catalog retrieved at | 2026-10-21T15:17:51.033Z |

These values describe the bundled catalog snapshot. Inspect live metadata before relying on coverage, availability, field names, or freshness. A recent update timestamp can refer to a revision of historical data.

## Publisher description

COE bidding and prices results for each bidding exercise. Category A - For COEs obtained before the May 2022 1st COE bidding exercise: Car with engine capacity up to 1,600cc and Maximum Power Output up to 97kW (130bhp) - For COEs obtained from the May 2022 1st COE bidding exercise onwards: - Non-fully electric cars with engines up to 1,600cc and Maximum Power Output up to 97kW (130bhp); and fully electric cars with Maximum Power Output up to 110kW (147bhp) Category B - For COEs obtained before the May 2022 1st COE bidding exercise: - Car with engine capacity above 1,600cc or Maximum Power Output above 97kW (130bhp) - For COEs obtained from the May 2022 1st COE bidding exercise onwards: - Non-fully electric cars with engines above 1,600cc or Maximum Power Output above 97kW (130bhp); and fully electric cars with Maximum Power Output above 110kW (147bhp) Category C\* - Goods vehicle and bus \\n Category D - Motorcycle Category E\* - Open – all except motorcycle \*You can only transfer COEs in Categories C and E once if you bid for them as an individual. If your bid is under a company, business or organisation, the COEs cannot be transferred. COEs in Categories A, B and D cannot be transfe…

Description excerpt from the bundled provider metadata; consult the official dataset for complete definitions, footnotes, and terms.

## Inspect before querying

MCP tool call (tool name and arguments):

```json
{
  "name": "singapore_inspect_dataset",
  "arguments": {
    "dataset_id": "d_69b3380ad7e51aff3a7dcc84eba52b8a",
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
    "dataset_id": "d_69b3380ad7e51aff3a7dcc84eba52b8a",
    "limit": 5,
    "offset": 0
  }
}
```

Inspect the response pagination before requesting another page. A sample is not a full dataset summary. CSV format alone does not guarantee datastore availability; use an export if the provider rejects record queries.

## Specialized tool

This dataset also has the `singapore_query_coe_results` tool in the transport topic. It accepts the same query options without a dataset ID:

```json
{
  "name": "singapore_query_coe_results",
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
    "dataset_id": "d_69b3380ad7e51aff3a7dcc84eba52b8a",
    "action": "initiate"
  }
}
```

If the result is pending, poll on a later call:

```json
{
  "name": "singapore_download_dataset",
  "arguments": {
    "dataset_id": "d_69b3380ad7e51aff3a7dcc84eba52b8a",
    "action": "poll"
  }
}
```

Wait for a ready result before using its download URL. URLs may expire. The tool returns export status and a URL; it does not load the entire exported file into the conversation. Provider availability and quota limits still apply.

## Suggested request

> Inspect dataset d_69b3380ad7e51aff3a7dcc84eba52b8a (COE Bidding Results / Prices). Explain its coverage, publisher definitions, and available fields. Retrieve five sample records if datastore access is supported. Cite the source and distinguish historical observations from current conditions.

## Interpretation

- Preserve provider units and missing values; do not interpret missing observations as zero.
- Check definitions and population coverage before comparing this dataset with another series.
- Attribute the publishing agency and retain source URLs and observation dates in any analysis.
- This guide contains metadata and request examples. Live record access and export completion have not been verified by generating this page.

# Follow-up improvement backlog

These 50 English-language issues track proposed follow-up work. The remaining open issues were closed as not planned in December 2026; those are ideas, not completed capabilities. Issues #55, #59, #60, #62, #67, and #100 were implemented. The initial 50 completed issues are recorded in [issue-implementation.md](issue-implementation.md).

GitHub shares numbering between issues and pull requests, so issue numbers do not need to be consecutive.

| Issue | Improvement |
|---|---|
| [#55](https://github.com/Hug0x0/mcp-singapore/issues/55) | [P1] Enforce a deadline across an entire MCP tool operation |
| [#56](https://github.com/Hug0x0/mcp-singapore/issues/56) | [P2] Make export-buffer cache budgets configurable |
| [#57](https://github.com/Hug0x0/mcp-singapore/issues/57) | [P2] Reuse active export jobs instead of restarting every analysis request |
| [#58](https://github.com/Hug0x0/mcp-singapore/issues/58) | [P2] Derive and validate signed export-link expiration |
| [#59](https://github.com/Hug0x0/mcp-singapore/issues/59) | [P1] Isolate cancellation between callers sharing an export |
| [#60](https://github.com/Hug0x0/mcp-singapore/issues/60) | [P2] Retry transient errors from export object storage |
| [#61](https://github.com/Hug0x0/mcp-singapore/issues/61) | [P2] Record export provenance for every shared-operation subscriber |
| [#62](https://github.com/Hug0x0/mcp-singapore/issues/62) | [P1] Reject ambiguous or duplicate CSV column headers |
| [#63](https://github.com/Hug0x0/mcp-singapore/issues/63) | [P2] Define numeric parsing policies for scientific notation and signed zero |
| [#64](https://github.com/Hug0x0/mcp-singapore/issues/64) | [P2] Add minimum-sample controls to HDB comparisons |
| [#65](https://github.com/Hug0x0/mcp-singapore/issues/65) | [P2] Compare HDB prices across two explicitly defined periods |
| [#66](https://github.com/Hug0x0/mcp-singapore/issues/66) | [P2] Add HDB cohort filters for lease age and floor ranges |
| [#67](https://github.com/Hug0x0/mcp-singapore/issues/67) | [P2] Unify historical HDB resale dataset discovery |
| [#68](https://github.com/Hug0x0/mcp-singapore/issues/68) | [P2] Add complete-export rental summaries by town and month |
| [#69](https://github.com/Hug0x0/mcp-singapore/issues/69) | [P2] Align public and private housing indicators for descriptive comparisons |
| [#70](https://github.com/Hug0x0/mcp-singapore/issues/70) | [P2] Index supported facility points for repeated nearby searches |
| [#71](https://github.com/Hug0x0/mcp-singapore/issues/71) | [P2] Support distance searches against geographic polygons |
| [#72](https://github.com/Hug0x0/mcp-singapore/issues/72) | [P2] Normalize facility names, addresses, and postal codes |
| [#73](https://github.com/Hug0x0/mcp-singapore/issues/73) | [P2] Add verified primary and secondary school locations |
| [#74](https://github.com/Hug0x0/mcp-singapore/issues/74) | [P2] Add accessibility-aware facility and transit discovery |
| [#75](https://github.com/Hug0x0/mcp-singapore/issues/75) | [P2] Filter nearby parking by lot type and minimum availability |
| [#76](https://github.com/Hug0x0/mcp-singapore/issues/76) | [P2] Report coverage and freshness of carpark availability joins |
| [#77](https://github.com/Hug0x0/mcp-singapore/issues/77) | [P2] Provide snapshot-bound cursors for moving transport results |
| [#78](https://github.com/Hug0x0/mcp-singapore/issues/78) | [P2] Expose traffic-camera image validity metadata |
| [#79](https://github.com/Hug0x0/mcp-singapore/issues/79) | [P2] Add privacy-preserving taxi density summaries |
| [#80](https://github.com/Hug0x0/mcp-singapore/issues/80) | [P2] Add documented LTA station-crowding feeds |
| [#81](https://github.com/Hug0x0/mcp-singapore/issues/81) | [P2] Discover official transit GTFS exports safely |
| [#82](https://github.com/Hug0x0/mcp-singapore/issues/82) | [P2] Add bounded bus-route and stop-sequence exploration |
| [#83](https://github.com/Hug0x0/mcp-singapore/issues/83) | [P2] Derive bus arrival countdowns with explicit observation time |
| [#84](https://github.com/Hug0x0/mcp-singapore/issues/84) | [P2] Add a time-aligned regional air-quality dashboard |
| [#85](https://github.com/Hug0x0/mcp-singapore/issues/85) | [P2] Find the nearest station with a valid weather reading |
| [#86](https://github.com/Hug0x0/mcp-singapore/issues/86) | [P2] Fetch bounded weather history across multiple provider cursors |
| [#87](https://github.com/Hug0x0/mcp-singapore/issues/87) | [P2] Discover official weather alerts without assuming an API exists |
| [#88](https://github.com/Hug0x0/mcp-singapore/issues/88) | [P2] Aggregate historical pollutant observations over a bounded period |
| [#89](https://github.com/Hug0x0/mcp-singapore/issues/89) | [P2] Expose World Bank indicator definitions and unit metadata |
| [#90](https://github.com/Hug0x0/mcp-singapore/issues/90) | [P2] Align country comparisons to a shared observed year |
| [#91](https://github.com/Hug0x0/mcp-singapore/issues/91) | [P2] Validate comparison country identifiers against provider metadata |
| [#92](https://github.com/Hug0x0/mcp-singapore/issues/92) | [P2] Add a separate adapter for SingStat cross-sectional tables |
| [#93](https://github.com/Hug0x0/mcp-singapore/issues/93) | [P2] Detect duplicate and sparse SingStat period labels |
| [#94](https://github.com/Hug0x0/mcp-singapore/issues/94) | [P2] Add explicit change calculations for comparable statistical series |
| [#95](https://github.com/Hug0x0/mcp-singapore/issues/95) | [P2] Build searchable collection discovery with child-dataset context |
| [#96](https://github.com/Hug0x0/mcp-singapore/issues/96) | [P2] Add explicit Boolean and phrase modes to catalog search |
| [#97](https://github.com/Hug0x0/mcp-singapore/issues/97) | [P2] Resolve official agency acronyms and English publisher aliases |
| [#98](https://github.com/Hug0x0/mcp-singapore/issues/98) | [P2] Offer configurable tool-registration profiles |
| [#99](https://github.com/Hug0x0/mcp-singapore/issues/99) | [P2] Provide actionable startup configuration diagnostics |
| [#100](https://github.com/Hug0x0/mcp-singapore/issues/100) | [P1] Prevent stale success reports when smoke-test setup fails |
| [#101](https://github.com/Hug0x0/mcp-singapore/issues/101) | [P2] Add tool-specific structured output schemas |
| [#102](https://github.com/Hug0x0/mcp-singapore/issues/102) | [P2] Produce a package SBOM and data-attribution manifest |
| [#103](https://github.com/Hug0x0/mcp-singapore/issues/103) | [P2] Add an explicitly gated trusted npm publication workflow |
| [#104](https://github.com/Hug0x0/mcp-singapore/issues/104) | [P2] Enforce English-only authored repository and issue content |

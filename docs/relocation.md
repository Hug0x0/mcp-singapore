# Relocation assistant

`singapore_plan_relocation` compares HDB towns for someone moving to Singapore. All inputs are optional.

| Input | Use |
|---|---|
| `flat_type` | 1-ROOM to 5-ROOM or EXECUTIVE; 4-ROOM by default |
| `gross_monthly_income_sgd` | Adds the median rent as a share of income |
| `max_rent_sgd` | Adds the share of recent rentals at or below this rent |
| `work_station`, `trips_per_month` | Adds distance and starting MRT fares |
| `school_level` | Adds the count of MOE primary, secondary, or junior college schools |
| `towns`, `sort_by`, `limit` | Narrow and order the comparison |
| `months` | One to four complete months of rentals; three by default |

Example: `{"flat_type":"4-ROOM","gross_monthly_income_sgd":9000,"max_rent_sgd":3300,"work_station":"Raffles Place","school_level":"primary"}`.

## Method

- **Rents:** medians and quartiles of every whole-flat rental approval in the listed months. A month cut by the provider's page limit is dropped, so each month used is complete. Rents are declared by owners. Towns with fewer than 10 approvals are marked `low_sample` and listed last.
- **Distance and fares:** each town is represented by one MRT station, returned as `reference_station`. Distances are straight lines between stations. The fare is the standard adult card fare for that distance, so a real trip can cost more; weekday trips before 7.45am cost less. Travel time is not estimated. Tengah has no reference station.
- **Schools:** MOE schools in the matching planning area. Kallang/Whampoa combines the Kallang and Novena areas. Schools covering several levels count for each one.
- **Income:** median gross monthly income of full-time employed residents. It describes one worker and excludes foreigners.
- **Household spending:** average resident household in the latest Household Expenditure Survey.
- **Utilities:** domestic electricity tariff before GST, and the price of the first 40 cubic metres of water, with their period.

If a secondary source is unavailable, its section is null and a warning says so; without rents the call fails. A first call takes about 20 seconds because the provider limits request rates; later calls reuse these tables for up to an hour. If the provider is slow, sources not requested after 35 seconds are skipped with a warning, so that clients with a 60-second limit usually still get an answer.

## Not covered

Condominium and single-room rents, international schools, travel time, visa rules, HDB rental eligibility, and school admission rules. Check these with MOM, HDB, and MOE.

The `move-to-singapore` prompt takes a description of the household and guides a model through this tool.

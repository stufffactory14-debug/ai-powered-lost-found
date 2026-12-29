# Location catalog and discovery API

The checked-in India catalog is an offline subset of the [GeoNames gazetteer](https://www.geonames.org/export/), licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The generator joins Indian populated places from `cities5000.txt` to `admin1CodesASCII.txt`, keeps each first-level division's code and English label, and deduplicates and sorts city labels. This snapshot contains 36 states and territories and 6,478 city labels. The deployed app calls no external location service.

To refresh it, download [cities5000.zip](https://download.geonames.org/export/dump/cities5000.zip) and [admin1CodesASCII.txt](https://download.geonames.org/export/dump/admin1CodesASCII.txt), extract the city file, and run this from the repository root:

```powershell
node server/scripts/build-india-location-catalog.js "C:/path/to/cities5000.txt" "C:/path/to/admin1CodesASCII.txt"
npm --prefix server run test:item-location-discovery
```

Review catalog diffs and keep existing canonical city identifiers stable when adding aliases. Regions use normalized GeoNames division codes, such as `in-19` for Karnataka. City IDs are normalized within that region, such as `bengaluru`. A city omitted from the catalog uses the same normalization as a catalog entry. Use its official spelling. Distinct spellings can identify distinct cities when there is no explicit alias, and same-named places in the same state share a city filter. The area or landmark is display text.

## API

- `GET /api/items/locations` supplies the searchable city suggestions and state options.
- `POST /api/items` accepts `stateId`, `city`, and `area` in the existing multipart form. The server supplies the normalized IDs and builds the display `location`. Older clients can still send `location` alone.
- `GET /api/items?stateId=in-19&city=Bengaluru&type=FOUND&category=Bags&pageSize=20` returns active items with `pagination.pageSize`, `pagination.hasMore`, and `pagination.nextCursor`. Pass the cursor unchanged with the same filters for the next page. Page size defaults to 20 and accepts 1–50. The optional `q` filter is a literal case-insensitive substring across title, description, and display location.
- `GET /api/items/search` and `POST /api/items/search/image` accept the same location parameters. Use either `city` or the normalized `cityId`, with `stateId` when a city is supplied. Omitting both location filters means All Locations.
- New vector records receive `stateId` and `cityId` during normal indexing and retry. Chroma filters these fields before ranking. MongoDB still determines which reports are active and, for image search, which belong to the requester. Legacy free-text items and vectors need no backfill and remain accessible in All Locations.

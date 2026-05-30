# animus-subject-noaa-homr-stations

NOAA HOMR station metadata subject backend plugin for Animus.

This plugin reads the public NOAA National Centers for Environmental Information Historical Observing Metadata Repository web service and exposes weather and climate observing stations as `noaa.homr_station` subjects. By default it lists current California ASOS stations using `headersOnly=true` for a fast, bounded query.

## Install

```sh
animus plugin install launchapp-dev/animus-subject-noaa-homr-stations
```

## Use

```sh
animus subject list --kind noaa.homr_station --limit 5 --json
```

```sh
animus subject get --kind noaa.homr_station --id noaa.homr_station:20002078 --json
```

## Configuration

- `NOAA_HOMR_STATIONS_API_URL`: optional NOAA HOMR station API base URL. Defaults to `https://www.ncei.noaa.gov/access/homr/services/station`.
- `NOAA_HOMR_STATIONS_STATE`: optional station state or territory filter. Defaults to `CA`.
- `NOAA_HOMR_STATIONS_PLATFORM`: optional station platform or network filter. Defaults to `ASOS`.
- `NOAA_HOMR_STATIONS_CURRENT`: optional boolean current-station filter. Defaults to `true`.
- `NOAA_HOMR_STATIONS_NAME`: optional station name search term.
- `NOAA_HOMR_STATIONS_NAME_MOD`: optional name matching mode: `is`, `starts`, `ends`, or `contains`. Defaults to `contains`.
- `NOAA_HOMR_STATIONS_QID`: optional qualified station identifier search, for example `COOP:046742`.
- `NOAA_HOMR_STATIONS_QID_MOD`: optional qualified identifier matching mode.
- `NOAA_HOMR_STATIONS_LOCAL_QUERY`: optional local text query applied to station rows after fetch.
- `NOAA_HOMR_STATIONS_LIMIT`: optional maximum station row count from 1 to 100. Defaults to 20.

## Source

- NOAA HOMR API documentation: https://www.ncei.noaa.gov/access/homr/api
- Station search endpoint: https://www.ncei.noaa.gov/access/homr/services/station/search?headersOnly=true&platform=ASOS&state=CA&current=true&definitions=false
- Station lookup endpoint: https://www.ncei.noaa.gov/access/homr/services/station/20002078?definitions=false&phrData=false

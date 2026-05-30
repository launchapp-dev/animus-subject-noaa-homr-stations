import { definePlugin, PluginKind, type Subject, type SubjectBackend, type SubjectListParams, type SubjectStatus } from "@launchapp-dev/animus-plugin-sdk";

const NAME = "animus-subject-noaa-homr-stations";
const VERSION = "0.1.0";
const SUBJECT_KIND = "noaa.homr_station";
const DEFAULT_API_URL = "https://www.ncei.noaa.gov/access/homr/services/station";
const DEFAULT_STATE = "CA";
const DEFAULT_PLATFORM = "ASOS";

interface Config {
  apiUrl: string;
  state?: string;
  platform?: string;
  current: boolean;
  name?: string;
  nameMod?: string;
  qid?: string;
  qidMod?: string;
  localQuery?: string;
  limit: number;
}

interface HomrStationHeader {
  preferredName?: string;
  latitude_dec?: string;
  longitude_dec?: string;
  precision?: string;
  por?: {
    beginDate?: string;
    endDate?: string;
  };
}

interface HomrName {
  name?: string;
  nameType?: string;
}

interface HomrIdentifier {
  idType?: string;
  id?: string;
}

interface HomrPlatform {
  platform?: string;
}

interface HomrUpdate {
  effectiveDate?: string;
  description?: string;
  enteredDate?: string;
  modifiedDate?: string;
}

interface HomrStationRecord {
  ncdcStnId?: string;
  header?: HomrStationHeader;
  names?: HomrName[];
  identifiers?: HomrIdentifier[];
  location?: {
    descriptions?: Array<{ description?: string }>;
    geoInfo?: {
      countries?: Array<{ country?: string }>;
      stateProvinces?: Array<{ stateProvince?: string }>;
      counties?: Array<{ county?: string }>;
      utcOffsets?: Array<{ utcOffset?: string }>;
    };
    nwsInfo?: {
      nwsRegions?: Array<{ nwsRegion?: string }>;
      nwsWfos?: Array<{ nwsWfo?: string; displayName?: string }>;
    };
    elevations?: Array<{ elevationType?: string; elevationFeet?: string; elevationMeters?: string }>;
  };
  platforms?: HomrPlatform[];
  updates?: HomrUpdate[];
  remarks?: Array<{ type?: string; remark?: string }>;
}

interface HomrResponse {
  stationCollection?: {
    stations?: HomrStationRecord[];
  };
}

function optionalEnv(name: string): string | undefined {
  const raw = process.env[name]?.trim();
  return raw === "" ? undefined : raw;
}

function normalizeApiUrl(raw: string | undefined, fallback: string): string {
  return (raw ?? fallback).trim().replace(/\/+$/, "") || fallback;
}

function readPositiveInt(raw: string | undefined, fallback: number, max: number): number {
  if (!raw) return fallback;
  const value = Number.parseInt(raw, 10);
  if (!Number.isFinite(value) || value < 1) return fallback;
  return Math.min(value, max);
}

function readBoolean(raw: string | undefined, fallback: boolean): boolean {
  if (!raw) return fallback;
  const value = raw.trim().toLowerCase();
  if (["1", "true", "yes", "y"].includes(value)) return true;
  if (["0", "false", "no", "n"].includes(value)) return false;
  return fallback;
}

function readConfig(): Config {
  return {
    apiUrl: normalizeApiUrl(optionalEnv("NOAA_HOMR_STATIONS_API_URL"), DEFAULT_API_URL),
    state: optionalEnv("NOAA_HOMR_STATIONS_STATE")?.toUpperCase() ?? DEFAULT_STATE,
    platform: optionalEnv("NOAA_HOMR_STATIONS_PLATFORM") ?? DEFAULT_PLATFORM,
    current: readBoolean(optionalEnv("NOAA_HOMR_STATIONS_CURRENT"), true),
    name: optionalEnv("NOAA_HOMR_STATIONS_NAME"),
    nameMod: optionalEnv("NOAA_HOMR_STATIONS_NAME_MOD") ?? "contains",
    qid: optionalEnv("NOAA_HOMR_STATIONS_QID"),
    qidMod: optionalEnv("NOAA_HOMR_STATIONS_QID_MOD"),
    localQuery: optionalEnv("NOAA_HOMR_STATIONS_LOCAL_QUERY"),
    limit: readPositiveInt(optionalEnv("NOAA_HOMR_STATIONS_LIMIT"), 20, 100),
  };
}

function encodePart(value: string): string {
  return encodeURIComponent(value);
}

function decodePart(value: string): string {
  return decodeURIComponent(value);
}

function normalized(value: string | number | undefined, maxLength = 64): string | undefined {
  const trimmed = value === undefined ? undefined : String(value).trim();
  if (!trimmed) return undefined;
  const slug = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
  return slug.slice(0, maxLength).replace(/-+$/g, "") || undefined;
}

function stationKey(record: HomrStationRecord): string {
  const key = record.ncdcStnId?.trim();
  if (!key) throw new Error("NOAA HOMR station record is missing ncdcStnId");
  return key;
}

function noaaHomrStationSubjectId(record: HomrStationRecord): string {
  return `${SUBJECT_KIND}:${encodePart(stationKey(record))}`;
}

function parseNoaaHomrStationSubjectId(id: string): string {
  const raw = id.startsWith(`${SUBJECT_KIND}:`) ? id.slice(`${SUBJECT_KIND}:`.length) : id;
  const stationId = decodePart(raw).trim();
  if (!stationId) throw new Error(`expected id '${SUBJECT_KIND}:<ncdcStnId>', got '${id}'`);
  return stationId;
}

function isPresentEndDate(value: string | undefined): boolean {
  return (value ?? "").trim().toLowerCase() === "present";
}

function nativeStatus(record: HomrStationRecord): string {
  return isPresentEndDate(record.header?.por?.endDate) ? "current" : "ended";
}

function statusFromRecord(record: HomrStationRecord): SubjectStatus {
  return nativeStatus(record) === "current" ? "ready" : "done";
}

function priorityFromRecord(record: HomrStationRecord): number {
  if (statusFromRecord(record) === "done") return 4;
  return 3;
}

function timestampFromHomr(value: string | undefined, fallback = new Date().toISOString()): string {
  const trimmed = value?.trim();
  if (!trimmed || trimmed.toLowerCase() === "present") return fallback;
  const normalizedTimestamp = /\d{4}-\d{2}-\d{2}T/.test(trimmed) && !/(Z|[+-]\d{2}:?\d{2})$/.test(trimmed)
    ? `${trimmed}Z`
    : trimmed;
  const date = new Date(normalizedTimestamp);
  return Number.isNaN(date.getTime()) ? fallback : date.toISOString();
}

function platformNames(record: HomrStationRecord): string[] {
  return (record.platforms ?? []).map((entry) => entry.platform?.trim()).filter((value): value is string => Boolean(value));
}

function identifierValues(record: HomrStationRecord): string[] {
  return (record.identifiers ?? [])
    .map((entry) => [entry.idType, entry.id].filter(Boolean).join(":"))
    .filter(Boolean);
}

function stateProvince(record: HomrStationRecord): string | undefined {
  return record.location?.geoInfo?.stateProvinces?.[0]?.stateProvince ?? record.header?.preferredName?.match(/, ([A-Z]{2})$/)?.[1];
}

function county(record: HomrStationRecord): string | undefined {
  return record.location?.geoInfo?.counties?.[0]?.county;
}

function country(record: HomrStationRecord): string | undefined {
  return record.location?.geoInfo?.countries?.[0]?.country;
}

function latestUpdateDate(record: HomrStationRecord): string | undefined {
  return (record.updates ?? [])
    .map((update) => update.modifiedDate ?? update.enteredDate ?? update.effectiveDate)
    .filter((value): value is string => Boolean(value))
    .sort()
    .at(-1);
}

function titleFromRecord(record: HomrStationRecord): string {
  return `${record.header?.preferredName ?? "NOAA HOMR station"} (${stationKey(record)})`;
}

function descriptionFromRecord(record: HomrStationRecord): string {
  const parts = [
    record.location?.descriptions?.[0]?.description,
    platformNames(record).length > 0 ? `Platforms: ${platformNames(record).join(", ")}` : undefined,
    identifierValues(record).length > 0 ? `Identifiers: ${identifierValues(record).slice(0, 5).join(", ")}` : undefined,
    county(record) ? `County: ${county(record)}` : undefined,
  ].filter((value): value is string => Boolean(value && value.trim()));
  return parts.join(". ");
}

function labelsFromRecord(record: HomrStationRecord): string[] {
  const labels = new Set<string>(["noaa", "ncei", "homr", "station", `status:${nativeStatus(record)}`]);
  const values: Array<[string, string | number | undefined]> = [
    ["state", stateProvince(record)],
    ["county", county(record)],
    ["country", country(record)],
    ["ncdc", stationKey(record)],
  ];
  for (const [prefix, value] of values) {
    const slug = normalized(value, 48);
    if (slug) labels.add(`${prefix}:${slug}`);
  }
  for (const platform of platformNames(record)) {
    const slug = normalized(platform, 48);
    if (slug) labels.add(`platform:${slug}`);
  }
  for (const identifier of record.identifiers ?? []) {
    const slug = normalized(identifier.idType, 48);
    if (slug) labels.add(`id-type:${slug}`);
  }
  return [...labels];
}

function subjectUrl(record: HomrStationRecord): string {
  return `${DEFAULT_API_URL}/${encodeURIComponent(stationKey(record))}`;
}

function subjectFromRecord(record: HomrStationRecord, fetchedAt = new Date().toISOString()): Subject {
  return {
    id: noaaHomrStationSubjectId(record),
    kind: SUBJECT_KIND,
    title: titleFromRecord(record),
    description: descriptionFromRecord(record),
    status: statusFromRecord(record),
    created_at: timestampFromHomr(record.header?.por?.beginDate, fetchedAt),
    updated_at: timestampFromHomr(latestUpdateDate(record) ?? record.header?.por?.endDate ?? record.header?.por?.beginDate, fetchedAt),
    labels: labelsFromRecord(record),
    assignee: "NOAA NCEI",
    url: subjectUrl(record),
    native_status: nativeStatus(record),
    priority: priorityFromRecord(record),
    custom: {
      ncdc_station_id: record.ncdcStnId,
      preferred_name: record.header?.preferredName,
      latitude: record.header?.latitude_dec,
      longitude: record.header?.longitude_dec,
      precision: record.header?.precision,
      begin_date: record.header?.por?.beginDate,
      end_date: record.header?.por?.endDate,
      state: stateProvince(record),
      county: county(record),
      country: country(record),
      platforms: platformNames(record),
      identifiers: identifierValues(record),
      raw: record,
    },
  };
}

function listLimit(params: SubjectListParams, fallback: number): number {
  const value = params.limit;
  if (value === undefined || !Number.isFinite(value) || value < 1) return fallback;
  return Math.min(Math.trunc(value), fallback);
}

function matchesConfiguredFilters(config: Config, record: HomrStationRecord): boolean {
  if (!stationKey(record)) return false;
  if (config.localQuery) {
    const needle = config.localQuery.toLowerCase();
    const haystack = [
      record.ncdcStnId,
      record.header?.preferredName,
      stateProvince(record),
      county(record),
      country(record),
      ...platformNames(record),
      ...identifierValues(record),
    ].filter((value): value is string => Boolean(value)).join(" ").toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  return true;
}

function matchesFilters(config: Config, record: HomrStationRecord, params: SubjectListParams): boolean {
  if (!matchesConfiguredFilters(config, record)) return false;
  const subject = subjectFromRecord(record);
  if (params.status && params.status.length > 0 && !params.status.includes(subject.status)) return false;
  if (params.assignee && params.assignee.length > 0 && (!subject.assignee || !params.assignee.includes(subject.assignee))) return false;
  const labels = new Set(subject.labels ?? []);
  if (params.labels_all && !params.labels_all.every((labelName) => labels.has(labelName))) return false;
  if (params.labels_any && params.labels_any.length > 0 && !params.labels_any.some((labelName) => labels.has(labelName))) return false;
  if (params.updated_since && new Date(subject.updated_at) < new Date(params.updated_since)) return false;
  return true;
}

function recordsFromResponse(response: HomrResponse): HomrStationRecord[] {
  return response.stationCollection?.stations ?? [];
}

class NoaaHomrStationsClient {
  constructor(private readonly config: Config) {}

  async getJson(path: string, query: Record<string, string | boolean | undefined> = {}): Promise<HomrStationRecord[]> {
    const url = new URL(`${this.config.apiUrl}/${path.replace(/^\/+/, "")}`);
    for (const [key, value] of Object.entries(query)) {
      if (value !== undefined) url.searchParams.set(key, String(value));
    }
    const response = await fetch(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": `${NAME}/${VERSION} (https://github.com/launchapp-dev/${NAME}; mailto:opensource@launchapp.dev)`,
      },
    });
    const text = await response.text();
    if (!response.ok) throw new Error(`NOAA HOMR API ${response.status} ${response.statusText}: ${text.slice(0, 500)}`);
    return recordsFromResponse(JSON.parse(text) as HomrResponse);
  }

  async list(): Promise<HomrStationRecord[]> {
    return this.getJson("search", {
      headersOnly: true,
      definitions: false,
      state: this.config.state,
      platform: this.config.platform,
      current: this.config.current,
      name: this.config.name,
      nameMod: this.config.name ? this.config.nameMod : undefined,
      qid: this.config.qid,
      qidMod: this.config.qidMod,
    });
  }

  async get(stationId: string): Promise<HomrStationRecord> {
    const records = await this.getJson(encodeURIComponent(stationId), { definitions: false, phrData: false });
    const record = records[0];
    if (!record) throw new Error(`NOAA HOMR station not found: ${stationId}`);
    return record;
  }
}

function buildBackend(): SubjectBackend {
  let cached: { client: NoaaHomrStationsClient; config: Config } | null = null;
  const runtime = (): { client: NoaaHomrStationsClient; config: Config } => {
    if (!cached) {
      const config = readConfig();
      cached = { client: new NoaaHomrStationsClient(config), config };
    }
    return cached;
  };
  return {
    async list(params) {
      const { client, config } = runtime();
      const records = await client.list();
      return {
        subjects: records
          .filter((record) => matchesFilters(config, record, params))
          .map((record) => subjectFromRecord(record))
          .slice(0, listLimit(params, config.limit)),
        next_cursor: null,
        fetched_at: new Date().toISOString(),
      };
    },
    async get(params) {
      const { client } = runtime();
      return subjectFromRecord(await client.get(parseNoaaHomrStationSubjectId(params.id)));
    },
    schema() {
      return {
        kinds: [SUBJECT_KIND],
        status_values: ["ready", "in-progress", "blocked", "done", "cancelled"],
        supports_watch: false,
        supports_create: false,
        supports_pagination: false,
        native_status_values: ["current", "ended"],
        status_dispatch_hints: [
          { native_status: "current", status: "ready" },
          { native_status: "ended", status: "done" },
        ],
        custom_fields: ["ncdc_station_id", "preferred_name", "latitude", "longitude", "precision", "begin_date", "end_date", "state", "county", "country", "platforms", "identifiers", "raw"],
      };
    },
    async health() {
      try {
        const { client } = runtime();
        await client.list();
        return { status: "healthy", uptime_ms: null, memory_usage_bytes: null, last_error: null };
      } catch (err) {
        return { status: "unhealthy", uptime_ms: null, memory_usage_bytes: null, last_error: String(err) };
      }
    },
  };
}

export {
  NoaaHomrStationsClient,
  descriptionFromRecord,
  identifierValues,
  labelsFromRecord,
  listLimit,
  matchesConfiguredFilters,
  matchesFilters,
  nativeStatus,
  noaaHomrStationSubjectId,
  parseNoaaHomrStationSubjectId,
  platformNames,
  priorityFromRecord,
  recordsFromResponse,
  stationKey,
  statusFromRecord,
  subjectFromRecord,
  timestampFromHomr,
  titleFromRecord,
};

const plugin = definePlugin({
  kind: PluginKind.SubjectBackend,
  name: NAME,
  version: VERSION,
  description: "NOAA HOMR station metadata subject backend plugin for Animus",
  subject_kinds: [SUBJECT_KIND],
  env_required: [
    { name: "NOAA_HOMR_STATIONS_API_URL", description: `Optional NOAA HOMR station API base URL. Defaults to ${DEFAULT_API_URL}.`, required: false },
    { name: "NOAA_HOMR_STATIONS_STATE", description: `Optional station state or territory filter. Defaults to ${DEFAULT_STATE}.`, required: false },
    { name: "NOAA_HOMR_STATIONS_PLATFORM", description: `Optional station platform or network filter. Defaults to ${DEFAULT_PLATFORM}.`, required: false },
    { name: "NOAA_HOMR_STATIONS_CURRENT", description: "Optional boolean current-station filter. Defaults to true.", required: false },
    { name: "NOAA_HOMR_STATIONS_NAME", description: "Optional station name search term.", required: false },
    { name: "NOAA_HOMR_STATIONS_NAME_MOD", description: "Optional name matching mode: is, starts, ends, or contains. Defaults to contains.", required: false },
    { name: "NOAA_HOMR_STATIONS_QID", description: "Optional qualified station identifier search, for example COOP:046742.", required: false },
    { name: "NOAA_HOMR_STATIONS_QID_MOD", description: "Optional qualified identifier matching mode.", required: false },
    { name: "NOAA_HOMR_STATIONS_LOCAL_QUERY", description: "Optional local text query applied to station rows after fetch.", required: false },
    { name: "NOAA_HOMR_STATIONS_LIMIT", description: "Optional maximum station row count from 1 to 100. Defaults to 20.", required: false },
  ],
  impl: buildBackend(),
});

function isDirectRun(): boolean {
  const entry = process.argv[1] ?? "";
  return entry.endsWith("index.cjs") || entry.endsWith("index.js") || entry.endsWith(NAME);
}

if (isDirectRun()) {
  plugin.run().catch((err) => {
    process.stderr.write(`[${NAME}] fatal: ${String(err)}\n`);
    process.exit(1);
  });
}

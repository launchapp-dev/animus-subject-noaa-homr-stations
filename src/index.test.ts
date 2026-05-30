import { describe, expect, it } from "vitest";
import {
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
  stationKey,
  statusFromRecord,
  subjectFromRecord,
  timestampFromHomr,
  titleFromRecord,
} from "./index";

const config = {
  apiUrl: "https://www.ncei.noaa.gov/access/homr/services/station",
  state: "CA",
  platform: "ASOS",
  current: true,
  limit: 20,
};

const record = {
  ncdcStnId: "20002078",
  header: {
    preferredName: "PASO ROBLES MUNICIPAL AP, CA",
    latitude_dec: "35.66936",
    longitude_dec: "-120.62918",
    precision: "DDddddd",
    por: {
      beginDate: "1949-10-05T00:00:00.000",
      endDate: "Present",
    },
  },
  names: [{ name: "PASO ROBLES MUNICIPAL AP", nameType: "COOP" }],
  identifiers: [
    { idType: "GHCND", id: "USW00093209" },
    { idType: "COOP", id: "046742" },
    { idType: "ICAO", id: "KPRB" },
  ],
  location: {
    descriptions: [{ description: "PASO ROBLES MUNICIPAL AIRPORT OUTSIDE AND 5 MILES NE OF PO AT PASO ROBLES CA" }],
    geoInfo: {
      countries: [{ country: "UNITED STATES" }],
      stateProvinces: [{ stateProvince: "CA" }],
      counties: [{ county: "SAN LUIS OBISPO" }],
      utcOffsets: [{ utcOffset: "-8" }],
    },
  },
  platforms: [{ platform: "COOP" }, { platform: "ASOS" }],
  updates: [{ modifiedDate: "2024-08-20T16:52:25Z", description: "Corrections to reporting methods." }],
};

describe("NOAA HOMR station helpers", () => {
  it("builds ids and parses ids", () => {
    expect(stationKey(record)).toBe("20002078");
    expect(noaaHomrStationSubjectId(record)).toBe("noaa.homr_station:20002078");
    expect(parseNoaaHomrStationSubjectId("noaa.homr_station:20002078")).toBe("20002078");
    expect(parseNoaaHomrStationSubjectId("20002078")).toBe("20002078");
  });

  it("maps records to subjects", () => {
    const subject = subjectFromRecord(record, "2026-05-30T00:00:00.000Z");
    expect(subject.kind).toBe("noaa.homr_station");
    expect(subject.title).toContain("PASO ROBLES");
    expect(subject.status).toBe("ready");
    expect(subject.native_status).toBe("current");
    expect(subject.priority).toBe(3);
    expect(subject.custom?.ncdc_station_id).toBe("20002078");
  });

  it("formats dates, text, status, and priority", () => {
    expect(timestampFromHomr("1949-10-05T00:00:00.000")).toBe("1949-10-05T00:00:00.000Z");
    expect(nativeStatus(record)).toBe("current");
    expect(nativeStatus({ ...record, header: { ...record.header, por: { ...record.header.por, endDate: "2020-01-01T00:00:00.000" } } })).toBe("ended");
    expect(statusFromRecord(record)).toBe("ready");
    expect(priorityFromRecord({ ...record, header: { ...record.header, por: { ...record.header.por, endDate: "2020-01-01T00:00:00.000" } } })).toBe(4);
    expect(platformNames(record)).toEqual(["COOP", "ASOS"]);
    expect(identifierValues(record)).toContain("COOP:046742");
    expect(titleFromRecord(record)).toContain("(20002078)");
    expect(descriptionFromRecord(record)).toContain("Platforms: COOP, ASOS");
  });

  it("labels and filters records", () => {
    expect(labelsFromRecord(record)).toContain("state:ca");
    expect(labelsFromRecord(record)).toContain("platform:asos");
    expect(labelsFromRecord(record)).toContain("id-type:icao");
    expect(matchesConfiguredFilters({ ...config, localQuery: "robles" }, record)).toBe(true);
    expect(matchesConfiguredFilters({ ...config, localQuery: "anchorage" }, record)).toBe(false);
    expect(matchesFilters(config, record, { labels_all: ["noaa", "homr"] })).toBe(true);
    expect(matchesFilters(config, record, { status: ["done"] })).toBe(false);
    expect(listLimit({ limit: 2 }, 20)).toBe(2);
    expect(listLimit({ limit: 500 }, 20)).toBe(20);
  });
});

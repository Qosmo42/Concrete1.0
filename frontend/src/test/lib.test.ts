import { describe, expect, it } from "vitest";
import { clampRange, countAvailable, filterMembers, presetRange, rangeIndices, slice, sortBy, tierPath } from "../lib/filters";
import { frac, pct, pval, signedFrac } from "../lib/format";
import { loadFixture } from "./fixture";

const d = loadFixture();
const inst = d.margin.instruments[0];

describe("date filtering", () => {
  const dates = ["2021-01-01", "2021-01-04", "2021-01-05", "2021-01-06"];
  it("returns inclusive bounds", () => {
    expect(rangeIndices(dates, { start: "2021-01-02", end: "2021-01-05" })).toEqual([1, 2]);
    expect(slice(dates, [1, 2])).toEqual(["2021-01-04", "2021-01-05"]);
  });
  it("returns null and an empty slice when nothing is inside", () => {
    const idx = rangeIndices(dates, { start: "2022-01-01", end: "2022-02-01" });
    expect(idx).toBeNull();
    expect(slice(dates, idx)).toEqual([]);
  });
  it("clamps custom dates to available data and orders them", () => {
    expect(clampRange(dates, { start: "2020-01-01", end: "2030-01-01" })).toEqual({ start: "2021-01-01", end: "2021-01-06" });
    expect(clampRange(dates, { start: "2021-01-06", end: "2021-01-04" })).toEqual({ start: "2021-01-04", end: "2021-01-06" });
  });
  it("maps presets to the JSON's own periods", () => {
    expect(presetRange(d, inst, "oos")).toEqual({ start: d.margin.oos_start, end: d.margin.oos_end });
    expect(presetRange(d, inst, "covid19")).toEqual({ start: "2020-02-17", end: "2020-06-30" });
    expect(presetRange(d, inst, "full").start).toBe(inst.series.dates[0]);
  });
  it("COVID window has returns but no out-of-sample VaR (nulls, not zeros)", () => {
    const idx = rangeIndices(inst.series.dates, presetRange(d, inst, "covid19"));
    const v = slice(inst.series.var99_pct.garch_t, idx);
    expect(v.length).toBeGreaterThan(50);
    expect(countAvailable(v)).toBe(0);
    expect(v.every((x) => x === null)).toBe(true);
    expect(countAvailable(slice(inst.series.ret_pct, idx))).toBe(v.length);
  });
});

describe("instrument and peer filtering", () => {
  const w = d.peer.windows[d.peer.windows.length - 1];
  it("filters members by search text and tier", () => {
    expect(filterMembers(w, "", null)).toHaveLength(w.members.length);
    expect(filterMembers(w, "adani", null).map((m) => m.stock).sort()).toEqual(["ADANIENT.NS", "ADANIPORTS.NS"]);
    expect(filterMembers(w, "information technology", null).every((m) => m.sector === "Information Technology")).toBe(true);
    expect(filterMembers(w, "", 4).every((m) => m.tier === 4)).toBe(true);
  });
  it("sorts without mutating", () => {
    const xs = [{ v: 2 }, { v: 1 }, { v: 3 }];
    expect(sortBy(xs, (x) => x.v, "desc").map((x) => x.v)).toEqual([3, 2, 1]);
    expect(xs.map((x) => x.v)).toEqual([2, 1, 3]);
  });
  it("builds a tier path across all windows", () => {
    const path = tierPath(d, "ADANIENT.NS");
    expect(path).toHaveLength(d.peer.windows.length);
    const i2024 = d.peer.windows.findIndex((w) => w.name === "2024");
    expect(path[i2024].tier).toBe(4); // ADANIENT escalated to the top tier in window 2024 (2023 data)
    expect(tierPath(d, "NOT-A-STOCK").every((r) => r.tier === null)).toBe(true);
  });
});

describe("formatting never turns missing data into zero", () => {
  it("renders null as a dash", () => {
    for (const f of [pct, frac, pval, signedFrac]) expect(f(null)).toBe("–");
    expect(pct(0)).toBe("0.00%");
    expect(frac(0.256)).toBe("25.6%");
    expect(pval(0.0001)).toBe("<0.001");
  });
});

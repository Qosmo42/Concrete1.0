import { describe, expect, it } from "vitest";
import { render } from "@testing-library/react";
import { EChart } from "../charts/EChart";
import { heatmapOption, lineChartOption, varChartOption } from "../charts/options";
import { TOKENS, modelColor } from "../charts/theme";

const t = TOKENS.light;

describe("chart option builders", () => {
  it("keeps nulls in line data and colours follow the entity", () => {
    const o = lineChartOption(t, ["a", "b"], [{ name: "EWMA", data: [null, 2], color: modelColor(t, "ewma") }], "%") as {
      series: { data: unknown[]; color: string }[];
    };
    expect(o.series[0].data).toEqual([null, 2]);
    expect(o.series[0].color).toBe(t.series[1]); // EWMA keeps slot 2 even when it is the only series shown
  });
  it("plots -VaR, keeps unavailable VaR null and shows only in-range breaches", () => {
    const o = varChartOption(t, ["d1", "d2", "d3"], [-1, -5, 2], [{ name: "VaR", data: [null, 3, 3], color: "#000" }], ["d2", "d9"], "Breach") as {
      series: { name: string; data: unknown[] }[];
    };
    expect(o.series[1].data).toEqual([null, -3, -3]);
    expect(o.series[2].data).toEqual([["d2", -5]]);
  });
  it("heatmap carries every count", () => {
    const o = heatmapOption(t, ["x1", "x2"], ["y1", "y2"], [[1, 0], [3, 4]], "x", "y") as { series: { data: { value: number[] }[] }[] };
    expect(o.series[0].data.map((c) => c.value[2])).toEqual([1, 0, 3, 4]);
  });
});

describe("EChart component", () => {
  it("renders an accessible SVG chart", () => {
    const { getByRole } = render(
      <EChart label="Test chart" option={lineChartOption(t, ["2024-01-01", "2024-01-02"], [{ name: "A", data: [1, 2], color: "#257de0" }], "%")} />,
    );
    const el = getByRole("img", { name: "Test chart" });
    expect(el.querySelector("svg")).not.toBeNull();
    expect(el.querySelectorAll("path").length).toBeGreaterThan(0);
  });
});

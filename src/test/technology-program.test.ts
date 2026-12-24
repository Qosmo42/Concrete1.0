import { describe, expect, it } from "vitest";
import { technologyProgramInput } from "@/lib/technology-program";
import { screenScript } from "@/lib/radio-editorial";
import { formatDraft, technologyLines } from "@/lib/content-sources";
import { stationEpisodeId } from "@/lib/station-programs";

describe("Technology Watch full shows", () => {
  const summary = "The publisher explains the new processor architecture and its impact on current software. Developers will need to test compatibility before deploying the update. More details describe the release schedule and supported devices. Customers can keep using their existing hardware while evaluating the new version.";
  const stories = ["Processor", "Security", "Software"].map((title) => ({ title, summary, source: "Tech outlet" }));

  it("keeps fuller source descriptions for the standalone show", () => {
    const input = technologyProgramInput(stories);
    expect(input).not.toBeNull();
    const parsed = JSON.parse(input!);
    expect(parsed.publisherStories).toHaveLength(3);
    expect(parsed.publisherStories[0].description).toContain("Customers can keep using");
  });
  it("refuses a lone headline or insufficient source evidence", () => {
    expect(technologyProgramInput([{ title: "New trailer" }])).toBeNull();
    expect(technologyProgramInput(stories.slice(0, 2))).toBeNull();
  });
  it("rejects seconds-long shows before home-PC narration", () => {
    expect(screenScript("Let's catch up on technology. First up, a new trailer was announced today.", "technology")).toContain("technology_show_too_short");
    expect(screenScript(Array.from({ length: 449 }, (_, n) => `word${n}`).join(" "), "technology")).toContain("technology_show_too_short");
    expect(screenScript(Array.from({ length: 450 }, (_, n) => `word${n}`).join(" "), "technology")).not.toContain("technology_show_too_short");
  });
  it("keeps Daily Mix technology news short and separate", () => {
    const brief = formatDraft("technology", technologyLines(stories)).script;
    expect(brief).not.toContain("Customers can keep using");
    expect(brief.length).toBeLessThanOrEqual(1800);
  });
  it("uses stable daily identity without replacing old roundups", async () => {
    const id = await stationEpisodeId("owner", "2026-12-08", "technology");
    expect(await stationEpisodeId("owner", "2026-12-08", "technology")).toBe(id);
    expect(await stationEpisodeId("owner", "2026-12-09", "technology")).not.toBe(id);
  });
});
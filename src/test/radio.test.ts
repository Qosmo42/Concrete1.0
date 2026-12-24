import { describe, it, expect } from "vitest";
import { buildDrive, type Episode } from "@/lib/radio";
import { wavDuration } from "@/lib/audio";
const episode = (
  id: string,
  duration: number,
  privacy: Episode["privacy"] = "general",
): Episode => ({
  id,
  duration,
  privacy,
  stationId: "curiosity",
  title: id,
  description: "",
  audio: "https://example.com/audio.mp3",
  transcript: "",
  sample: false,
});
describe("Drive selection", () => {
  it("only selects whole episodes within the available drive time", () => {
    const mix = buildDrive([episode("one", 400), episode("two", 300), episode("three", 150)], 10);
    expect(mix.map((e) => e.id)).toEqual(["one", "three"]);
  });
  it("accounts for playback speed", () => {
    expect(buildDrive([episode("long", 900)], 10, 1.5).map((e) => e.id)).toEqual(["long"]);
  });
  it("never includes personal or confidential audio in passenger-safe mixes", () => {
    expect(
      buildDrive(
        [
          episode("private", 50, "personal"),
          episode("secret", 50, "confidential"),
          episode("public", 50),
        ],
        10,
        1,
        true,
      ).map((e) => e.id),
    ).toEqual(["public"]);
  });
  it("excludes episodes without playable audio", () => {
    expect(buildDrive([{ ...episode("missing", 10), audio: null }], 10)).toEqual([]);
  });
  it("never selects test or sample audio for a real mix", () => {
    expect(buildDrive([{ ...episode("test", 10), sample: true }, episode("real", 20)], 10).map(e => e.id)).toEqual(["real"]);
  });
  it("never chooses uncurated or archived podcasts for an automatic drive", () => {
    const podcast = { ...episode("chosen", 20), publisher: "A podcast", inboxState: "queued" };
    expect(buildDrive([{ ...podcast, id: "new", inboxState: "new" }, { ...podcast, id: "archived", inboxState: "archived" }, podcast], 10).map(e => e.id)).toEqual(["chosen"]);
  });
});
describe("Audio duration", () => {
  it("reads actual PCM duration rather than estimating script length", () => {
    const buffer = new ArrayBuffer(48044);
    const v = new DataView(buffer);
    const write = (offset: number, text: string) =>
      [...text].forEach((c, i) => v.setUint8(offset + i, c.charCodeAt(0)));
    write(0, "RIFF");
    write(8, "WAVE");
    write(12, "fmt ");
    v.setUint32(16, 16, true);
    v.setUint32(28, 48000, true);
    write(36, "data");
    v.setUint32(40, 48000, true);
    expect(wavDuration(buffer)).toBe(1);
  });
  it("rejects invalid files", () => expect(wavDuration(new ArrayBuffer(10))).toBe(0));
});
describe("Station-aware drive modes", () => {
  it("keeps learning drives focused on learning stations", () => {
    expect(
      buildDrive(
        [
          { ...episode("news", 50), stationId: "morning" },
          { ...episode("lesson", 50), stationId: "brain" },
        ],
        10,
        1,
        false,
        "Learning Drive",
      ).map((e) => e.id),
    ).toEqual(["lesson"]);
  });
  it("prioritizes the morning brief for morning drives", () => {
    expect(
      buildDrive(
        [episode("question", 50), { ...episode("brief", 50), stationId: "morning" }],
        10,
        1,
        false,
        "Morning Drive",
      ).map((e) => e.id),
    ).toEqual(["brief", "question"]);
  });
  it("prioritizes longer curiosity episodes for deep dives", () => {
    expect(
      buildDrive(
        [
          episode("short", 50),
          episode("long", 150),
          { ...episode("lesson", 50), stationId: "brain" },
        ],
        10,
        1,
        false,
        "Deep Dive",
      ).map((e) => e.id),
    ).toEqual(["long", "short"]);
  });
});

import { describe, it, expect } from "vitest";
import { freshRecordings } from "@/lib/music-discovery.server";
const id = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
describe("automatic discovery picks", () => {
  it("skips artists already in the library and already seen recordings", () => {
    const radio = {
      a: [{ recording_mbid: id(1), similar_artist_name: "Queen" }],
      b: [{ recording_mbid: id(2), similar_artist_name: "Steely Dan" }, { recording_mbid: id(3), similar_artist_name: "Steely Dan" }],
    };
    expect(freshRecordings(radio, new Set(["queen"]), new Set([id(2)]))).toEqual([{ id: id(3), artist: "Steely Dan" }]);
  });
});

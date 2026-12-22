export const mediaOrigin = "/__media/";
export const remoteMediaOrigin = "https://media.grandtheftgta.com/video/";

export const renditions = {
  downloading: [
    [1280, "a317a0825c534e78/downloading-720.mp4"],
    [1920, "f3fc1c95fa3ee381/downloading.mp4"],
    [3840, "f7f1a6ee7067755f/downloading-2160.mp4"],
  ],
  title: [
    [1280, "13b2d4e3a8b8c00a/title-720.mp4"],
    [1920, "d5d0fc2ec4a5fd7e/title.mp4"],
    [3840, "bc86cf668a79081a/title-2160.mp4"],
  ],
  studio: [
    [1280, "e72d46765bb7b65c/studio-720.mp4"],
    [1920, "4966028110444ecd/studio.mp4"],
    [3840, "0c7fa613c2f09ae9/studio-2160.mp4"],
  ],
  opening: [
    [1280, "d776c9efb94adcc6/opening-720.mp4"],
    [1920, "460f0469cc6221c3/opening.mp4"],
    [2560, "11f96d401fa291d3/opening-1440.mp4"],
    [3840, "2811a11ca0d758f3/opening-2160.mp4"],
  ],
  wasted: [
    [1280, "ef6e9dc6366df723/wasted-720.mp4"],
    [1920, "8ed2e60f163edbe8/wasted.mp4"],
  ],
};

export function createMediaRenditions() {
  const largestUsableWidth = new Map();

  function select(clip, element) {
    const { width, height } = element.getBoundingClientRect();
    const targetWidth =
      Math.max(width, (height * 16) / 9) * window.devicePixelRatio;
    const choices = renditions[clip];
    const first = choices[0];
    if (navigator.connection?.saveData) return mediaOrigin + first[1];

    const ceiling = largestUsableWidth.get(clip) ?? choices.at(-1)[0];
    const available = choices.filter(([width]) => width <= ceiling);
    const match =
      available.find(([width]) => width >= Math.round(targetWidth)) ??
      available.at(-1);
    return mediaOrigin + match[1];
  }

  function fallBack(clip, failedUrl) {
    const choices = renditions[clip];
    const index = choices.findIndex(
      ([, path]) => mediaOrigin + path === failedUrl,
    );
    if (index < 1) return false;

    largestUsableWidth.set(clip, choices[index - 1][0]);
    return true;
  }

  return { select, fallBack };
}

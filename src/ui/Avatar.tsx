import { BlocksAvatar } from "@winkfold/avatars/blocks";
import "@winkfold/avatars/styles/blocks.css";

/** Paper tones only: colour in Cally means an answer, and a face is a person, not an answer. */
const FACE_COLOURS = ["#eadfcc", "#e3d6bf", "#f0e7d8"];

/**
 * A face for one person. `seed` picks it, so the same person keeps the same face on every visit.
 * Decorative: always put the name beside it.
 */
export function Avatar({ seed, size = 24 }: { seed: string; size?: number }) {
  return (
    <BlocksAvatar
      className="avatar"
      name={seed}
      size={size}
      shape="squircle"
      colors={FACE_COLOURS}
      motion="hover"
      embedStyles={false}
    />
  );
}

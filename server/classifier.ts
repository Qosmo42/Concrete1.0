import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { Classification, Prediction } from "../shared/bintruth";
import { rootDirectory } from "./rules-engine";

type DemoRecord = { id: string; item: string | null; prob: number; attributes: Record<string, unknown>; illustrative: boolean };
const manifest = JSON.parse(readFileSync(join(rootDirectory(), "server", "demo-manifest.json"), "utf8")) as Record<string, DemoRecord>;

/** Honest illustrative adapter. No random guesses, no saved image data, no model claim.
 * A production adapter must load the frozen ONNX artefact and fitted calibration file.
 * Hash matching is not classification of an arbitrary photo.
 */
export class Classifier {
  readonly tau = 0.62;
  readonly temperature = 1;
  readonly version = "illustrative-v1";
  readonly simulation = true;
  classify(data: Buffer): Classification {
    const signature = createHash("sha256").update(data).digest("hex");
    const example = manifest[signature];
    let predictions: Prediction[];
    if (example?.item) {
      const alternatives = ["paper", "cardboard", "plastic_container", "other_non_recyclable"].filter(item => item !== example.item).slice(0, 2);
      const remaining = (1 - example.prob) * 0.65;
      predictions = [
        { item: example.item, prob: example.prob },
        ...alternatives.map((item, index) => ({ item, prob: Number((remaining * (index === 0 ? 0.7 : 0.3)).toFixed(4)) })),
      ];
    } else {
      predictions = [
        { item: "other_non_recyclable", prob: 0.27 },
        { item: "cardboard", prob: 0.19 },
        { item: "plastic_container", prob: 0.16 },
      ];
    }
    return {
      predictions, abstain: predictions[0].prob < this.tau,
      tau: this.tau, temperature: this.temperature, model_version: this.version,
      simulation: true, calibration: "illustrative, not fitted; replace with frozen model calibration",
    };
  }
  /** Only public demo bytes can trigger an illustrative class suggestion. */
  exampleAttributes(data: Buffer) {
    return manifest[createHash("sha256").update(data).digest("hex")]?.attributes ?? {};
  }
}

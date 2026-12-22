import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { assertDashboard, type Dashboard } from "../types/dashboard";

/** The real, Pydantic-validated JSON produced by `python -m risk_engine.build`. */
export function loadFixture(): Dashboard {
  return assertDashboard(JSON.parse(readFileSync(resolve(__dirname, "../../public/data/risk_dashboard.json"), "utf8")));
}

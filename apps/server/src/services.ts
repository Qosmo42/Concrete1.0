import { createDb } from "@oneport-gtm/db";

import { ENV } from "./env.server";

export const db = createDb(ENV);

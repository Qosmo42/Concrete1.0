import { createServerFn } from "@tanstack/react-start";
import { requireRadioOwner } from "./radio-access-middleware";
import { recallRequest } from "./ripple-recall";

export const retrieveRippleRecall = createServerFn({ method: "GET" })
  .middleware([requireRadioOwner])
  .inputValidator(recallRequest)
  .handler(async ({ data }) => {
    const { readRippleRecall } = await import("./ripple-recall.server");
    return readRippleRecall(data);
  });
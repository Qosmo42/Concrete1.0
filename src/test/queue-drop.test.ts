import { expect, it } from "vitest";
import { reconcileQueueDrop } from "@/lib/queue-drag";
it("preserves newly received queue items while committing the preview position", () => {
 const queue = ["a","b","c","new"].map(id => ({ id }));
 expect(reconcileQueueDrop(queue,"a",2).map(item => item.id)).toEqual(["b","c","a","new"]);
 expect(reconcileQueueDrop(queue,"removed",2)).toBe(queue);
 expect(reconcileQueueDrop(queue,"a",0)).toBe(queue);
});

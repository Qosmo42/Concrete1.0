import { cast, type Lang } from "../../shared/stories";
import { script } from "../provider";
export default defineEventHandler(async (event) => {
  const body = await readBody(event);
  const story = cast.find((c) => c.id === body?.id);
  if (
    !story ||
    !["en", "ru", "de", "uk", "es"].includes(body.lang) ||
    typeof body.text !== "string" ||
    !body.text.trim() ||
    body.text.length > 1200 ||
    !Number.isSafeInteger(body.turn) ||
    body.turn < 0
  )
    throw createError({ statusCode: 400, statusMessage: "Invalid message" });
  const controller = new AbortController();
  const output = script.stream(
    { story, text: body.text, lang: body.lang as Lang, turn: body.turn },
    controller.signal,
  );
  const stream = output[Symbol.asyncIterator]();
  event.node.res.once("close", () => controller.abort());
  setResponseHeaders(event, {
    "Content-Type": "text/plain; charset=utf-8",
    "Cache-Control": "no-store, no-transform",
    "X-Accel-Buffering": "no",
  });
  const encoder = new TextEncoder();
  return sendStream(
    event,
    new ReadableStream({
      async pull(sink) {
        const next = await stream.next();
        if (next.done) sink.close();
        else sink.enqueue(encoder.encode(next.value));
      },
      cancel() {
        controller.abort();
      },
    }),
  );
});

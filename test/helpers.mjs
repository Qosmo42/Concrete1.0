import { createDemoServer } from "../examples/demo-site/server.mjs";

/** Starts the demo site on a free port. Returns { url, close, stats() }. */
export async function startDemoSite() {
  const server = createDemoServer();
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}`;
  return {
    url,
    stats: async () => (await fetch(url + "/__stats")).json(),
    close: () => new Promise((r) => server.close(r)),
  };
}

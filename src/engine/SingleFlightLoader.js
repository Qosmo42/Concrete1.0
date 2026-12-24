export function createSingleFlightLoader(loaderFn) {
  let cached = null;
  let inFlight = null;
  return () => {
    if (cached) return Promise.resolve(cached);
    if (!inFlight) {
      inFlight = Promise.resolve()
        .then(() => loaderFn())
        .then((mod) => {
          cached = mod;
          inFlight = null;
          return mod;
        })
        .catch((err) => {
          inFlight = null;
          throw err;
        });
    }
    return inFlight;
  };
}

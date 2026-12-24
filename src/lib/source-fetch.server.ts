// Workers support manual redirects without the optional fetch_redirect_error flag.
// Never follow a source redirect: that could forward a private connection header.
export async function fetchSourceResponse(input: string | URL, init: RequestInit = {}) {
  const response = await fetch(input, { ...init, redirect: "manual" });
  if (response.status >= 300 && response.status < 400) {
    await response.body?.cancel();
    throw new Error("Source redirects are not allowed.");
  }
  return response;
}
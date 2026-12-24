export async function readJson<T>(response: Response): Promise<T> {
  const contentType = response.headers.get("content-type") ?? "";
  const isJson = contentType.toLowerCase().includes("application/json");
  if (!isJson) {
    throw new Error(
      "The desk received a web page instead of a grading result. Reload the page, sign in again if asked, and retry.",
    );
  }

  let body: T & { detail?: string; error?: string };
  try {
    body = (await response.json()) as T & { detail?: string; error?: string };
  } catch {
    throw new Error("The desk received an unreadable answer. Reload the page and try again.");
  }

  if (!response.ok) {
    throw new Error(body.detail || body.error || "Request failed");
  }
  return body;
}

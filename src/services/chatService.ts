import { CHAT_STREAM_URL } from "@/src/config/apiConfig";
import type { ChatRequest } from "@/src/types/chat";

export type ChatStreamCallbacks = {
  onText: (text: string) => void;
  onDone?: () => void;
  onError?: (error: Error) => void;
};

export async function streamChat(
  request: ChatRequest,
  callbacks: ChatStreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  let response: Response;

  try {
    response = await fetch(CHAT_STREAM_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "text/event-stream",
      },
      body: JSON.stringify(request),
      signal,
    });
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw error;
    }
    throw new Error(
      "Unable to connect to Local Mind. Please check the API server.",
    );
  }

  if (!response.ok) {
    throw new Error(
      `The chat service returned an error (${response.status}). Please try again.`,
    );
  }

  if (!response.body) {
    throw new Error("The chat service returned an empty response.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let stopped = false;

  const processEvent = (rawEvent: string) => {
    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of rawEvent.replace(/\r/g, "").split("\n")) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (!dataLines.length) return;
    const data = dataLines.join("\n");

    if (eventName === "done") {
      stopped = true;
      callbacks.onDone?.();
      return;
    }

    if (eventName !== "message") return;

    try {
      const parsed = JSON.parse(data) as { text?: unknown };
      if (typeof parsed.text === "string") {
        callbacks.onText(parsed.text);
      }
    } catch {
      throw new Error("Received an invalid response from the chat service.");
    }
  };

  try {
    while (!stopped) {
      const { value, done } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      buffer = buffer.replace(/\r\n/g, "\n");

      let separatorIndex = buffer.indexOf("\n\n");
      while (separatorIndex !== -1) {
        const rawEvent = buffer.slice(0, separatorIndex);
        buffer = buffer.slice(separatorIndex + 2);
        if (rawEvent.trim()) processEvent(rawEvent);
        if (stopped) break;
        separatorIndex = buffer.indexOf("\n\n");
      }
    }

    buffer += decoder.decode();
    buffer = buffer.replace(/\r\n/g, "\n");
    if (!stopped && buffer.trim()) processEvent(buffer);
  } finally {
    if (stopped) {
      await reader.cancel();
    }
    reader.releaseLock();
  }
}

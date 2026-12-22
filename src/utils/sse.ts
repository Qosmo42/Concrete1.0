/**
 * Minimal Server-Sent-Events line parser. Takes the raw byte stream from a
 * fetch() response body and yields one parsed JSON payload per `data: ...`
 * line. Handles multi-line `data:` fields and ignores comments/keep-alives.
 */
export async function* parseSSE(
  body: ReadableStream<Uint8Array>
): AsyncGenerator<{ event?: string; data: string }, void, unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      let sepIndex: number;
      // SSE records are separated by a blank line (\n\n or \r\n\r\n).
      while ((sepIndex = buffer.indexOf('\n\n')) !== -1) {
        const record = buffer.slice(0, sepIndex);
        buffer = buffer.slice(sepIndex + 2);
        const parsed = parseRecord(record);
        if (parsed) yield parsed;
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function parseRecord(record: string): { event?: string; data: string } | null {
  const lines = record.split('\n');
  let event: string | undefined;
  const dataLines: string[] = [];

  for (const rawLine of lines) {
    const line = rawLine.replace(/\r$/, '');
    if (line.startsWith(':')) continue; // comment / keep-alive
    if (line.startsWith('event:')) event = line.slice(6).trim();
    else if (line.startsWith('data:')) dataLines.push(line.slice(5).trimStart());
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

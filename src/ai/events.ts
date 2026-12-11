import { createParser } from "eventsource-parser";

export async function consumeEvents(stream: ReadableStream<Uint8Array>, onData: (data: string) => void) {
  const reader = stream.getReader();
  const decoder = new TextDecoder();
  const parser = createParser({ onEvent: (event) => onData(event.data) });
  let fullText = "";
  let bytes = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 2 * 1024 * 1024) throw new Error("Respons AI terlalu besar.");
      const text = decoder.decode(value, { stream: true });
      fullText += text;
      parser.feed(text);
    }
    const end = decoder.decode();
    fullText += end;
    parser.feed(end + "\n\n");
    return fullText;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

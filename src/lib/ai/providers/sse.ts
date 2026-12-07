export async function* sseDataChunks(
  body: ReadableStream<Uint8Array>,
): AsyncGenerator<string, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let newlineIndex = buffer.indexOf("\n");
      while (newlineIndex !== -1) {
        const line = buffer.slice(0, newlineIndex).replace(/\r$/, "");
        buffer = buffer.slice(newlineIndex + 1);
        if (line.startsWith("data:")) {
          yield line.slice(5).trim();
        }
        newlineIndex = buffer.indexOf("\n");
      }
    }
    const remainder = buffer.replace(/\r$/, "");
    if (remainder.startsWith("data:")) {
      yield remainder.slice(5).trim();
    }
  } finally {
    reader.releaseLock();
  }
}

export const CONNECT_TIMEOUT_MS = 30_000;

export interface ConnectAbort {
  signal?: AbortSignal;
  done(): void;
}

export function connectAbort(signal?: AbortSignal): ConnectAbort {
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(new DOMException("Connect timeout", "TimeoutError")),
    CONNECT_TIMEOUT_MS,
  );
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  return {
    signal: combined,
    done: () => clearTimeout(timer),
  };
}

export class ProviderError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "ProviderError";
    this.code = code;
  }
}

export function mapHttpError(status: number, body: string): ProviderError {
  const detail = body.trim().slice(0, 200);
  if (status === 401 || status === 403) {
    return new ProviderError(
      "provider.invalid-key",
      "The API key was rejected. Check it in the AI settings.",
    );
  }
  if (status === 429) {
    return new ProviderError(
      "provider.rate-limited",
      "The provider is rate limiting requests. Wait a moment and try again.",
    );
  }
  if (status === 400 || status === 404) {
    return new ProviderError(
      "provider.model-or-request",
      `The provider rejected the request (HTTP ${status}). Check the model name and settings.${detail ? ` ${detail}` : ""}`,
    );
  }
  return new ProviderError(
    "provider.http",
    `The provider request failed with HTTP ${status}.${detail ? ` ${detail}` : ""}`,
  );
}

export function mapNetworkError(error: unknown): ProviderError | DOMException {
  if (error instanceof ProviderError) return error;
  if (error instanceof DOMException && error.name === "AbortError") {
    return error;
  }
  return new ProviderError(
    "provider.network",
    "Could not reach the AI provider. Check your connection and settings.",
  );
}

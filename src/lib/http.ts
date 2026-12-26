export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: { status: number; code?: string; retryAfterSeconds?: number }
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

/**
 * Safely fetches an API route and parses JSON without throwing
 * "SyntaxError: Unexpected end of JSON input" when a proxy, timeout,
 * or server error returns an empty body or HTML page.
 */
export async function safeFetchJson<T = Record<string, unknown>>(
  input: RequestInfo | URL,
  init?: RequestInit
): Promise<T> {
  const res = await fetch(input, init);
  const rawText = await res.text();

  let parsed: unknown = null;
  if (rawText.trim().length > 0) {
    try {
      parsed = JSON.parse(rawText);
    } catch {
      if (!res.ok) {
        const snippet = rawText
          .replace(/<[^>]+>/g, " ")
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 180);
        throw new ApiError(
          `Request failed (HTTP ${res.status})${snippet ? `: ${snippet}` : ""}`,
          { status: res.status }
        );
      }
      throw new ApiError(
        `Server returned non-JSON response (HTTP ${res.status}).`,
        { status: res.status }
      );
    }
  }

  if (!res.ok) {
    const obj =
      parsed && typeof parsed === "object"
        ? (parsed as Record<string, unknown>)
        : null;

    const errorMessage =
      obj && typeof obj.error === "string"
        ? obj.error
        : `Request failed with HTTP ${res.status} (${res.statusText || "Server Error"})`;

    const code = obj && typeof obj.code === "string" ? obj.code : undefined;

    let retryAfterSeconds: number | undefined;
    if (obj && typeof obj.retryAfterSeconds === "number") {
      retryAfterSeconds = obj.retryAfterSeconds;
    } else {
      const headerRetry = res.headers.get("retry-after");
      if (headerRetry && /^\d+$/.test(headerRetry.trim())) {
        retryAfterSeconds = Number(headerRetry.trim());
      }
    }

    throw new ApiError(errorMessage, {
      status: res.status,
      code,
      retryAfterSeconds,
    });
  }

  if (parsed === null) {
    return {} as T;
  }

  return parsed as T;
}

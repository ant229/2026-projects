import type { Answered, ErrorCode, Info, Unsupported } from "./types";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let reply: Response;
  let text: string;
  try {
    reply = await fetch(path, init);
    text = await reply.text();
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw new ApiError(
      "unreachable",
      "No answer came back. Check your internet connection, then try again.",
    );
  }
  const body = parseJson(text);
  if (reply.ok && body) return body;
  if (body?.error?.code && body.error.message) {
    throw new ApiError(body.error.code, body.error.message);
  }
  // Something did answer, just not in the agreed shape, so the connection isn't to blame.
  throw new ApiError("internal_error", "The answer couldn't be read. Try it again.");
}

export const getInfo = (signal: AbortSignal) => request<Info>("/api/info", { signal });

export const search = (question: string, signal: AbortSignal) =>
  request<Answered | Unsupported>("/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });

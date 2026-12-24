import type { Answered, ErrorCode, Info, Unsupported } from "./types";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

const unreachable = () =>
  new ApiError("unreachable", "No answer came back. Check your internet connection, then try again.");

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let reply: Response;
  let body;
  try {
    reply = await fetch(path, init);
    body = await reply.json();
  } catch (cause) {
    if (init.signal?.aborted) throw cause;
    throw unreachable();
  }
  if (reply.ok) return body;
  if (body?.error?.code && body.error.message) {
    throw new ApiError(body.error.code, body.error.message);
  }
  throw unreachable();
}

export const getInfo = (signal: AbortSignal) => request<Info>("/api/info", { signal });

export const search = (question: string, signal: AbortSignal) =>
  request<Answered | Unsupported>("/api/search", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ question }),
    signal,
  });

import type { Answered, ErrorCode, Info, Unsupported } from "./types";

export class ApiError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
  ) {
    super(message);
  }
}

// Longer than the 20 seconds the server allows itself, so its own message arrives first.
const TIMEOUT_MS = 25_000;

function parseJson(text: string) {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function request<T>(
  path: string,
  isExpected: (body: Partial<T>) => boolean,
  signal: AbortSignal,
  init?: RequestInit,
): Promise<T> {
  // One controller rather than AbortSignal.any, which Safari only has from 17.4.
  const controller = new AbortController();
  const stop = () => controller.abort();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    stop();
  }, TIMEOUT_MS);
  signal.addEventListener("abort", stop);
  let reply: Response;
  let text: string;
  try {
    reply = await fetch(path, { ...init, signal: controller.signal });
    text = await reply.text();
  } catch (cause) {
    if (signal.aborted) throw cause;
    throw new ApiError(
      "unreachable",
      timedOut
        ? "No answer came back in 25 seconds. Check your internet connection, then try again."
        : "No answer came back. Check your internet connection, then try again.",
    );
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", stop);
  }
  const body = parseJson(text);
  if (reply.ok && body && isExpected(body)) return body;
  if (body?.error?.code && body.error.message) {
    throw new ApiError(body.error.code, body.error.message);
  }
  // Hotel and campus Wi-Fi can answer any address with their own sign-in page.
  if (reply.ok && body === null) {
    throw new ApiError(
      "unreachable",
      "A web page came back instead of an answer. This Wi-Fi may need you to sign in first.",
    );
  }
  // Something did answer, just not in the agreed shape, so the connection isn't to blame.
  throw new ApiError("internal_error", "The answer couldn't be read. Try it again.");
}

export const getInfo = (signal: AbortSignal) =>
  request<Info>("/api/info", (body) => Array.isArray(body.example_questions), signal);

export const search = (question: string, signal: AbortSignal) =>
  request<Answered | Unsupported>(
    "/api/search",
    (body) =>
      (body.status === "answered" && Array.isArray(body.results)) ||
      (body.status === "unsupported" && Array.isArray(body.suggestions)),
    signal,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question }),
    },
  );

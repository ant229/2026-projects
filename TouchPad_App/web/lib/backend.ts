import type { ErrorResponse } from "./types";

// Longer than the backend's own 10 second limit on reading a question.
const TIMEOUT_MS = 20_000;

/** Passes a request to the search API and returns its reply unchanged. */
export async function forward(path: string, init?: RequestInit): Promise<Response> {
  const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";
  try {
    const reply = await fetch(new URL(path, backend), {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return new Response(await reply.text(), {
      status: reply.status,
      headers: { "Content-Type": reply.headers.get("Content-Type") ?? "application/json" },
    });
  } catch (cause) {
    console.error(`Search API did not answer ${path}`, cause);
    const body: ErrorResponse = {
      error: {
        code: "database_unavailable",
        message: "Swim results can't be reached right now. Try again shortly.",
      },
    };
    return Response.json(body, { status: 503 });
  }
}

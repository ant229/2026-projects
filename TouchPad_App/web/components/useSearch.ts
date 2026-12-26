import { useEffect, useRef, useState } from "react";
import { ApiError, search } from "@/lib/api";
import type { Answered, ErrorCode, Unsupported } from "@/lib/types";

const SLOW_MS = 3_000;

export type SearchState =
  | { status: "idle" }
  | { status: "loading"; slow: boolean }
  | Answered
  | Unsupported
  | { status: "failed"; question: string; code: ErrorCode; message: string };

export function useSearch() {
  const [state, setState] = useState<SearchState>({ status: "idle" });
  const running = useRef<AbortController | null>(null);

  useEffect(() => () => running.current?.abort(), []);

  async function run(question: string) {
    running.current?.abort();
    const controller = new AbortController();
    running.current = controller;
    const { signal } = controller;

    setState({ status: "loading", slow: false });
    const slowTimer = setTimeout(() => {
      if (!signal.aborted) setState({ status: "loading", slow: true });
    }, SLOW_MS);

    try {
      const reply = await search(question, signal);
      if (!signal.aborted) setState(reply);
    } catch (error) {
      if (signal.aborted) return;
      if (!(error instanceof ApiError)) throw error;
      setState({ status: "failed", question, code: error.code, message: error.message });
    } finally {
      clearTimeout(slowTimer);
    }
  }

  function cancel() {
    running.current?.abort();
    setState({ status: "idle" });
  }

  return { state, run, cancel };
}

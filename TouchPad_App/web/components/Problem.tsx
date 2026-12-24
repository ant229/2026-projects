import type { ErrorCode } from "@/lib/types";

const TITLES: Record<ErrorCode, string> = {
  invalid_question: "That question can't be searched",
  rate_limited: "Slow down for a minute",
  internal_error: "That search failed",
  database_unavailable: "Swim results are offline",
  unreachable: "Touchpad can't be reached",
};

type Props = { code: ErrorCode; message: string; onRetry: () => void };

export function Problem({ code, message, onRetry }: Props) {
  return (
    <div className="notice" data-kind={code}>
      <div role="alert">
        <h2>{TITLES[code]}</h2>
        <p>{message}</p>
      </div>
      {code !== "invalid_question" && (
        <button type="button" className="retry" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

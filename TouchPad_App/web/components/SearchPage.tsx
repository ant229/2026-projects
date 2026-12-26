"use client";

import { useEffect, useRef, useState } from "react";
import { getInfo } from "@/lib/api";
import { formatDay, questionProblem, swimmers } from "@/lib/format";
import type { Answered, Info } from "@/lib/types";
import { Problem } from "./Problem";
import { Questions } from "./Questions";
import { ResultsTable } from "./ResultsTable";
import { SearchForm } from "./SearchForm";
import { useSearch, type SearchState } from "./useSearch";

export function SearchPage() {
  const [info, setInfo] = useState<Info | "failed" | null>(null);
  const [inputProblem, setInputProblem] = useState<string | null>(null);
  const { state, run, cancel } = useSearch();
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    getInfo(controller.signal)
      .then(setInfo)
      .catch(() => {
        if (!controller.signal.aborted) setInfo("failed");
      });
    return () => controller.abort();
  }, []);

  function ask(text: string) {
    const question = text.trim();
    const problem = questionProblem(question);
    setInputProblem(problem);
    if (problem) {
      inputRef.current?.focus();
      return;
    }
    const input = inputRef.current;
    if (input) {
      input.value = question;
      // The clicked button may be about to disappear, so keyboard focus moves to the box. On a
      // phone that would open the keyboard over the answer, so put it away instead.
      if (window.matchMedia("(pointer: coarse)").matches) input.blur();
      else input.focus();
    }
    window.scrollTo({ top: 0 });
    void run(question);
  }

  const known = info === "failed" ? null : info;
  const source = state.status === "answered" ? state.data_source : known?.data_source;

  return (
    <>
      <header className="pad" data-asked={state.status !== "idle"}>
        <div className="pad-inner">
          <p className="brand">Touchpad</p>
          <h1>Search the men&rsquo;s 200 breaststroke in Virginia</h1>
          <SearchForm
            inputRef={inputRef}
            problem={inputProblem}
            onEdit={() => setInputProblem(null)}
            onSearch={ask}
          />
        </div>
      </header>

      {source === "sample" && (
        <div className="sample">
          <p>
            <strong>This is sample data.</strong> The swimmers, teams and times are invented.
          </p>
        </div>
      )}

      <main>
        <p className="count" role="status">
          {statusText(state, known)}
        </p>
        {state.status === "loading" && state.slow && (
          <button type="button" className="retry" onClick={() => {
              cancel();
              inputRef.current?.focus();
            }}
          >
            Cancel
          </button>
        )}
        {state.status === "loading" && <LoadingRows />}
        {state.status === "answered" && <Answer answer={state} />}
        {state.status === "failed" && (
          <Problem code={state.code} message={state.message} onRetry={() => ask(state.question)} />
        )}
        {state.status === "unsupported" ? (
          <>
            <div className="notice" data-kind="unsupported" role="alert">
              <h2>Touchpad can&rsquo;t answer that one</h2>
              <p>{state.message}</p>
            </div>
            <Questions title="Ask one of these instead" questions={state.suggestions} onPick={ask} />
          </>
        ) : (
          known && (
            <Questions
              title={state.status === "idle" ? "Try one of these" : "Ask something else"}
              questions={known.example_questions}
              onPick={ask}
            />
          )
        )}
        {info === "failed" && state.status === "idle" && (
          <p>The example questions didn&rsquo;t load. You can still type your own above.</p>
        )}
      </main>

      <footer>
        {known && (
          <p>
            {known.scope}. {swimmers(known.swimmer_count)}, {formatDay(known.first_swim_date)} to{" "}
            {formatDay(known.last_swim_date)}.
          </p>
        )}
        <p>Touchpad is a prototype. It is not connected to or endorsed by SwimCloud.</p>
      </footer>
    </>
  );
}

function statusText(state: SearchState, info: Info | null): string {
  if (state.status === "loading") {
    if (state.slow) return "Still searching. Some questions take about 10 seconds.";
    return info ? `Searching ${swimmers(info.swimmer_count)}…` : "Searching…";
  }
  if (state.status !== "answered") return "";
  if (state.total === 0) return "No swimmers match";
  const matched = `${swimmers(state.total)} ${state.total === 1 ? "matches" : "match"}`;
  const shown = state.results.length;
  return shown < state.total ? `${matched}. Showing the first ${shown}.` : matched;
}

function Answer({ answer }: { answer: Answered }) {
  return (
    <>
      <p className="understood">Understood as: {answer.interpretation}</p>
      {answer.total === 0 ? (
        <p className="advice">Try a slower time, a wider range of years, or a shorter name.</p>
      ) : (
        <ResultsTable
          results={answer.results}
          sort={answer.filters.sort}
          caption={answer.interpretation}
        />
      )}
    </>
  );
}

function LoadingRows() {
  return (
    <div className="loading-rows" aria-hidden="true">
      {["a", "b", "c", "d", "e"].map((row) => (
        <div key={row} />
      ))}
    </div>
  );
}

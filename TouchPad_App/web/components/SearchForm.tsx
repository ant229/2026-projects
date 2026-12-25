import { useSyncExternalStore, type RefObject } from "react";

const neverChanges = () => () => {};

type Props = {
  inputRef: RefObject<HTMLInputElement | null>;
  problem: string | null;
  onEdit: () => void;
  onSearch: (question: string) => void;
};

export function SearchForm({ inputRef, problem, onEdit, onSearch }: Props) {
  // Until the page's script is running, a search would only reload the page.
  const ready = useSyncExternalStore(neverChanges, () => true, () => false);

  return (
    <form
      className="ask"
      role="search"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSearch(inputRef.current?.value ?? "");
      }}
    >
      <label htmlFor="question">Ask about swim times</label>
      <div className="ask-bar">
        <input
          ref={inputRef}
          id="question"
          type="text"
          enterKeyHint="search"
          autoComplete="off"
          placeholder="Class of 2027 under 2:05"
          aria-invalid={problem !== null}
          aria-describedby={problem ? "question-problem" : undefined}
          onChange={onEdit}
        />
        <button type="submit" disabled={!ready}>
          Search
        </button>
      </div>
      {problem && (
        <p id="question-problem" className="ask-problem" role="alert">
          {problem}
        </p>
      )}
    </form>
  );
}

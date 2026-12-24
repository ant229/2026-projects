import type { ReactNode } from "react";
import { formatDay, formatDrop } from "@/lib/format";
import type { Sort, SwimResult } from "@/lib/types";

const COLUMNS = [
  { key: "rank", label: "Rank" },
  { key: "swimmer", label: "Swimmer" },
  { key: "grad", label: "Grad year" },
  { key: "team", label: "Team" },
  { key: "time", label: "Time", sort: "fastest", direction: "ascending" },
  { key: "drop", label: "Time drop", sort: "biggest_drop", direction: "descending" },
  { key: "meet", label: "Meet" },
  { key: "date", label: "Date", sort: "most_recent", direction: "descending" },
] as const;

type Props = { results: SwimResult[]; sort: Sort; caption: string };

// Phones lay each row out as a block, which makes some browsers forget it is a table.
// The explicit roles keep it one for screen readers.
export function ResultsTable({ results, sort, caption }: Props) {
  return (
    <table className="results" role="table" data-sort={sort}>
      <caption className="visually-hidden">{caption}</caption>
      <thead role="rowgroup">
        <tr role="row">
          {COLUMNS.map((column) => (
            <th
              key={column.key}
              role="columnheader"
              scope="col"
              className={column.key}
              aria-sort={"sort" in column && column.sort === sort ? column.direction : undefined}
            >
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody role="rowgroup">
        {results.map((result) => (
          <ResultRow key={result.result_id} result={result} />
        ))}
      </tbody>
    </table>
  );
}

function ResultRow({ result }: { result: SwimResult }) {
  const { swimmer, team, meet } = result;
  return (
    <tr role="row">
      <Cell name="rank">{result.rank}</Cell>
      <Cell name="swimmer">
        <MaybeLink url={swimmer.url}>{swimmer.name}</MaybeLink>
      </Cell>
      <Cell name="grad">{swimmer.grad_year ?? <Missing>Year not listed</Missing>}</Cell>
      <Cell name="team">{team?.name ?? <Missing>No team listed</Missing>}</Cell>
      <Cell name="time">{result.time_display}</Cell>
      <Cell name="drop">
        {result.drop_seconds === null ? (
          <Missing>No seed time</Missing>
        ) : (
          formatDrop(result.drop_seconds)
        )}
      </Cell>
      <Cell name="meet">
        <MaybeLink url={meet.url}>{meet.name}</MaybeLink>
      </Cell>
      <Cell name="date">
        <time dateTime={result.swim_date}>{formatDay(result.swim_date)}</time>
      </Cell>
    </tr>
  );
}

function Cell({ name, children }: { name: string; children: ReactNode }) {
  return (
    <td role="cell" className={name}>
      {children}
    </td>
  );
}

function Missing({ children }: { children: ReactNode }) {
  return <span className="missing">{children}</span>;
}

function MaybeLink({ url, children }: { url: string | null; children: ReactNode }) {
  return url ? <a href={url}>{children}</a> : children;
}

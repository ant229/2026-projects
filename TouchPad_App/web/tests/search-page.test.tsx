import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { SearchPage } from "@/components/SearchPage";
import databaseUnavailable from "../../contract/examples/error_database_unavailable.json";
import internal from "../../contract/examples/error_internal.json";
import invalidQuestion from "../../contract/examples/error_invalid_question.json";
import rateLimited from "../../contract/examples/error_rate_limited.json";
import info from "../../contract/examples/info.json";
import answered from "../../contract/examples/search_answered.json";
import biggestDrop from "../../contract/examples/search_biggest_drop.json";
import empty from "../../contract/examples/search_empty.json";
import unsupported from "../../contract/examples/search_unsupported.json";

type Reply = () => Promise<Response>;
const json = (body: unknown, status = 200): Reply => async () => Response.json(body, { status });

let infoReply: Reply;
let searchReply: Reply;
let asked: string[];

beforeEach(() => {
  infoReply = json(info);
  asked = [];
  vi.stubGlobal("fetch", (path: string, init: RequestInit) => {
    if (path === "/api/info") return infoReply();
    asked.push(JSON.parse(init.body as string).question);
    return searchReply();
  });
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  vi.stubGlobal("scrollTo", () => {});
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const box = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Ask about swim times" });

async function ask(question: string) {
  render(<SearchPage />);
  await userEvent.type(box(), `${question}{Enter}`);
}

test("shows the swims, how the question was read, and the full count", async () => {
  searchReply = json(answered);
  await ask(answered.question);

  const table = await screen.findByRole("table");
  const headers = within(table).getAllByRole("columnheader").map((cell) => cell.textContent);
  expect(headers).toEqual([
    "Rank", "Swimmer", "Grad year", "Team", "Time", "Time drop", "Meet", "Date",
  ]);
  const rows = within(table).getAllByRole("row");
  expect(rows).toHaveLength(answered.results.length + 1);
  const cells = within(rows[1]).getAllByRole("cell").map((cell) => cell.textContent);
  expect(cells).toEqual([
    "1", "Seán O'Dunleavy", "2027", "Shenandoah Stingrays", "1:57.42", "1.63 s faster",
    "2026 Sample Holiday Invitational", "Dec 12, 2026",
  ]);
  expect(screen.getByRole("status").textContent).toBe("12 swimmers match. Showing the first 10.");
  expect(screen.getByText(/Class of 2027, fastest first/, { selector: "p" })).toBeTruthy();
});

test("missing details are named, and a slower swim is not shown as a drop", async () => {
  const [first] = answered.results;
  const swimmer = { ...first.swimmer, grad_year: null };
  searchReply = json({
    ...answered,
    results: [
      { ...first, swimmer, team: null, drop_seconds: null },
      { ...first, result_id: 2, drop_seconds: -0.7 },
      { ...first, result_id: 3, drop_seconds: 0 },
    ],
  });
  await ask("anything");

  const [, bare, slower, same] = await screen.findAllByRole("row");
  expect(within(bare).getByText("Year not listed")).toBeTruthy();
  expect(within(bare).getByText("No team listed")).toBeTruthy();
  expect(within(bare).getByText("No seed time")).toBeTruthy();
  expect(within(slower).getByText("0.70 s slower")).toBeTruthy();
  expect(within(same).getByText("No change")).toBeTruthy();
});

test("marks the column the results are sorted by", async () => {
  searchReply = json(biggestDrop);
  await ask(biggestDrop.question);
  const header = await screen.findByRole("columnheader", { name: "Time drop" });
  expect(header.getAttribute("aria-sort")).toBe("descending");
});

test("no results says so and what to try", async () => {
  searchReply = json(empty);
  await ask(empty.question);
  expect(await screen.findByText("No swimmers match")).toBe(screen.getByRole("status"));
  expect(screen.getByText(/Try a slower time/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

test("an unsupported question explains why and offers ones that run", async () => {
  searchReply = json(unsupported);
  await ask(unsupported.question);
  expect((await screen.findByRole("alert")).textContent).toContain(unsupported.message);

  searchReply = json(answered);
  await userEvent.click(screen.getByRole("button", { name: unsupported.suggestions[0] }));
  expect(await screen.findByRole("table")).toBeTruthy();
  expect(asked.at(-1)).toBe(unsupported.suggestions[0]);
  expect(box().value).toBe(unsupported.suggestions[0]);
  expect(document.activeElement).toBe(box());
});

test.each([
  [422, invalidQuestion, false],
  [429, rateLimited, true],
  [500, internal, true],
  [503, databaseUnavailable, true],
])("error %i shows its message and keeps the question", async (status, body, canRetry) => {
  searchReply = json(body, status);
  await ask("fastest otters");
  expect((await screen.findByRole("alert")).textContent).toContain(body.error.message);
  expect(box().value).toBe("fastest otters");
  expect(screen.queryByRole("button", { name: "Try again" }) !== null).toBe(canRetry);
});

test("a lost connection can be retried", async () => {
  searchReply = async () => {
    throw new TypeError("Failed to fetch");
  };
  await ask("fastest otters");
  expect((await screen.findByRole("alert")).textContent).toContain("internet connection");

  searchReply = json(answered);
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("table")).toBeTruthy();
  expect(asked).toEqual(["fastest otters", "fastest otters"]);
});

test("a reply that isn't in the agreed shape doesn't blame the visitor's connection", async () => {
  searchReply = async () => new Response("Internal Server Error", { status: 500 });
  await ask("fastest otters");
  const alert = await screen.findByRole("alert");
  expect(alert.textContent).toContain("That search failed");
  expect(alert.textContent).not.toContain("internet");
});

test("a Wi-Fi sign-in page is a connection problem", async () => {
  searchReply = async () => new Response("<html>Welcome, guest</html>");
  await ask("fastest otters");
  expect((await screen.findByRole("alert")).textContent).toContain("need you to sign in");
});

test("JSON in some other shape is an error, not a crash", async () => {
  searchReply = json({ hello: "world" });
  infoReply = json([]);
  await ask("fastest otters");
  expect((await screen.findByRole("alert")).textContent).toContain("That search failed");
});

test("a slow search says so, can be cancelled, and ignores the late answer", async () => {
  let finish = (_: Response) => {};
  searchReply = () => new Promise((resolve) => (finish = resolve));
  await ask("slow");
  await userEvent.click(await screen.findByRole("button", { name: "Cancel" }, { timeout: 4000 }));
  finish(Response.json(answered));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.queryByRole("table")).toBeNull();
  expect(screen.getByRole("status").textContent).toBe("");
  expect(box().value).toBe("slow");
  expect(document.activeElement).toBe(box());
});

test("an empty or overlong question is caught before it is sent", async () => {
  await ask("   ");
  expect(screen.getByRole("alert").textContent).toContain("Type a question first");
  await userEvent.clear(box());
  await userEvent.click(box());
  await userEvent.paste("a".repeat(301));
  await userEvent.keyboard("{Enter}");
  expect(screen.getByRole("alert").textContent).toContain("301 characters");
  expect(asked).toEqual([]);
});

test("a newer search replaces one still running", async () => {
  let finishFirst = (_: Response) => {};
  searchReply = () => new Promise((resolve) => (finishFirst = resolve));
  await ask("first");
  expect(screen.getByRole("status").textContent).toContain("Searching");

  searchReply = json(answered);
  await userEvent.click(await screen.findByRole("button", { name: info.example_questions[0] }));
  await screen.findByRole("table");
  finishFirst(Response.json(empty));
  await new Promise((resolve) => setTimeout(resolve, 20));
  expect(screen.getByRole("table")).toBeTruthy();
});

test("says the swimmers are invented only when the data is a sample", async () => {
  render(<SearchPage />);
  expect((await screen.findByText(/sample data/)).parentElement?.textContent).toContain("invented");
  cleanup();

  infoReply = json({ ...info, data_source: "swimcloud_api" });
  render(<SearchPage />);
  await screen.findByRole("button", { name: info.example_questions[0] });
  expect(screen.queryByText(/sample data/)).toBeNull();
});

test("still searches when the example questions can't load", async () => {
  infoReply = json(databaseUnavailable, 503);
  searchReply = json(answered);
  render(<SearchPage />);
  expect(await screen.findByText(/example questions didn.t load/)).toBeTruthy();
  await userEvent.type(box(), "fastest{Enter}");
  expect(await screen.findByRole("table")).toBeTruthy();
  expect(screen.getByText(/sample data/)).toBeTruthy();
});

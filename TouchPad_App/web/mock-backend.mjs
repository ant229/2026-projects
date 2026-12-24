// A stand-in search API that replies with the files in contract/examples, so the page can be
// built with no database or Python. Ask an example question, or an error code such as
// "rate_limited", to see that state. Ask "slow" to see the longer loading message.
import { readdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";

const folder = new URL("../contract/examples/", import.meta.url);
const examples = Object.fromEntries(
  readdirSync(folder).map((file) => [file, JSON.parse(readFileSync(new URL(file, folder), "utf8"))]),
);
const answers = new Map(
  Object.values(examples)
    .filter((example) => example.question)
    .map((example) => [example.question, example]),
);
const errorStatus = {
  invalid_question: 422,
  rate_limited: 429,
  internal_error: 500,
  database_unavailable: 503,
};
const errors = new Map(
  Object.values(examples)
    .filter((example) => example.error)
    .map((example) => [example.error.code, example]),
);

function answer(question) {
  if (errors.has(question)) return [errorStatus[question], errors.get(question)];
  if (answers.has(question)) return [200, answers.get(question)];
  const message = "This stand-in only answers the questions in contract/examples.";
  const suggestions = [...answers.keys()].slice(0, 3);
  return [200, { status: "unsupported", question, reason: "not_understood", message, suggestions }];
}

const server = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  const reply = (status, json) => {
    response.writeHead(status, { "Content-Type": "application/json" });
    response.end(JSON.stringify(json));
  };
  if (request.url === "/api/info") return reply(200, examples["info.json"]);
  let question;
  try {
    ({ question } = JSON.parse(body));
  } catch {
    question = "invalid_question";
  }
  setTimeout(() => reply(...answer(question)), question === "slow" ? 6_000 : 300);
});

server.listen(8000, "127.0.0.1", () => console.log("Stand-in search API on http://127.0.0.1:8000"));

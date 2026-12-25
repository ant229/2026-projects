// @vitest-environment node
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, test, vi } from "vitest";
import { POST } from "@/app/api/search/route";

const post = () =>
  POST(new Request("http://page/api/search", { method: "POST", body: '{"question":"é"}' }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

test("passes the question and the reply through unchanged", async () => {
  const server = createServer(async (request, response) => {
    let body = "";
    for await (const chunk of request) body += chunk;
    response.writeHead(429, { "Content-Type": "application/json" });
    response.end(JSON.stringify({ path: request.url, body }));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  vi.stubEnv("BACKEND_URL", `http://127.0.0.1:${(server.address() as AddressInfo).port}`);

  const reply = await post();
  expect(reply.status).toBe(429);
  expect(await reply.json()).toEqual({ path: "/api/search", body: '{"question":"é"}' });
  server.close();
});

test("a backend that is not running becomes the agreed 503 error", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("BACKEND_URL", "http://127.0.0.1:1");
  const reply = await post();
  expect(reply.status).toBe(503);
  expect((await reply.json()).error.code).toBe("database_unavailable");
});

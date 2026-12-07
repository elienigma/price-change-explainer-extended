import { createServer } from "node:http";
import { once } from "node:events";
export async function fakeProvider(t) {
  const server = createServer((req, res) => {
    if (req.headers.authorization !== "Bearer fixture") {
      res.writeHead(401);
      res.end();
      return;
    }
    if (
      req.headers.authorization === "Bearer fixture" &&
      process.env.SIMULATE_OUTAGE === "yes"
    ) {
      res.writeHead(503);
      res.end();
      return;
    }
    res.setHeader("Content-Type", "application/json");
    res.end(
      JSON.stringify({
        choices: [{ message: { content: '{"1":"Materials"}' } }],
        usage: { prompt_tokens: 50, completion_tokens: 5 },
      }),
    );
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  return "http://127.0.0.1:" + server.address().port;
}

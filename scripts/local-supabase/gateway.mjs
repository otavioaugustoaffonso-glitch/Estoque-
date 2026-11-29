// Gateway mínimo que imita a URL única do Supabase:
//   /auth/v1/*  -> Supabase Auth (GoTrue)
//   /rest/v1/*  -> PostgREST
import http from "node:http";
const PORT = Number(process.env.LOCAL_GATEWAY_PORT ?? 54321);
const routes = [
  ["/auth/v1", 9999],
  ["/rest/v1", 3001],
];
http
  .createServer((req, res) => {
    const route = routes.find(([p]) => req.url.startsWith(p));
    if (!route) { res.writeHead(404).end("not found"); return; }
    const [prefix, port] = route;
    const headers = { ...req.headers, host: `localhost:${port}` };
    const up = http.request(
      { host: "127.0.0.1", port, method: req.method, path: req.url.slice(prefix.length) || "/", headers },
      (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); },
    );
    up.on("error", (e) => { res.writeHead(502).end(String(e)); });
    req.pipe(up);
  })
  .listen(PORT, () => console.log(`gateway em http://localhost:${PORT}`));

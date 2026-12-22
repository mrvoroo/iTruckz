// وسيط بسيط قدام الموقع في الاختبارات بس.
//   node e2e/proxy.mjs 3100 3200 : Safari ما يقبلش كوكي secure على http، والموقع الحقيقي https، فبنشيل العلامة من غير ما نغيّر الموقع.
//   lose(body) : السيرفر ياخد الطلب ويرد، والجوال ما يوصلوش الرد (قطع حقيقي في الشبكة، بيعدّي على الـ service worker كمان).
import { createServer, request } from "node:http";
import { pathToFileURL } from "node:url";

export function proxy(from, to, { lose = () => false } = {}) {
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), lost = lose(body.toString());
    const up = request({ port: to, host: "127.0.0.1", method: req.method, path: req.url, headers: req.headers }, (r) => {
      if (lost) { r.resume(); r.on("end", () => req.socket.destroy()); return; }
      const headers = { ...r.headers };
      if (headers["set-cookie"]) headers["set-cookie"] = headers["set-cookie"].map((c) => c.replace(/;\s*secure/i, ""));
      res.writeHead(r.statusCode, headers);
      r.pipe(res);
    });
    up.on("error", () => res.destroy());
    res.on("close", () => up.destroy());
    up.end(body);
  });
  return new Promise((ready) => server.listen(from, () => ready(server)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await proxy(...process.argv.slice(2).map(Number));

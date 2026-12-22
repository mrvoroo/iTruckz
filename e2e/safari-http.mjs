// Safari ما يقبلش كوكي secure على http، والموقع الحقيقي https. الوسيط ده بيشيل العلامة في الاختبار بس، من غير ما نغيّر الموقع.
import { createServer, request } from "node:http";
const [from, to] = process.argv.slice(2).map(Number);
createServer((req, res) => {
  const up = request({ port: to, host: "127.0.0.1", method: req.method, path: req.url, headers: req.headers }, (r) => {
    const headers = { ...r.headers };
    if (headers["set-cookie"]) headers["set-cookie"] = headers["set-cookie"].map((c) => c.replace(/;\s*secure/i, ""));
    res.writeHead(r.statusCode, headers);
    r.pipe(res);
  });
  up.on("error", () => res.destroy());
  res.on("close", () => up.destroy());
  req.pipe(up);
}).listen(from);

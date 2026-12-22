// iTruckz service worker: يخلي شاشة الطلب تفتح بدون نت.
// - ملفات البناء والأيقونات: من الجهاز الأول (اسمها بيتغير مع كل نسخة)
// - شاشة الطلب: من النت الأول، ولو مفيش نت من آخر نسخة اتحفظت
// - أي صفحة تانية بدون نت: صفحة «ما فيه نت»
// الطلبات نفسها بتتحفظ في IndexedDB (src/lib/offline) مش هنا.
const VERSION = "v1";
const STATIC = `itz-static-${VERSION}`;
const PAGES = `itz-pages-${VERSION}`;
const OFFLINE_URL = "/offline.html";
const NETWORK_TIMEOUT = 6000;

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(PAGES).then((c) => c.add(new Request(OFFLINE_URL, { cache: "reload" }))));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith("itz-") && k !== STATIC && k !== PAGES).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

// الخروج: نمسح الصفحات المحفوظة (فيها بيانات الموظف)
self.addEventListener("message", (event) => {
  if (event.data === "clear-pages") event.waitUntil(caches.delete(PAGES).then(() => caches.open(PAGES)).then((c) => c.add(OFFLINE_URL)));
});

// شاشة الطلب: /t/slug/order على روابط التجربة، أو /order على رابط العربة
const isOrderPage = (url) => /^\/(?:t\/[a-z0-9-]+\/)?order\/?$/.test(url.pathname);
const isStatic = (url) => url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/");

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (isStatic(url)) {
    event.respondWith(cacheFirst(req));
  } else if (req.mode === "navigate") {
    event.respondWith(page(req, url));
  }
});

async function cacheFirst(req) {
  const cache = await caches.open(STATIC);
  const hit = await cache.match(req);
  if (hit) return hit;
  const res = await fetch(req);
  if (res.ok) cache.put(req, res.clone());
  return res;
}

async function page(req, url) {
  const save = isOrderPage(url);
  const key = url.origin + url.pathname; // من غير ?query
  try {
    const res = await withTimeout(fetch(req), NETWORK_TIMEOUT);
    if (res.status >= 502 && res.status <= 504) throw new Error("server down"); // السيرفر واقع والبوابة هي اللي ردت: زي النت المقطوع
    if (save && res.ok && res.status === 200 && !res.redirected && res.type === "basic") {
      const cache = await caches.open(PAGES);
      await cache.put(key, res.clone());
    }
    return res;
  } catch {
    const cache = await caches.open(PAGES);
    return (save && (await cache.match(key))) || (await cache.match(OFFLINE_URL)) || Response.error();
  }
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

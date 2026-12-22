import { defineConfig, devices } from "@playwright/test";

// العادي: Chromium بمقاس وسلوك الجهاز. E2E_SAFARI=1: نفس الرحلات على WebKit (محرك Safari، مش الآيفون نفسه: ده في البروفة S10)
const phone = (name) => ({ ...devices[name], browserName: "chromium", locale: "ar-SA", timezoneId: "Asia/Riyadh" });

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.mjs",
  outputDir: "/tmp/itruckz-e2e/results",
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  workers: process.env.CI ? 2 : 3,
  retries: 0, // اختبار بينجح أحياناً = خطأ يتصلح، مش يتعاد
  forbidOnly: !!process.env.CI,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3100", screenshot: "only-on-failure", actionTimeout: 10_000 },
  projects: process.env.E2E_SAFARI
    ? [{ name: "safari", use: { ...phone("iPhone 13"), browserName: "webkit" } }]
    : [{ name: "pixel", use: phone("Pixel 7") }, { name: "iphone", use: phone("iPhone 13") }],
  webServer: { command: process.env.E2E_SAFARI ? "node e2e/safari-http.mjs 3100 3200 & npx next start -p 3200" : "npx next start -p 3100", cwd: "..", url: "http://localhost:3100/login", reuseExistingServer: false, timeout: 60_000 },
});

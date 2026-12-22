import assert from "node:assert/strict";
import { test } from "node:test";
import { clientIp, ipBucket } from "./client-ip.ts";

test("المستخدم ما يقدر يزوّر عنوانه بأي هيدر", () => {
  const forged = { "x-forwarded-for": "9.9.9.9", forwarded: "for=9.9.9.9", "cf-connecting-ip": "9.9.9.9", "true-client-ip": "9.9.9.9", "x-client-ip": "9.9.9.9", "x-envoy-external-address": "9.9.9.9" };
  assert.equal(clientIp(new Headers({ ...forged, "x-real-ip": "1.2.3.4" }), true), "1.2.3.4");
  assert.equal(clientIp(new Headers(forged), true), null);
  // لو قيمتين وصلوا مع بعض، ما نختارش واحدة منهم
  const twice = new Headers({ "x-real-ip": "9.9.9.9" });
  twice.append("x-real-ip", "1.2.3.4");
  assert.equal(clientIp(twice, true), null);
  assert.equal(clientIp(new Headers({ "x-real-ip": "مش عنوان".length + "x" }), true), null);
});

test("بره Railway الهيدر نفسه مش موثوق", () => {
  assert.equal(clientIp(new Headers({ "x-real-ip": "1.2.3.4" }), false), null);
});

test("IPv6 بيتحسب على الشبكة", () => {
  assert.equal(ipBucket("2001:db8:1:2:aaaa::1"), "2001:db8:1:2::/64");
  assert.equal(ipBucket("2001:0db8:0001:0002:ffff:1:2:3"), "2001:db8:1:2::/64");
  assert.equal(ipBucket("2001:db8::1"), "2001:db8:0:0::/64");
  assert.equal(ipBucket("::ffff:1.2.3.4"), "1.2.3.4");
  assert.notEqual(ipBucket("2001:db8:1:3::1"), ipBucket("2001:db8:1:2::1"));
});

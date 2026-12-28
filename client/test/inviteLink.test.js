import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteUrl, readInvite, shareInvite, withoutInvite } from "../public/js/ride/inviteLink.js";

const URL_1 = "https://ride.example/?ride=col&invite=ABC234";

test("an invite link carries the server, the route and the code", () => {
  assert.equal(inviteUrl({ href: "https://ride.example/", routeId: "col", code: "ABC234" }), URL_1);
});

test("an invite link leaves out the rest of the inviter's address", () => {
  assert.equal(inviteUrl({ href: "https://ride.example/?stats&ride=old#x", routeId: "col", code: "ABC234" }), URL_1);
});

test("opening an invite link gives its route and code", () => {
  assert.deepEqual(readInvite("?ride=col&invite=abc234"), { routeId: "col", code: "ABC234" });
});

for (const search of ["", "?ride=col", "?invite=ABC234", "?ride=col&invite=%3Cb%3E"]) {
  test(`"${search}" is no invite`, () => assert.equal(readInvite(search), null));
}

test("a used invite leaves the address and the rest stays", () => {
  assert.equal(withoutInvite("https://ride.example/?ride=col&invite=ABC234&lang=de"), "https://ride.example/?lang=de");
});

const failing = (name) => async () => {
  throw Object.assign(new Error(name), { name });
};

test("a phone opens its share sheet", async () => {
  const shared = [];
  const navigator = { share: async (data) => shared.push(data) };
  assert.equal(await shareInvite(URL_1, { navigator, touch: true, title: "Ride with me" }), "shared");
  assert.deepEqual(shared, [{ title: "Ride with me", url: URL_1 }]);
});

test("a computer copies the link", async () => {
  const copied = [];
  const navigator = { share: failing("NotAllowedError"), clipboard: { writeText: async (text) => copied.push(text) } };
  assert.equal(await shareInvite(URL_1, { navigator, touch: false, title: "" }), "copied");
  assert.deepEqual(copied, [URL_1]);
});

test("a share sheet that doesn't open falls back to copying", async () => {
  const navigator = { share: failing("NotAllowedError"), clipboard: { writeText: async () => {} } };
  assert.equal(await shareInvite(URL_1, { navigator, touch: true, title: "" }), "copied");
});

test("closing the share sheet doesn't touch the clipboard", async () => {
  const navigator = { share: failing("AbortError"), clipboard: { writeText: () => assert.fail("copied") } };
  assert.equal(await shareInvite(URL_1, { navigator, touch: true, title: "" }), "shown");
});

test("without a clipboard the link is only shown", async () => {
  assert.equal(await shareInvite(URL_1, { navigator: {}, touch: false, title: "" }), "shown");
});

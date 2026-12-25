import assert from "node:assert/strict";
import test from "node:test";

const routePolicy = await import("../../src/app/lib/route-policy.ts");

test("classifies login, invite, and reset-PIN URLs as public routes", () => {
  assert.equal(routePolicy.isPublicPath("/login"), true);
  assert.equal(routePolicy.isPublicPath("/login/forgot-password"), true);
  // Old portal URLs stay public so their redirect to /login runs without a session.
  assert.equal(routePolicy.isPublicPath("/login/select"), true);
  assert.equal(routePolicy.isPublicPath("/login/admin"), true);
  assert.equal(routePolicy.isPublicPath("/accept-invite/dev-token"), true);
  assert.equal(routePolicy.isPublicPath("/reset-password/dev-token"), true);
  assert.equal(routePolicy.isPublicPath("/reset-password/dev-token?x=1"), true);
});

test("does not classify path substrings as public routes", () => {
  assert.equal(routePolicy.isPublicPath("/catalog-login"), false);
  assert.equal(routePolicy.isPublicPath("/accept-invitee/dev-token"), false);
  assert.equal(routePolicy.isPublicPath("/reset-passwords/dev-token"), false);
});

test("classifies POS as fullscreen and regular dashboard pages as app shell", () => {
  assert.equal(routePolicy.getShellMode("/kasir"), "fullscreen");
  assert.equal(routePolicy.getShellMode("/kasir/refund"), "fullscreen");
  assert.equal(routePolicy.getShellMode("/inventaris"), "app");
  assert.equal(routePolicy.getShellMode("/reset-password/dev-token"), "public");
});

test("skips auth hydration and unauthorized redirects on public routes", () => {
  assert.equal(routePolicy.shouldHydrateAuth("/login"), false);
  assert.equal(routePolicy.shouldHydrateAuth("/login/select"), false);
  assert.equal(routePolicy.shouldHydrateAuth("/accept-invite/dev-token"), false);
  assert.equal(routePolicy.shouldHydrateAuth("/reset-password/dev-token"), false);
  assert.equal(routePolicy.shouldHandleUnauthorizedRedirect("/accept-invite/dev-token"), false);
  assert.equal(routePolicy.shouldHandleUnauthorizedRedirect("/reset-password/dev-token"), false);
});

test("keeps auth hydration and unauthorized redirects on protected routes", () => {
  assert.equal(routePolicy.shouldHydrateAuth("/"), true);
  assert.equal(routePolicy.shouldHydrateAuth("/kasir"), true);
  assert.equal(routePolicy.shouldHandleUnauthorizedRedirect("/inventaris"), true);
});

test("R9 /profil is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/profil"), false);
  assert.equal(routePolicy.getShellMode("/profil"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/profil"), true);
  assert.equal(routePolicy.shouldHandleUnauthorizedRedirect("/profil"), true);
  assert.equal(routePolicy.matchesRoutePrefix("/profil", "/profil"), true);
  assert.equal(routePolicy.matchesRoutePrefix("/profile", "/profil"), false);
});

test("T2-24 /cabang is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/cabang"), false);
  assert.equal(routePolicy.getShellMode("/cabang"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/cabang"), true);
});

test("T3-03 /pergerakan-stok/opname is a signed-in page inside the app shell, under Pergerakan stok", () => {
  assert.equal(routePolicy.isPublicPath("/pergerakan-stok/opname"), false);
  assert.equal(routePolicy.getShellMode("/pergerakan-stok/opname"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/pergerakan-stok/opname"), true);
  assert.equal(routePolicy.matchesRoutePrefix("/pergerakan-stok/opname", "/pergerakan-stok"), true);
});

test("T3-05 /inventaris/impor is a signed-in page inside the app shell, under Inventaris", () => {
  assert.equal(routePolicy.isPublicPath("/inventaris/impor"), false);
  assert.equal(routePolicy.getShellMode("/inventaris/impor"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/inventaris/impor"), true);
  assert.equal(routePolicy.matchesRoutePrefix("/inventaris/impor", "/inventaris"), true);
});

test("T4-01 /inventaris/layanan is a signed-in page inside the app shell, under Inventaris", () => {
  assert.equal(routePolicy.isPublicPath("/inventaris/layanan"), false);
  assert.equal(routePolicy.getShellMode("/inventaris/layanan"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/inventaris/layanan"), true);
  assert.equal(routePolicy.matchesRoutePrefix("/inventaris/layanan", "/inventaris"), true);
});

test("T6-01 /saran-restok is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/saran-restok"), false);
  assert.equal(routePolicy.getShellMode("/saran-restok"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/saran-restok"), true);
});

test("T4-05 /promo is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/promo"), false);
  assert.equal(routePolicy.getShellMode("/promo"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/promo"), true);
});

test("T4-02 /antrian is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/antrian"), false);
  assert.equal(routePolicy.getShellMode("/antrian"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/antrian"), true);
});

test("T11-06 /katalog is a signed-in page inside the app shell", () => {
  assert.equal(routePolicy.isPublicPath("/katalog"), false);
  assert.equal(routePolicy.getShellMode("/katalog"), "app");
  assert.equal(routePolicy.shouldHydrateAuth("/katalog"), true);
});

test("R3 one sign-in page: /login", () => {
  assert.equal(routePolicy.LOGIN_PATH, "/login");
});

test("R3 old portal URLs are listed once, for the next.config 308 redirects", () => {
  // The redirects themselves live in next.config.mjs (checked against this
  // list in tests/ui/r3-sign-in.test.mjs); there are no pages for them.
  assert.deepEqual(
    [...routePolicy.LEGACY_LOGIN_SEGMENTS].sort(),
    ["admin", "cashier", "inventory_manager", "owner", "select"],
  );
  assert.equal(routePolicy.LEGACY_LOGIN_SEGMENTS.includes("forgot-password"), false);
  assert.equal("legacyLoginRedirect" in routePolicy, false, "no page-level redirect helper left");
});

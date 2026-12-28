import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

import { QueryClient, QueryObserver } from "@tanstack/react-query";

// Keluar dari akun, atau sesi habis: data akun lama hilang dari perangkat dan
// layar kembali ke halaman masuk. Dulu pemantau "siapa yang masuk" ikut
// terhapus lalu mengambil ulang tanpa henti, jadi layar macet.

const { ME_QUERY_KEY, OPNAME_STORAGE_KEY, dropAccountData, dropCountSheet, endSession } = await import("../../src/app/lib/end-session.ts");

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

test("keluar membuang data akun lama dan mencatat tidak ada yang masuk", () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: "kasir" });
  client.setQueryData(["shift", "current"], { id: "shift-1" });
  client.setQueryData(["auth", "mirror"], { target_role: "cashier" });

  endSession(client);

  assert.equal(client.getQueryData(ME_QUERY_KEY), null);
  assert.equal(client.getQueryData(["shift", "current"]), undefined);
  assert.equal(client.getQueryData(["auth", "mirror"]), undefined);
});

test("akun baru tidak pernah menerima data akun sebelumnya, lewat jalan apa pun sesinya berakhir", () => {
  const client = new QueryClient();
  client.setQueryData(ME_QUERY_KEY, { id: "ayu" });
  client.setQueryData(["profil", "me"], { email: "ayu@example.com" });

  dropAccountData(client);

  assert.equal(client.getQueryData(["profil", "me"]), undefined);
  assert.deepEqual(client.getQueryData(ME_QUERY_KEY), { id: "ayu" }, "yang memanggil yang menggantinya");

  const context = read("src/app/context/AuthContext.tsx");
  const store = context.slice(context.indexOf("const storeSignedInUser"), context.indexOf("const login = useCallback"));
  assert.match(store, /dropAccountData\(queryClient\);\s+if \(profileCacheAction/, "dibuang sebelum akun baru dicatat");
  assert.match(context, /err\.status === 401\) \{[^}]*dropAccountData\(queryClient\);\s+return null;/);
});

test("lembar hitung stok menunggu orangnya masuk lagi, dan hilang untuk orang lain atau saat keluar", (context) => {
  context.after(() => delete globalThis.sessionStorage);
  const open = () => {
    const kept = new Map([[OPNAME_STORAGE_KEY, JSON.stringify({ userId: "sari", draft: {} })], ["lain", "tetap"]]);
    globalThis.sessionStorage = { getItem: (key) => kept.get(key) ?? null, removeItem: (key) => kept.delete(key) };
    return () => kept.has(OPNAME_STORAGE_KEY) && kept.has("lain");
  };

  let stillOpen = open();
  endSession(new QueryClient());
  assert.equal(stillOpen(), true, "sesi yang habis tidak membuang hasil hitungnya");
  dropCountSheet("sari");
  assert.equal(stillOpen(), true, "orang yang sama masuk lagi");
  dropCountSheet("budi");
  assert.equal(stillOpen(), false, "orang lain masuk di tab ini");

  stillOpen = open();
  dropCountSheet();
  assert.equal(stillOpen(), false, "keluar dari akun");

  globalThis.sessionStorage = { getItem: () => { throw new Error("ditolak"); } };
  assert.doesNotThrow(() => dropCountSheet());

  const auth = read("src/app/context/AuthContext.tsx");
  const part = (from, to) => auth.slice(auth.indexOf(from), auth.indexOf(to, auth.indexOf(from)));
  assert.match(part("const storeSignedInUser", "const login ="), /dropCountSheet\(signedInUser\.id\);/);
  assert.match(auth, /const me = await authClient\.fetchMe\(\);\s+dropCountSheet\(me\.id\);/, "masuk lewat tab lain");
  assert.match(part("const logout =", "const switchView"), /endSession\(queryClient\);\s+dropCountSheet\(\);/);
  assert.match(part("listenToSession(", "// ====="), /endSession\(queryClient\);\s+dropCountSheet\(\);/, "keluar di tab lain");
  assert.match(read("src/app/hooks/useOpname.ts"), /useEffect\(\(\) => \{\s+if \(!userId\) return;/, "halaman yang masih terpasang tidak menyimpannya lagi");
});

test("pemantau sesi yang masih terpasang tidak mengambil ulang setelah keluar", async () => {
  const client = new QueryClient();
  let calls = 0;
  const observer = new QueryObserver(client, {
    queryKey: ME_QUERY_KEY,
    queryFn: async () => {
      calls += 1;
      return { id: "kasir" };
    },
    staleTime: 60_000,
  });
  const stop = observer.subscribe(() => {});
  await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(calls, 1);

  endSession(client);
  endSession(client);
  observer.setOptions(observer.options);
  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.equal(calls, 1);
  assert.equal(observer.getCurrentResult().data, null);
  assert.equal(observer.getCurrentResult().isLoading, false);
  stop();
});

test("keluar dan sesi habis memakai cara yang sama, tanpa clear()", () => {
  const context = read("src/app/context/AuthContext.tsx");
  assert.equal(context.match(/endSession\(queryClient\)/g)?.length, 3, "keluar, sesi habis, dan kabar dari tab lain");
  assert.doesNotMatch(context, /queryClient\.clear\(\)/);
});

test("keluar yang tidak sampai ke server tidak berpura-pura berhasil", () => {
  // Cookie-nya hanya bisa dihapus server. Kalau layar tetap pindah ke halaman masuk,
  // orang berikutnya di perangkat yang sama membuka akun yang ditinggalkan.
  const context = read("src/app/context/AuthContext.tsx");
  const logout = context.slice(context.indexOf("const logout = useCallback("), context.indexOf("const switchView"));
  assert.match(logout, /catch \{[\s\S]*?toast\.error\(t\("auth\.logout\.failed"\)[\s\S]*?return;\s*\}/);
  const i18n = read("src/app/i18n.tsx");
  for (const key of ["auth.logout.failed", "auth.logout.failed_desc"]) assert.equal(i18n.split(`"${key}":`).length, 3, key);
});

test("keluar mengakhiri sesi di server, bukan hanya menghapus cookie", () => {
  const route = read("app/api/auth/logout/route.ts");
  assert.match(route, /\/auth\/logout`/);
  assert.match(route, /clearAuthCookie\(resp\)/);
  // Kalau server tidak mengakhirinya, cookie-nya tetap ada supaya bisa dicoba lagi.
  assert.match(route, /!\(await endBackendSession\(token\)\)\) \{\s+return NextResponse\.json\([^;]*status: 503/);
  assert.match(route, /return response\.ok \|\| response\.status === 401;/);
  assert.equal(existsSync(new URL("../../app/api/auth/refresh/route.ts", import.meta.url)), false);
});

test("tab lain ikut keluar, dan memuat ulang kalau orang lain masuk", async () => {
  const { sessionNewsAction, announceSession, listenToSession } = await import("../../src/app/lib/session-channel.ts");
  const kasir = { username: "kasir" };
  assert.equal(sessionNewsAction(kasir, { kind: "out" }), "leave");
  assert.equal(sessionNewsAction(null, { kind: "out" }), "ignore", "tab ini sudah keluar");
  assert.equal(sessionNewsAction(kasir, { kind: "in", username: "kasir" }), "ignore");
  assert.equal(sessionNewsAction(kasir, { kind: "in", username: "pemilik" }), "reload");

  const heard = await new Promise((resolve) => {
    const stop = listenToSession((news) => {
      stop();
      resolve(news);
    });
    announceSession({ kind: "out" });
  });
  assert.deepEqual(heard, { kind: "out" });

  const context = read("src/app/context/AuthContext.tsx");
  assert.match(context, /listenToSession\(/);
  assert.match(context, /announceSession\(\{ kind: "out" \}\)/);
  assert.match(context, /announceSession\(\{ kind: "in"/);
});

test("halaman berdata tidak digambar kalau tidak ada yang masuk, atau di luar akses perannya", () => {
  const guard = read("src/app/components/RouteGuard.tsx");
  assert.match(guard, /const refused = Boolean\(user\) && !mayOpen\(pathname, role\);/);
  // Dengan push(), tombol Kembali selalu pulang ke halaman yang ditolak lagi.
  assert.match(guard, /if \(refused\) \{[\s\S]*?router\.replace\("\/"\);/);
  assert.match(guard, /const signedOut = !user && !isPublicPath\(pathname\);/);
  assert.match(guard, /if \(isLoading \|\| signedOut \|\| refused\) \{/);
});

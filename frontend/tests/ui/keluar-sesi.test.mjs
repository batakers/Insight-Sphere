import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import { QueryClient, QueryObserver } from "@tanstack/react-query";

// Keluar dari akun, atau sesi habis: data akun lama hilang dari perangkat dan
// layar kembali ke halaman masuk. Dulu pemantau "siapa yang masuk" ikut
// terhapus lalu mengambil ulang tanpa henti, jadi layar macet.

const { ME_QUERY_KEY, endSession } = await import("../../src/app/lib/end-session.ts");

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
  assert.equal(context.match(/endSession\(queryClient\)/g)?.length, 2);
  assert.doesNotMatch(context, /queryClient\.clear\(\)/);
});

test("halaman berdata tidak digambar kalau tidak ada yang masuk, atau di luar akses perannya", () => {
  const guard = read("src/app/components/RouteGuard.tsx");
  assert.match(guard, /const refused = Boolean\(user\) && !mayOpen\(pathname, role\);/);
  // Dengan push(), tombol Kembali selalu pulang ke halaman yang ditolak lagi.
  assert.match(guard, /if \(refused\) \{[\s\S]*?router\.replace\("\/"\);/);
  assert.match(guard, /const signedOut = !user && !isPublicPath\(pathname\);/);
  assert.match(guard, /if \(isLoading \|\| signedOut \|\| refused\) \{/);
});

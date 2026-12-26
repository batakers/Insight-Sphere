import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// Judul tab browser ikut bahasa (K-19). `metadata` dibuat di server, yang tidak
// tahu bahasa pilihan pengguna, jadi judulnya ditulis satu komponen di browser.
const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => (existsSync(join(root, path)) ? readFileSync(join(root, path), "utf8") : "");
const load = () => import("../../src/app/lib/tab-title.ts");
const i18n = read("src/app/i18n.tsx");
const enStart = i18n.indexOf("\n  EN: {");

const appFiles = readdirSync(join(root, "app"), { recursive: true })
  .map(String)
  .filter((file) => file.endsWith(".tsx"));
/** "inventaris/impor/page.tsx" is /inventaris/impor; "[token]" becomes a sample value. */
const addresses = appFiles
  .filter((file) => /(^|[\\/])page\.tsx$/.test(file) && !read(join("app", file)).includes("redirect("))
  .map((file) => `/${file.split(sep).slice(0, -1).join("/").replace(/\[\w+\]/g, "abc123")}`);

test("Judul tab: semua halaman punya judul dalam dua bahasa", async () => {
  const { tabTitleKey } = await load();
  assert.ok(addresses.length > 20, `hanya ${addresses.length} halaman ditemukan`);
  for (const address of addresses) {
    const key = tabTitleKey(address);
    assert.ok(key, `${address} belum punya judul tab`);
    assert.ok(i18n.slice(0, enStart).includes(`"${key}":`), `missing ID key ${key}`);
    assert.ok(i18n.slice(enStart).includes(`"${key}":`), `missing EN key ${key}`);
  }
});

test("Judul tab: tidak ada dua halaman dengan judul yang sama, di kedua bahasa", async () => {
  const { tabTitle } = await load();
  for (const texts of [i18n.slice(0, enStart), i18n.slice(enStart)]) {
    const t = (key) => texts.match(new RegExp(`"${key.replaceAll(".", "\\.")}": "([^"]*)"`))?.[1];
    const titles = addresses.map((address) => tabTitle(address, t));
    assert.equal(new Set(titles).size, titles.length, titles.join(", "));
  }
});

test("Judul tab: nama halaman lalu merek; struk pembeli tanpa merek, alamat tak dikenal hanya merek", async () => {
  const { tabTitle } = await load();
  const t = (key) => `<${key}>`;
  assert.equal(tabTitle("/kasir", t), "<kasir.title> | Ritma");
  assert.equal(tabTitle("/login/forgot-password", t), "<auth.forgotpin.title> | Ritma");
  assert.equal(tabTitle("/struk/abc123", t), "<struk.title>");
  assert.equal(tabTitle("/tidak-ada", t), "Ritma");
});

test("Judul tab: hanya satu tempat yang menulisnya", () => {
  // Dua <title> di halaman yang sama membuat browser memakai yang pertama, bukan yang benar.
  for (const file of appFiles) {
    const metadata = read(join("app", file)).match(/export const metadata[^=]*= \{[\s\S]*?\};/)?.[0] ?? "";
    assert.doesNotMatch(metadata, /\btitle:/, relative(root, join(root, "app", file)));
  }
  assert.match(read("app/layout.tsx"), /<TabTitle \/>/);
  assert.match(read("src/app/components/TabTitle.tsx"), /<title>\{tabTitle\(usePathname\(\), t\)\}<\/title>/);
});

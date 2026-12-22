import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R2 (SPEC 7, Tahap 1R): kerangka Ritma. Sidebar dan bar atas di layar
// >= 1024 px, bar atas dengan menu layar penuh di bawahnya. Menu diambil
// dari routes.tsx, jadi aturan peran tetap satu sumber.

const root = fileURLToPath(new URL("../..", import.meta.url));
const repo = fileURLToPath(new URL("../../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");
const readBytes = (path) => readFileSync(join(root, path));

const { ROLE_SETS, ROLE_CODES } = await import("../../src/app/domain/constants.ts");
const navMenu = await import("../../src/app/lib/nav-menu.ts");
const { COLOR_TOKENS } = await import("../../src/app/lib/colors.ts");

/**
 * routes.tsx is TSX (lucide icons, `@/` imports), so Node cannot import it.
 * Read the route table from its source instead: id, path, and the ROLE_SETS
 * key of every entry.
 */
function routesFromSource() {
  const source = read("src/app/routes.tsx");
  const start = source.indexOf("export const routes = [");
  const end = source.indexOf("] as const;", start);
  assert.ok(start >= 0 && end > start, "routes array not found in routes.tsx");
  const table = source.slice(start, end);
  const entries = [...table.matchAll(/\{\s*id:\s*"([^"]+)",([\s\S]*?)\n\s*\},/g)];
  return entries.map(([, id, body]) => {
    const path = body.match(/path:\s*"([^"]+)"/)?.[1];
    const roleSet = body.match(/allowedRoles:\s*ROLE_SETS\.(\w+)/)?.[1];
    assert.ok(path, `route ${id} has no path`);
    assert.ok(roleSet, `route ${id} has no ROLE_SETS allowedRoles`);
    return { id, path, roleSet, allowedRoles: ROLE_SETS[roleSet] };
  });
}

const routes = routesFromSource();

const ids = (groups) => groups.map((group) => [group.id, group.items.map((item) => item.id)]);

test("R2 reads the role rules of routes.tsx unchanged", () => {
  // The menu must not loosen access, so pin the current rules here. Changing
  // a rule is a SPEC decision and needs this table updated in the same PR.
  assert.deepEqual(
    Object.fromEntries(routes.map((route) => [route.id, route.roleSet])),
    {
      dashboard: "all",
      kasir: "operational",
      predictions: "inventoryAccess",
      xai: "adminOwner",
      inventory: "inventoryAccess",
      // Tahap 2: a cashier opens their own sales (SPEC 2).
      transactions: "operational",
      reports: "inventoryAccess",
      mlops: "adminOnly",
      // T2-15: a cashier opens Shift & kas for their own shifts; the server decides which.
      cash_management: "operational",
      stock_movement: "inventoryAccess",
      user_management: "adminOnly",
      // T2-24: halaman Cabang untuk admin dan pemilik.
      branches: "adminOwner",
      settings: "all",
      // R9: Profil is its own page for every role, reached through NAV_PROFILE.
      profile: "all",
    },
  );
});

test("R2 menu groups follow SPEC 4.11 and cover every route in routes.tsx", () => {
  assert.deepEqual(
    navMenu.NAV_MENU_GROUPS.map((group) => [group.id, group.items.map((item) => item.routeId)]),
    [
      ["home", ["dashboard"]],
      ["sales", ["kasir", "transactions", "cash_management"]],
      ["stock", ["inventory", "stock_movement", "predictions"]],
      ["reports", ["reports", "xai", "mlops"]],
      ["settings", ["user_management", "branches", "settings"]],
    ],
  );

  const menuRouteIds = navMenu.NAV_MENU_GROUPS.flatMap((group) => group.items.map((item) => item.routeId));
  // Profil (R9) is not a menu group item: the sidebar profile row, the account
  // menu, and the last phone tile open it through NAV_PROFILE.
  assert.deepEqual([...menuRouteIds, navMenu.NAV_PROFILE.id].sort(), routes.map((route) => route.id).sort());
  const profile = routes.find((route) => route.id === navMenu.NAV_PROFILE.id);
  assert.equal(profile.path, navMenu.NAV_PROFILE.path);
});

test("R2 owner sees every page except MLOps and Pengguna", () => {
  assert.deepEqual(ids(navMenu.buildNavMenu(routes, ROLE_CODES.owner)), [
    ["home", ["dashboard"]],
    ["sales", ["kasir", "transactions", "cash_management"]],
    ["stock", ["inventory", "stock_movement", "predictions"]],
    ["reports", ["reports", "xai"]],
    ["settings", ["branches", "settings"]],
  ]);
});

test("R2 admin sees every page, including MLOps and Pengguna", () => {
  assert.deepEqual(ids(navMenu.buildNavMenu(routes, ROLE_CODES.admin)), [
    ["home", ["dashboard"]],
    ["sales", ["kasir", "transactions", "cash_management"]],
    ["stock", ["inventory", "stock_movement", "predictions"]],
    ["reports", ["reports", "xai", "mlops"]],
    ["settings", ["user_management", "branches", "settings"]],
  ]);
});

test("R2 cashier sees Beranda, Kasir, Riwayat transaksi, and Pengaturan (SPEC 2)", () => {
  assert.deepEqual(ids(navMenu.buildNavMenu(routes, ROLE_CODES.cashier)), [
    ["home", ["dashboard"]],
    ["sales", ["kasir", "transactions", "cash_management"]],
    ["settings", ["settings"]],
  ]);
});

test("R2 inventory manager sees Beranda, Stok, Laporan, and Pengaturan (SPEC 2)", () => {
  assert.deepEqual(ids(navMenu.buildNavMenu(routes, ROLE_CODES.inventoryManager)), [
    ["home", ["dashboard"]],
    ["stock", ["inventory", "stock_movement", "predictions"]],
    ["reports", ["reports"]],
    ["settings", ["settings"]],
  ]);
});

test("R2 every visible menu item is allowed by its route", () => {
  for (const role of Object.values(ROLE_CODES)) {
    for (const group of navMenu.buildNavMenu(routes, role)) {
      for (const item of group.items) {
        assert.ok(item.route.allowedRoles.includes(role), `${role} must not see ${item.id}`);
        assert.equal(item.path, item.route.path);
      }
    }
  }
});

test("R2 Saran restok opens Prediksi stok until Tahap 6", () => {
  const stock = navMenu.buildNavMenu(routes, ROLE_CODES.owner).find((group) => group.id === "stock");
  const restock = stock.items.find((item) => item.id === "predictions");
  assert.equal(restock.path, "/prediksi-stok");
  assert.equal(restock.labelKey, "menu.restock");
});

test("R2 menu links only to routes that exist in app/", () => {
  const pageFile = (path) => (path === "/" ? "app/page.tsx" : `app${path}/page.tsx`);
  const paths = [
    ...navMenu.buildNavMenu(routes, ROLE_CODES.admin).flatMap((group) => group.items.map((item) => item.path)),
    navMenu.NAV_PROFILE.path,
  ];
  for (const path of paths) {
    assert.ok(existsSync(join(root, pageFile(path))), `${path} has no ${pageFile(path)}`);
  }
  assert.equal(navMenu.NAV_PROFILE.path, "/profil");
});

test("R2 hides Antrian and Promo until the stages that build them", () => {
  const hidden = /antrian|queue|promo/i;
  for (const role of Object.values(ROLE_CODES)) {
    for (const group of navMenu.buildNavMenu(routes, role)) {
      for (const item of group.items) {
        assert.doesNotMatch(`${item.id} ${item.path} ${item.labelKey}`, hidden);
      }
    }
  }
  for (const file of ["src/app/components/Sidebar.tsx", "src/app/components/MobileMenu.tsx", "src/app/lib/nav-menu.ts"]) {
    assert.doesNotMatch(read(file), /href=["'{`]*\/(?:antrian|promo)\b/, file);
  }
});

test("R2 phone menu merges the groups into three sections with Profil last", () => {
  const sections = navMenu.buildMenuSections(navMenu.buildNavMenu(routes, ROLE_CODES.owner));
  assert.deepEqual(
    sections.map((section) => [section.id, section.items.map((item) => item.id)]),
    [
      ["home_sales", ["dashboard", "kasir", "transactions", "cash_management"]],
      ["stock", ["inventory", "stock_movement", "predictions"]],
      ["reports_settings", ["reports", "xai", "branches", "settings", "profile"]],
    ],
  );

  const cashier = navMenu.buildMenuSections(navMenu.buildNavMenu(routes, ROLE_CODES.cashier));
  assert.deepEqual(
    cashier.map((section) => [section.id, section.items.map((item) => item.id)]),
    [
      ["home_sales", ["dashboard", "kasir", "transactions", "cash_management"]],
      ["reports_settings", ["settings", "profile"]],
    ],
  );
});

test("R2 phone menu search filters page tiles by their translated label", () => {
  const sections = navMenu.buildMenuSections(navMenu.buildNavMenu(routes, ROLE_CODES.owner));
  const labels = { "menu.inventory": "Inventaris", "menu.stock_movement": "Pergerakan stok", "menu.restock": "Saran restok" };
  const t = (key) => labels[key] ?? key;
  const found = navMenu.filterMenuSections(sections, " STOK ", t);
  assert.deepEqual(
    found.map((section) => [section.id, section.items.map((item) => item.id)]),
    [["stock", ["stock_movement", "predictions"]]],
  );
  assert.deepEqual(navMenu.filterMenuSections(sections, "tidak ada", t), []);
  assert.deepEqual(navMenu.filterMenuSections(sections, "", t), sections);
});

test("R2 every menu label exists in i18n for ID and EN", () => {
  const i18n = read("src/app/i18n.tsx");
  const split = i18n.indexOf("\n  EN: {");
  assert.ok(split > 0, "EN block not found");
  const id = i18n.slice(0, split);
  const en = i18n.slice(split);
  const keys = [
    ...navMenu.NAV_MENU_GROUPS.flatMap((group) => [group.labelKey, ...group.items.map((item) => item.labelKey)]),
    ...navMenu.NAV_MENU_SECTIONS.map((section) => section.labelKey),
    navMenu.NAV_PROFILE.labelKey,
  ];
  for (const key of keys) {
    assert.match(id, new RegExp(`"${key.replaceAll(".", "\\.")}":`), `ID ${key}`);
    assert.match(en, new RegExp(`"${key.replaceAll(".", "\\.")}":`), `EN ${key}`);
  }
});

test("R2 layout exports a viewport with cover, resizes-content, and theme colors", () => {
  const layout = read("app/layout.tsx");
  const viewport = layout.match(/export const viewport: Viewport = \{([\s\S]*?)\n\};/)?.[1];
  assert.ok(viewport, "viewport export not found");
  assert.match(viewport, /width:\s*"device-width"/);
  assert.match(viewport, /initialScale:\s*1\b/);
  assert.match(viewport, /viewportFit:\s*"cover"/);
  assert.match(viewport, /interactiveWidget:\s*"resizes-content"/);
  assert.match(viewport, /media:\s*"\(prefers-color-scheme: light\)",\s*color:\s*COLOR_TOKENS\["bg\.page"\]\.light/);
  assert.match(viewport, /media:\s*"\(prefers-color-scheme: dark\)",\s*color:\s*COLOR_TOKENS\["bg\.page"\]\.dark/);
  // Zoom stays allowed: no userScalable or maximumScale anywhere in code.
  const code = layout.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  assert.doesNotMatch(code, /userScalable|maximumScale|user-scalable|maximum-scale/);
  assert.deepEqual(COLOR_TOKENS["bg.page"], { light: "#FFFFFF", dark: "#141416" });
});

test("R2 theme-color follows the class-based theme toggle", () => {
  const hook = read("src/app/hooks/useThemeColorSync.ts");
  assert.match(hook, /meta\[name="theme-color"\]/);
  assert.match(hook, /COLOR_TOKENS\["bg\.page"\]/);
  assert.match(read("src/app/components/Layout.tsx"), /useThemeColorSync\(\)/);
});

test("R2 mobile menu is a real dialog", () => {
  const menu = read("src/app/components/MobileMenu.tsx");
  // Radix Dialog: focus trap, Escape closes, focus returns to the trigger,
  // aria-hidden on the rest of the page, and RemoveScroll through Overlay.
  assert.match(menu, /from "radix-ui"/);
  for (const part of ["Dialog.Root", "Dialog.Trigger", "Dialog.Portal", "Dialog.Overlay", "Dialog.Content", "Dialog.Title", "Dialog.Close"]) {
    assert.match(menu, new RegExp(`<${part.replace(".", "\\.")}\\b`), part);
  }
  assert.match(menu, /aria-expanded=\{open\}/);
  assert.match(menu, /aria-modal="true"/);
  assert.match(menu, /overscroll-contain/);
  assert.match(menu, /env\(safe-area-inset-bottom,0px\)/);
  assert.match(menu, /env\(safe-area-inset-top\)/);
  // Search input: 16 px so phones do not zoom on focus.
  assert.match(menu, /type="search"[\s\S]*?T\.input|T\.input[\s\S]*?type="search"/);
});

test("R2 top bar: safe area on phones, Ctrl K search, Buka kasir, and the menu button", () => {
  const header = read("src/app/components/Header.tsx");
  assert.match(header, /env\(safe-area-inset-top\)/);
  assert.match(header, /<CommandPalette\b/);
  assert.match(header, /<NotificationCenter\b/);
  assert.match(header, /<MobileMenu\b/);
  assert.match(header, /href="\/kasir"/);
  assert.match(header, /t\("shell\.open_kasir"\)/);
  assert.match(header, /lg:hidden/);
  // Kasir and the cashier shortcut obey the kasir route rules.
  assert.match(header, /canOpenKasir/);
});

test("R2 app shell uses 100dvh and keeps Kasir fullscreen without the shell", () => {
  const layout = read("src/app/components/Layout.tsx");
  assert.doesNotMatch(layout, /h-screen|100vh/);
  assert.match(layout, /h-dvh/);
  const fullscreen = layout.match(/if \(shellMode === "fullscreen"\) \{([\s\S]*?)\n  \}\n/)?.[1];
  assert.ok(fullscreen, "fullscreen branch not found");
  assert.doesNotMatch(fullscreen, /<Sidebar|<Header|<MobileMenu/);
  assert.match(fullscreen, /<MirrorModeBanner \/>/);
});

test("R2 mobile baseline in globals.css", () => {
  const globals = read("app/globals.css");
  assert.match(globals, /-webkit-tap-highlight-color:\s*transparent/);
  assert.match(globals, /-webkit-text-size-adjust:\s*100%/);
  assert.match(globals, /touch-action:\s*manipulation/);
  assert.match(globals, /@media \(pointer: coarse\)[\s\S]*?font-size:\s*(?:max\(16px, 1em\)|16px)/);
  assert.match(globals, /@utility pressable/);
  assert.match(globals, /&:active/);
  assert.match(globals, /var\(--ritma-dur-fast\)/);
  // user-select: none never sits on body or html.
  assert.doesNotMatch(globals, /(?:body|html)\s*\{[^}]*user-select:\s*none/);
  // Hover only through Tailwind `hover:` (gated behind `(hover: hover)`).
  assert.doesNotMatch(globals.replace(/\/\*[\s\S]*?\*\//g, ""), /:hover/);
});

test("R2 shell components use Ritma tokens, not raw hex or old palette classes", () => {
  const files = [
    "src/app/components/Sidebar.tsx",
    "src/app/components/Header.tsx",
    "src/app/components/Layout.tsx",
    "src/app/components/MobileMenu.tsx",
    "src/app/components/AccountMenu.tsx",
    "src/app/components/HelpButton.tsx",
    "src/app/components/RitmaLogo.tsx",
    "src/app/components/ConnectionStatus.tsx",
  ];
  for (const file of files) {
    const source = read(file);
    assert.doesNotMatch(source, /\b(?:slate|indigo|emerald|rose|amber|violet|blue|teal|gray|zinc)-\d/, file);
    assert.doesNotMatch(source, /#[0-9A-Fa-f]{6}\b/, file);
    assert.doesNotMatch(source, /aria-label="[^"]+"/, `${file} must translate aria-label`);
  }
});

test("R2 RitmaLogo draws the approved master logo for light and dark", () => {
  const logo = read("src/app/components/RitmaLogo.tsx");
  const pathData = (file) => [...readFileSync(join(repo, file), "utf8").matchAll(/ d="([^"]+)"/g)].map((match) => match[1]);
  for (const d of [
    ...pathData("docs/brand/logo/ritma-logo.svg"),
    ...pathData("docs/brand/logo/ritma-logo-gelap.svg"),
    ...pathData("docs/brand/logo/ritma-simbol.svg"),
    ...pathData("docs/brand/logo/ritma-simbol-gelap.svg"),
  ]) {
    assert.ok(logo.includes(d), `RitmaLogo is missing a path from the brand kit (${d.slice(0, 24)}...)`);
  }
  assert.match(logo, /aria-hidden/);
  assert.match(logo, /role="img"/);
});

test("R2 favicon, icons, and manifest come from docs/brand/web", () => {
  const brand = (file) => readFileSync(join(repo, "docs/brand/web", file));
  assert.ok(readBytes("app/favicon.ico").equals(brand("favicon.ico")), "app/favicon.ico");
  assert.ok(readBytes("app/icon.svg").equals(brand("favicon.svg")), "app/icon.svg");
  assert.ok(readBytes("app/apple-icon.png").equals(brand("apple-touch-icon.png")), "app/apple-icon.png");
  for (const icon of ["icon-192.png", "icon-512.png", "icon-maskable-512.png"]) {
    assert.ok(readBytes(`public/${icon}`).equals(brand(icon)), `public/${icon}`);
  }
  const manifest = JSON.parse(read("app/manifest.webmanifest"));
  assert.deepEqual(manifest, JSON.parse(brand("site.webmanifest").toString("utf8")));
  for (const icon of manifest.icons) {
    assert.ok(existsSync(join(root, "public", icon.src)), icon.src);
  }
});

test("R2 sidebar badge comes from the real stock summary, not demo numbers", () => {
  const hook = read("src/app/hooks/useStockAlertCount.ts");
  assert.match(hook, /fetchStockSummary/);
  assert.match(hook, /isDemoDataEnabled\(\)/);
  assert.match(hook, /critical \+ \w+\.out_of_stock/);
  // Only roles that may open Inventaris ask for the count.
  assert.match(hook, /ROLE_SETS\.inventoryAccess/);
});

// ---------------------------------------------------------------------------
// R2 review fixes
// ---------------------------------------------------------------------------

const quickActions = (role) => navMenu.buildQuickActions(routes, role).map((action) => action.id);

test("R2 command palette quick actions follow the route rules per role", () => {
  assert.deepEqual(quickActions(ROLE_CODES.cashier), ["new-sale", "settings-profile", "settings-security"]);
  assert.deepEqual(quickActions(ROLE_CODES.inventoryManager), [
    "add-product",
    "view-report",
    "forecast",
    "settings-profile",
    "settings-security",
  ]);
  const everything = ["add-product", "new-sale", "view-report", "forecast", "settings-profile", "settings-security"];
  assert.deepEqual(quickActions(ROLE_CODES.owner), everything);
  assert.deepEqual(quickActions(ROLE_CODES.admin), everything);

  for (const action of navMenu.NAV_QUICK_ACTIONS) {
    const route = routes.find((entry) => entry.id === action.routeId);
    assert.ok(route, `${action.id} points to a route in routes.tsx`);
  }
  for (const role of Object.values(ROLE_CODES)) {
    for (const action of navMenu.buildQuickActions(routes, role)) {
      assert.ok(action.route.allowedRoles.includes(role), `${role} must not get ${action.id}`);
      assert.equal(action.path, `${action.route.path}${action.query ?? ""}`);
    }
  }

  // "Tambah produk baru" opens the panel itself, not only the page (T2-08).
  assert.equal(
    navMenu.buildQuickActions(routes, ROLE_CODES.owner).find((action) => action.id === "add-product")?.path,
    "/inventaris?barang=baru",
  );

  const palette = read("src/app/components/CommandPalette.tsx");
  assert.match(palette, /buildQuickActions\(routes, role\)/);
  assert.doesNotMatch(palette, /router\.push\("\/(?:inventaris|kasir|laporan|prediksi-stok|pengaturan)"\)/);
});

test("R2 phone menu closes when the page changes", () => {
  const open = { open: true, query: "stok", pathname: "/" };
  assert.equal(navMenu.syncMenuSheet(open, "/"), open, "same page keeps the same state");
  assert.deepEqual(navMenu.syncMenuSheet(open, "/profil"), { open: false, query: "", pathname: "/profil" });
  const closed = { open: false, query: "", pathname: "/" };
  assert.deepEqual(navMenu.syncMenuSheet(closed, "/laporan"), { open: false, query: "", pathname: "/laporan" });

  const menu = read("src/app/components/MobileMenu.tsx");
  assert.match(menu, /syncMenuSheet\(sheet, pathname\)/);
  // Profil in the account menu closes the sheet even when the redirect keeps the URL.
  assert.match(menu, /<AccountMenu[^>]*onNavigate=\{close\}/);
  assert.match(read("src/app/components/AccountMenu.tsx"), /onSelect=\{onNavigate\}/);
});

test("R2 landscape notch: left and right safe areas on the shell", () => {
  const nav = read("src/app/lib/nav.ts");
  const layoutTokens = read("src/app/lib/layout.ts");
  const layout = read("src/app/components/Layout.tsx");
  const menu = read("src/app/components/MobileMenu.tsx");
  const sides = /safe-area-inset-left,0px\)[\s\S]*safe-area-inset-right,0px\)/;

  const row = nav.match(/\n  row:([\s\S]*?),\n\n/)?.[1] ?? "";
  assert.match(row, /SAFE_AREA\.(?:page|x)\b/);
  assert.doesNotMatch(row, /\bpx-\d/);
  assert.match(layoutTokens, /SAFE_AREA = \{/);
  assert.match(layoutTokens, sides);
  assert.match(layoutTokens, /pl-\[max\(1rem,env\(safe-area-inset-left,0px\)\)\]/);
  assert.match(layoutTokens, /pr-\[max\(1rem,env\(safe-area-inset-right,0px\)\)\]/);
  assert.match(layoutTokens, /page: `\$\{SAFE_X\} \$\{SAFE_X_MD\} \$\{SAFE_X_LG\}`/);

  assert.equal((layout.match(/<main\s+id="main-content"/g) ?? []).length, 2, "app and fullscreen <main>");
  const appMain = layout.slice(layout.lastIndexOf('<main'));
  assert.match(appMain.slice(0, appMain.indexOf(">")), /SAFE_AREA\.page/);
  const fullscreen = layout.match(/if \(shellMode === "fullscreen"\) \{([\s\S]*?)\n  \}\n/)?.[1] ?? "";
  assert.match(fullscreen, /SAFE_AREA\.all/);
  assert.match(layoutTokens, /all:[\s\S]*?safe-area-inset-top[\s\S]*?safe-area-inset-bottom/);

  // Every horizontal block of the menu sheet keeps clear of the notch.
  assert.ok((menu.match(/SAFE_AREA\.(?:x|sheet)/g) ?? []).length >= 3, "sheet blocks use SAFE_AREA");
});

test("R2 shell touch targets are at least 44 px and the delete button shows on touch screens", () => {
  const sidebar = read("src/app/components/Sidebar.tsx");
  const collapsedAvatar = sidebar.match(/<Link\s+href=\{NAV_PROFILE\.path\}[^>]*>/)?.[0] ?? "";
  assert.match(collapsedAvatar, /SIDEBAR\.avatarLink/);
  assert.match(collapsedAvatar, /aria-label=\{profileLabel\}/);
  assert.match(sidebar, /const profileLabel = name \? `\$\{t\("menu\.profile"\)\}: \$\{name\}` : t\("menu\.profile"\)/);
  assert.match(read("src/app/lib/nav.ts"), /avatarLink:\s*"[^"]*size-11/);

  const notifications = read("src/app/components/NotificationCenter.tsx");
  assert.doesNotMatch(notifications, /className="[^"]*\bp-1\.5\b/);
  assert.doesNotMatch(notifications, /min-h-9/);
  // Tombol "Bagikan" dihapus (21 Des 2026): jendelanya tiruan dengan kontak karangan.
  assert.equal((notifications.match(/size-11/g) ?? []).length >= 4, true, "mute, mark all, icon, delete");
  assert.doesNotMatch(notifications, /ExportShareModal/);
  assert.match(notifications, /min-h-11 flex-1 rounded-full/, "filter chips");
  assert.match(notifications, /flex min-h-11 items-center gap-1\.5 rounded-full/, "View link");
  // Tautan "Atur Notifikasi" dihapus di Tahap 2: belum ada pengaturan notifikasi (pengaturan-tanpa-palsu.test.mjs).
  // Delete: always visible on touch screens; hidden until hover only where hover exists.
  assert.match(notifications, /\[@media\(hover:hover\)\]:opacity-0/);
  assert.match(notifications, /focus-visible:opacity-100/);
  assert.doesNotMatch(notifications, /"[^"]*(?<!:)\bopacity-0 [^"]*group-hover:opacity-100/);
});

test("R2 Esc inside the command palette does not also end Mirror Mode", async () => {
  const { isMirrorExitKey } = await import("../../src/app/lib/mirror-mode.ts");
  const button = { tagName: "BUTTON", isContentEditable: false };
  assert.equal(isMirrorExitKey({ key: "Escape", defaultPrevented: false, target: button }), true);
  assert.equal(isMirrorExitKey({ key: "Escape", defaultPrevented: true, target: button }), false, "already handled");
  assert.equal(isMirrorExitKey({ key: "Enter", defaultPrevented: false, target: button }), false);
  assert.equal(isMirrorExitKey({ key: "Escape", defaultPrevented: false, target: { tagName: "INPUT" } }), false);
  assert.equal(isMirrorExitKey({ key: "Escape", defaultPrevented: false, target: { tagName: "DIV", isContentEditable: true } }), false);
  assert.equal(isMirrorExitKey({ key: "Escape", defaultPrevented: false, target: null }), true);

  // The palette handles Esc in the capture phase, before the banner's window
  // listener, and marks it handled.
  const palette = read("src/app/components/CommandPalette.tsx");
  assert.match(palette, /document\.addEventListener\("keydown", handler, true\)/);
  assert.match(palette, /e\.key === "Escape" && open\) \{\s*e\.preventDefault\(\);/);
  assert.match(read("src/app/components/MirrorModeBanner.tsx"), /isMirrorExitKey\(event\)/);
});

test("R2 removes the unused impersonators role set", () => {
  assert.equal("impersonators" in ROLE_SETS, false);
});

test("R2 branch label never claims all branches for a branch-bound role", () => {
  const label = (role, storeNbr) => navMenu.branchLabel(role, storeNbr, ROLE_SETS.adminOwner);
  assert.deepEqual(label(ROLE_CODES.owner, null), { key: "shell.branch.all" });
  assert.deepEqual(label(ROLE_CODES.admin, 4), { key: "shell.branch.all" });
  assert.deepEqual(label(ROLE_CODES.cashier, 3), { key: "shell.branch.own", params: { nbr: 3 } });
  assert.deepEqual(label(ROLE_CODES.inventoryManager, 7), { key: "shell.branch.own", params: { nbr: 7 } });
  assert.deepEqual(label(ROLE_CODES.cashier, null), { key: "shell.branch.unset" });
  assert.deepEqual(label(ROLE_CODES.inventoryManager, null), { key: "shell.branch.unset" });

  const i18n = read("src/app/i18n.tsx");
  assert.equal((i18n.match(/"shell\.branch\.unset":/g) ?? []).length, 2, "ID and EN");
  assert.match(read("src/app/components/BranchLabel.tsx"), /branchLabel\(role, storeNbr, ROLE_SETS\.adminOwner\)/);
});

test("setiap halaman di menu punya ikon", () => {
  const icons = readFileSync(new URL("../../src/app/components/navIcons.ts", import.meta.url), "utf8");
  const menu = readFileSync(new URL("../../src/app/lib/nav-menu.ts", import.meta.url), "utf8");
  const ids = [...menu.matchAll(/routeId: "(\w+)"/g)].map((m) => m[1]);
  assert.ok(ids.includes("branches"));
  assert.deepEqual(ids.filter((id) => !new RegExp(`^  ${id}: \\w+,`, "m").test(icons)), []);
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

// R1 (SPEC 7, Tahap 1R): token Ritma dari papan "Token desain" dan huruf
// Bricolage Grotesque, Geist, Geist Mono menggantikan indigo, Inter, dan Fira Code.

const root = fileURLToPath(new URL("../..", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

const { C, COLOR_TOKENS, BANNED_COLOR_FAMILIES } = await import("../../src/app/lib/colors.ts");
const { T } = await import("../../src/app/lib/typography.ts");
const { R, R_PX, R_COMPONENT } = await import("../../src/app/lib/radii.ts");
const { S, SIZE } = await import("../../src/app/lib/spacing.ts");
const { E, E_COMPONENT } = await import("../../src/app/lib/elevation.ts");
const { M, MOTION_MS } = await import("../../src/app/lib/motion.ts");
const { cn } = await import("../../src/app/lib/utils.ts");

/** Return the declarations of the first CSS rule whose selector is exactly `selector`. */
function cssBlock(source, selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = source.match(new RegExp(`(?:^|\\n)\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `missing CSS block ${selector}`);
  return match[1];
}

function cssVar(block, name) {
  const match = block.match(new RegExp(`${name}:\\s*([^;]+);`));
  return match ? match[1].trim() : undefined;
}

// The 29 colors from the approved board, light and dark.
const BOARD = {
  "bg.page": ["#FFFFFF", "#141416"],
  "bg.frame": ["#FFFFFF", "#1C1C1F"],
  "bg.panel": ["#FFFFFF", "#1C1C1F"],
  "bg.nested": ["#FFFFFF", "#26262A"],
  "bg.field": ["#FFFFFF", "#26262A"],
  "bg.muted": ["#EEEDF2", "#2C2C31"],
  "bg.readonly": ["#F1F1F3", "#232327"],
  "border.panel": ["#E4E4E8", "#2C2C31"],
  "border.control": ["#E0E0E0", "#3A3A40"],
  "border.divider": ["#EBEBEE", "#2A2A2F"],
  "border.input": ["#8E8E91", "#74747C"],
  "text.primary": ["#000000", "#F2F2F4"],
  "text.strong": ["#4A4A50", "#C9C9CF"],
  "text.secondary": ["#66666A", "#A2A2A9"],
  "text.display": ["#8E8E91", "#7E7E85"],
  "brand.lime": ["#D8FD68", "#D8FD68"],
  "on.lime": ["#2E2D33", "#2E2D33"],
  "action.ink": ["#2E2D33", "#ECECEF"],
  "on.ink": ["#FFFFFF", "#141416"],
  "focus.ring": ["#2E2D33", "#D8FD68"],
  "danger.text": ["#C4272C", "#FF8E92"],
  "danger.bg": ["#FDECEC", "#3B1D20"],
  "warning.text": ["#8A5A00", "#F0C266"],
  "warning.bg": ["#FEF3DC", "#382C12"],
  "neutral.text": ["#4A4A50", "#C9C9CF"],
  "neutral.bg": ["#EEEDF2", "#2C2C31"],
  "chart.series": ["#2E2D33", "#E4E4E8"],
  "chart.compare": ["#8E8E91", "#7E7E85"],
  "chart.track": ["#E0E0E0", "#3A3A40"],
};

const cssName = (token) => token.replace(".", "-");

test("R1 colors.ts exposes the 29 Ritma color tokens with light and dark values", () => {
  assert.equal(Object.keys(COLOR_TOKENS).length, 29);
  for (const [token, [light, dark]] of Object.entries(BOARD)) {
    assert.deepEqual(COLOR_TOKENS[token], { light, dark }, token);
  }
});

test("R1 theme.css declares every Ritma color as a CSS variable for light and dark", () => {
  const theme = read("src/styles/theme.css");
  const light = cssBlock(theme, ":root");
  const dark = cssBlock(theme, ".dark");
  for (const [token, [lightHex, darkHex]] of Object.entries(BOARD)) {
    const name = `--ritma-${cssName(token)}`;
    assert.equal(cssVar(light, name)?.toUpperCase(), lightHex, `${name} (terang)`);
    assert.equal(cssVar(dark, name)?.toUpperCase(), darkHex, `${name} (gelap)`);
  }
});

test("R1 theme.css exposes the Ritma colors as Tailwind theme colors", () => {
  const theme = read("src/styles/theme.css");
  const themeBlock = theme.match(/@theme inline\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
  for (const token of Object.keys(BOARD)) {
    const name = cssName(token);
    assert.match(themeBlock, new RegExp(`--color-${name}:\\s*var\\(--ritma-${name}\\);`), token);
  }
  // shadcn aliases follow Ritma instead of indigo.
  assert.match(theme, /--primary:\s*var\(--ritma-action-ink\);/);
  assert.match(theme, /--ring:\s*var\(--ritma-focus-ring\);/);
  assert.doesNotMatch(theme, /#4f46e5|indigo/i);
});

test("R1 C tokens point at Ritma theme colors: ink, lime, danger, warning, neutral", () => {
  assert.equal(C.primary.solid.split(" ")[0], "bg-action-ink");
  assert.equal(C.primary.solidText, "text-on-ink");
  assert.equal(C.lime.bg, "bg-brand-lime");
  assert.equal(C.lime.text, "text-on-lime");
  assert.equal(C.destructive.text, "text-danger-text");
  assert.equal(C.destructive.bg, "bg-danger-bg");
  assert.equal(C.warning.text, "text-warning-text");
  assert.equal(C.warning.bg, "bg-warning-bg");
  assert.equal(C.neutral.border, "border-border-panel");
  const all = JSON.stringify(C);
  assert.doesNotMatch(all, /\b(?:indigo|violet|teal|emerald|rose|amber|blue|slate)-\d/);
});

test("R1 lifts the lime ban in colors.ts", () => {
  const colors = read("src/app/lib/colors.ts");
  assert.ok(!BANNED_COLOR_FAMILIES.includes("lime"));
  assert.doesNotMatch(colors, /Banned:[^\n]*\blime\b/);
});

test("R1 layout loads Bricolage Grotesque, Geist, and Geist Mono through next/font", () => {
  const layout = read("app/layout.tsx");
  assert.match(layout, /from "next\/font\/google"/);
  assert.doesNotMatch(layout, /bg-slate-50/);

  // Every font is the variable font, so real weights exist (no faux bold for
  // the legacy font-bold / font-semibold classes), and Bricolage keeps the
  // board's optical-size axis (opsz 12..96).
  const fonts = {};
  for (const match of layout.matchAll(/const (\w+) = (Bricolage_Grotesque|Geist_Mono|Geist)\(\{([\s\S]*?)\}\);/g)) {
    const [, ident, family, options] = match;
    fonts[family] = { ident, options, variable: options.match(/variable:\s*"([^"]+)"/)?.[1] };
  }
  assert.deepEqual(Object.keys(fonts).sort(), ["Bricolage_Grotesque", "Geist", "Geist_Mono"]);
  for (const { options } of Object.values(fonts)) {
    assert.doesNotMatch(options, /\bweight:/, "variable font: weight must be omitted");
  }
  assert.match(fonts.Bricolage_Grotesque.options, /axes:\s*\["opsz"\]/);
  assert.equal(fonts.Bricolage_Grotesque.variable, "--font-bricolage");
  assert.equal(fonts.Geist.variable, "--font-geist");
  assert.equal(fonts.Geist_Mono.variable, "--font-geist-mono");

  // The variable classes must sit on <html>; without them --font-sans,
  // --font-mono, and --font-display resolve to an invalid value.
  const htmlTag = layout.match(/<html\b[\s\S]*?>/)?.[0] ?? "";
  for (const { ident } of Object.values(fonts)) {
    assert.match(htmlTag, new RegExp(`\\$\\{${ident}\\.variable\\}`), `${ident}.variable on <html>`);
  }

  const fontCss = read("src/styles/theme.css") + read("app/globals.css");
  assert.doesNotMatch(fontCss, /Inter|Fira Code|--font-fira-code|fonts\.css/);
  assert.match(fontCss, /--font-sans:\s*var\(--font-geist\)/);
  assert.match(fontCss, /--font-mono:\s*var\(--font-geist-mono\)/);
  assert.match(fontCss, /--font-display:\s*var\(--font-bricolage\)/);
});

test("R1 typography tokens follow the 11 Ritma type styles", () => {
  const theme = read("src/styles/theme.css");
  const sizes = {
    "display-xl": ["2.5rem", "1.05"],
    "display-lg": ["2.25rem", "1.05"],
    "display-md": ["1.5rem", "1.1"],
    "number-kpi": ["1.75rem", "1"],
    title: ["1.125rem", "1.3"],
    "body-lg": ["0.9375rem", "1.45"],
    body: ["0.875rem", "1.45"],
    small: ["0.8125rem", "1.4"],
    caption: ["0.75rem", "1.4"],
    micro: ["0.6875rem", "1.3"],
    mono: ["0.75rem", "1.4"],
  };
  for (const [name, [size, lineHeight]] of Object.entries(sizes)) {
    assert.match(theme, new RegExp(`--text-${name}:\\s*${size.replace(".", "\\.")};`), name);
    assert.match(theme, new RegExp(`--text-${name}--line-height:\\s*${lineHeight.replace(".", "\\.")};`), `${name} line-height`);
  }

  assert.equal(T.displayLg, "font-display text-display-lg font-extrabold");
  assert.equal(T.pageTitle, T.displayLg);
  // T.h1 is also used for card and modal titles that were 24px: it stays
  // 24px (display.md) until each page is redesigned with T.pageTitle.
  assert.equal(T.h1, T.displayMd);
  assert.equal(T.displayMd, "font-display text-display-md font-extrabold");
  assert.match(T.numberKpi, /\btabular-nums\b/);
  assert.match(T.kpiCard, /\btabular-nums\b/);
  assert.match(T.dataSm, /\btabular-nums\b/);
  assert.match(T.mono, /\bfont-mono\b/);
  assert.match(T.code, /\bfont-mono\b/);
  const all = JSON.stringify(T);
  assert.doesNotMatch(all, /font-black|font-bold|font-semibold|font-data|text-\[\d+px\]/);
});

test("R1 cn() keeps Ritma font-size tokens next to Ritma text colors", () => {
  assert.equal(cn(T.body, "text-text-secondary"), "text-body font-normal text-text-secondary");
  assert.equal(cn(T.displayLg, "text-text-primary"), "font-display text-display-lg font-extrabold text-text-primary");
  assert.equal(cn("shadow-e2", "shadow-none"), "shadow-none");
});

test("R1 radius, spacing, elevation, and motion tokens use the Ritma scales", () => {
  assert.deepEqual(
    [R_PX.xs, R_PX.sm, R_PX.md, R_PX.lg, R_PX.xl, R_PX["2xl"]],
    [4, 8, 12, 16, 24, 28],
  );
  assert.equal(R["2xl"], "rounded-4xl");
  assert.equal(R_COMPONENT.button, R.full);
  assert.equal(R_COMPONENT.card, R.xl);
  assert.equal(R_COMPONENT.input, R.md);
  const theme = read("src/styles/theme.css");
  assert.match(theme, /--radius-4xl:\s*1\.75rem;/);

  assert.deepEqual(
    Object.keys(S).map(Number).filter((n) => n > 0).sort((a, b) => a - b).map((n) => n * 4),
    [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48],
  );
  assert.equal(SIZE.px.controlMd, 44);
  assert.equal(SIZE.px.controlLg, 52);

  assert.equal(E.sm, "shadow-none");
  assert.equal(E_COMPONENT.card, "shadow-none");
  assert.equal(E_COMPONENT.sidebarActiveItem, "shadow-e1");
  assert.equal(E_COMPONENT.popover, "shadow-e2");
  assert.equal(E_COMPONENT.modal, "shadow-e3");
  assert.doesNotMatch(JSON.stringify(E), /indigo|emerald|amber|rose|violet|blue-/);

  assert.deepEqual(MOTION_MS, { fast: 120, base: 200, slow: 320, pillFront: 360, pillBack: 550, stagger: 45, count: 950 });
  assert.equal(M.duration.quick, "duration-120");
  assert.match(M.modalEnter, /\bduration-320\b/);
});

/* WCAG 2.x relative luminance and contrast ratio. */
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const lin = (c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

test("R1 board color pairs pass WCAG contrast in light and dark", () => {
  // [foreground, background, minimum]: 4.5 for text, 3 for large text,
  // input lines, focus, and chart lines (as on the board).
  const pairs = [
    ["text.primary", "bg.panel", 4.5],
    ["text.secondary", "bg.panel", 4.5],
    ["text.secondary", "bg.muted", 4.5],
    ["text.strong", "bg.panel", 4.5],
    ["text.display", "bg.page", 3],
    ["on.lime", "brand.lime", 4.5],
    ["on.ink", "action.ink", 4.5],
    ["danger.text", "danger.bg", 4.5],
    // Inverted danger pair: solid danger buttons and icon circles.
    ["danger.bg", "danger.text", 4.5],
    ["warning.text", "warning.bg", 4.5],
    ["neutral.text", "neutral.bg", 4.5],
    ["border.input", "bg.field", 3],
    ["focus.ring", "bg.panel", 3],
    ["chart.compare", "bg.panel", 3],
  ];
  const failures = [];
  for (const mode of ["light", "dark"]) {
    for (const [fg, bg, min] of pairs) {
      const ratio = contrast(COLOR_TOKENS[fg][mode], COLOR_TOKENS[bg][mode]);
      if (ratio < min) failures.push(`${mode}: ${fg} on ${bg} = ${ratio.toFixed(2)} < ${min}`);
    }
  }
  assert.deepEqual(failures, []);
});

test("R1 WhatIfSimulator risk icon uses the danger pair, not white on danger", () => {
  const simulator = read("src/app/components/WhatIfSimulator.tsx");
  assert.doesNotMatch(simulator, /bg-destructive text-white/);
  assert.match(simulator, /bg-destructive text-danger-bg/);
  // White on dark-mode danger.text (#FF8E92) is only 2.2 : 1.
  assert.ok(contrast("#FFFFFF", COLOR_TOKENS["danger.text"].dark) < 3);
});

test("R1 base styles use bg.page, text.primary, and focus.ring", () => {
  const globals = read("app/globals.css");
  assert.match(globals, /bg-bg-page/);
  assert.match(globals, /text-text-primary/);
  assert.match(globals, /outline-focus-ring/);
  assert.doesNotMatch(globals, /emerald|slate-50\b|slate-950/);
});

test("R1 lifts only the font-extrabold and font-mono bans in the ESLint rule", () => {
  const eslint = read("eslint.config.mjs");
  const list = eslint.match(/const bannedClasses = \[([^\]]*)\]/)?.[1];
  assert.ok(list, "bannedClasses list not found");
  const banned = [...list.matchAll(/'([^']+)'|"([^"]+)"/g)].map((m) => m[1] ?? m[2]);
  // Regex literals, so this file does not trip the very lint rule it checks.
  assert.deepEqual(banned.filter((cls) => /^font-(?:extrabold|mono)$/.test(cls)), []);
  assert.equal(banned.filter((cls) => /^font-black$/.test(cls)).length, 1);
  assert.equal(banned.filter((cls) => /^rounded-md$/.test(cls)).length, 1);
});

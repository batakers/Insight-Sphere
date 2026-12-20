"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { COLOR_TOKENS } from "@/app/lib/colors";

/**
 * `<meta name="theme-color">` dari `viewport` di `app/layout.tsx` mengikuti
 * `prefers-color-scheme`. Tema aplikasi diganti lewat kelas `.dark`
 * (next-themes), jadi warna bar browser disamakan dengan tema yang dipilih:
 * bg.page terang `#FFFFFF`, gelap `#141416`. Diulang setiap pindah halaman,
 * karena Next menulis ulang tag metadata saat navigasi.
 */
export function useThemeColorSync() {
  const { resolvedTheme } = useTheme();
  const pathname = usePathname();

  useEffect(() => {
    if (!resolvedTheme) return;
    const color = resolvedTheme === "dark" ? COLOR_TOKENS["bg.page"].dark : COLOR_TOKENS["bg.page"].light;
    document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]').forEach((meta) => {
      meta.setAttribute("content", color);
    });
  }, [resolvedTheme, pathname]);
}

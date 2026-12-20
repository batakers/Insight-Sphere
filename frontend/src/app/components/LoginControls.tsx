"use client";

import { Globe2, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useTranslation } from "@/app/i18n";
import { useHydrated } from "@/app/hooks/useHydrated";
import { cn } from "@/app/lib/utils";

interface LoginControlsProps {
  className?: string;
}

const BUTTON =
  "pressable flex min-h-11 shrink-0 items-center justify-center rounded-full border border-border-input " +
  "text-text-primary hover:bg-text-primary/10 " +
  "outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

/**
 * Mode gelap dan bahasa di layar publik (masuk, lupa PIN, PIN baru,
 * undangan). Dipasang di panel merek arang oleh AuthScreen.
 *
 * Server tidak tahu tema pilihan pengguna, jadi ikon Matahari/Bulan dan
 * status tekan baru ditentukan setelah hidrasi. Sebelum itu tombol memakai
 * tempat kosong seukuran ikon, sehingga HTML server dan render pertama di
 * browser sama (tidak ada hydration mismatch).
 */
export function LoginControls({ className }: LoginControlsProps) {
  const { resolvedTheme, setTheme } = useTheme();
  const { lang, setLang, t } = useTranslation();
  const hydrated = useHydrated();
  const isDark = hydrated && resolvedTheme === "dark";

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <button
        type="button"
        onClick={() => setTheme(isDark ? "light" : "dark")}
        aria-label={t("common.toggle_dark_mode")}
        aria-pressed={hydrated ? isDark : undefined}
        title={t("common.toggle_dark_mode")}
        className={cn(BUTTON, "size-11")}
      >
        {hydrated ? (
          isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />
        ) : (
          <span className="size-4.5" aria-hidden="true" />
        )}
      </button>

      <button
        type="button"
        onClick={() => setLang(lang === "ID" ? "EN" : "ID")}
        aria-label={`${t("common.language")}: ${lang === "ID" ? t("common.indonesian") : t("common.english")}`}
        className={cn(BUTTON, "gap-2 px-3.5")}
      >
        <Globe2 className="size-4" aria-hidden="true" />
        <span className="text-small font-medium leading-none">{lang}</span>
      </button>
    </div>
  );
}

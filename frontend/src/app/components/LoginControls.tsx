"use client";

import { Globe2, Moon, Sun } from "lucide-react";
import { Button } from "@/app/components/ui/button";
import { Tip } from "@/app/components/ui/tooltip";
import { useTranslation } from "@/app/i18n";
import { useHydrated } from "@/app/hooks/useHydrated";
import { useThemeSwitch } from "@/app/hooks/useThemeSwitch";
import { cn } from "@/app/lib/utils";

interface LoginControlsProps {
  className?: string;
}

/** On the charcoal panel: only the line, no white fill. */
const BUTTON = "border-border-input bg-transparent hover:bg-text-primary/10";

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
  const theme = useThemeSwitch();
  const { lang, setLang, t } = useTranslation();
  const hydrated = useHydrated();
  const isDark = hydrated && theme.isDark;

  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Tip text={t("common.toggle_dark_mode")}>
        <Button
          variant="outline"
          size="icon"
          onClick={(event) => theme.toggle(event.currentTarget)}
          aria-label={t("common.toggle_dark_mode")}
          aria-pressed={hydrated ? isDark : undefined}
          className={BUTTON}
        >
          {hydrated ? (
            isDark ? <Sun className="size-4.5" aria-hidden="true" /> : <Moon className="size-4.5" aria-hidden="true" />
          ) : (
            <span className="size-4.5" aria-hidden="true" />
          )}
        </Button>
      </Tip>

      <Button
        variant="outline"
        onClick={() => setLang(lang === "ID" ? "EN" : "ID")}
        aria-label={`${t("common.language")}: ${lang === "ID" ? t("common.indonesian") : t("common.english")} (${lang})`}
        className={cn(BUTTON, "px-3.5")}
      >
        <Globe2 aria-hidden="true" />
        {lang}
      </Button>
    </div>
  );
}

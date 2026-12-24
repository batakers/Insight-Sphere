"use client";

import { useState } from "react";
import { Button } from "@/app/components/ui/button";
import { useTranslation } from "@/app/i18n";
import { parseDay, SHIFT_RULES } from "@/app/lib/shift-kas-view";

interface DayPickerProps {
  /** The WIB day on screen (YYYY-MM-DD). */
  day: string;
  today: string;
  onDay: (day: string) => void;
}

/** The day of a daily list, in the date field of the browser, and the way back to today. */
export function DayPicker({ day, today, onDay }: DayPickerProps) {
  const { t } = useTranslation();
  // What the field holds while it is not a usable day ("0002-12-18" on the way
  // to 2026, or empty). Leaving the field returns to the day on screen.
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <>
      <label className="flex min-h-11 max-w-full min-w-0 flex-[1_1_9.5rem] items-center gap-2 rounded-full border border-border-control bg-bg-field px-3.5 text-body text-text-primary focus-within:outline-2 focus-within:outline-focus-ring hover:bg-bg-muted md:flex-none">
        <span className="sr-only">{t("common.day")}</span>
        <input
          type="date"
          value={draft ?? day}
          min={SHIFT_RULES.firstDay}
          max={today}
          onChange={(event) => {
            const next = parseDay(event.target.value, today);
            setDraft(next ? null : event.target.value);
            if (next) onDay(next);
          }}
          onBlur={() => setDraft(null)}
          className="min-h-11 min-w-0 flex-1 border-0 bg-transparent text-body text-text-primary tabular-nums outline-none"
        />
      </label>
      {day !== today ? (
        <Button variant="outline" onClick={() => onDay(today)}>
          {t("common.today")}
        </Button>
      ) : null}
    </>
  );
}

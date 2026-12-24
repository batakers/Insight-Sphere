"use client";

import { Check } from "lucide-react";
import { useTranslation } from "@/app/i18n";
import { AUTH } from "@/app/lib/auth-screen";
import { cn } from "@/app/lib/utils";

interface PinChecksProps {
  label: string;
  items: { done: boolean; label: string }[];
}

/** What a new PIN must meet, ticked while it is typed. */
export function PinChecks({ label, items }: PinChecksProps) {
  const { t } = useTranslation();
  return (
    <ul className={AUTH.checks} aria-label={label}>
      {items.map((item) => (
        <li key={item.label} className={cn(AUTH.check, item.done ? AUTH.checkDone : AUTH.checkTodo)}>
          {item.done ? (
            <span className={AUTH.checkIconDone} aria-hidden="true">
              <Check className="size-3" strokeWidth={3} />
            </span>
          ) : (
            <span className={AUTH.checkIconTodo} aria-hidden="true" />
          )}
          <span>
            {item.label}
            <span className="sr-only">{item.done ? t("auth.newpin.check_done") : t("auth.newpin.check_todo")}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

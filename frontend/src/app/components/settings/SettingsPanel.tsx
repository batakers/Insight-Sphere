import type { ReactNode } from "react";
import type { LucideIcon } from "lucide-react";

interface SettingsPanelProps {
  icon: LucideIcon;
  title: string;
  body: string;
  children: ReactNode;
}

/** A tab of Pengaturan that explains one thing and offers the way to it. */
export function SettingsPanel({ icon: Icon, title, body, children }: SettingsPanelProps) {
  return (
    <div className="flex flex-col gap-4 md:p-2">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-bg-muted text-action-ink">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <h2 className="m-0 text-title font-medium">{title}</h2>
          <p className="mt-1 mb-0 text-body text-text-secondary">{body}</p>
        </div>
      </div>
      {children}
    </div>
  );
}

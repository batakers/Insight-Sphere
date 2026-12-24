import type { ComponentProps, ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/app/components/ui/button";

interface SubmitButtonProps extends Omit<ComponentProps<typeof Button>, "type" | "size"> {
  busy: boolean;
  /** Replaces the text while the server is busy. */
  busyLabel?: ReactNode;
}

/** The one button of a sign-in screen. */
export function SubmitButton({ busy, busyLabel, children, ...props }: SubmitButtonProps) {
  return (
    <Button type="submit" size="xl" className="w-full" disabled={busy} {...props}>
      {busy ? <Loader2 className="animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
      {busy && busyLabel ? busyLabel : children}
    </Button>
  );
}

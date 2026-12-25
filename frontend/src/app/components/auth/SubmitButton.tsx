import type { ComponentProps } from "react";
import { Button } from "@/app/components/ui/button";

/** The one button of a sign-in screen. */
export function SubmitButton({ busy, ...props }: Omit<ComponentProps<typeof Button>, "type" | "size">) {
  return <Button type="submit" size="xl" className="w-full" busy={busy} {...props} />;
}

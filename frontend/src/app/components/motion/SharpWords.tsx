import { MOTION_MS } from "@/app/lib/motion";

/**
 * Words that turn sharp one after another, like `RevealTitle`, but in CSS. The
 * sign-in pages use it: the server sends their text, so it must not wait for a
 * script to become visible.
 */
export function SharpWords({ text }: { text: string }) {
  return text.split(" ").flatMap((word, index) => [
    index > 0 ? " " : null,
    <span
      key={`${index}-${word}`}
      className="enter-sharp inline-block"
      style={{ animationDelay: `${index * MOTION_MS.stagger}ms` }}
    >
      {word}
    </span>,
  ]);
}

import { clsx, type ClassValue } from "clsx"
import { extendTailwindMerge } from "tailwind-merge"

// Teach tailwind-merge the Ritma theme names from src/styles/theme.css.
// Without this, `text-body` looks like a text color and `cn(T.body,
// "text-text-secondary")` would drop the font size.
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: [
        "display-xl",
        "display-lg",
        "display-md",
        "number-kpi",
        "title",
        "body-lg",
        "body",
        "small",
        "caption",
        "micro",
        "mono",
      ],
      shadow: ["e1", "e2", "e3"],
      font: ["display"],
    },
  },
})

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

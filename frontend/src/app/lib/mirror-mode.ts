/**
 * Mode Cermin: kapan Esc mengakhiri Mode Cermin (MirrorModeBanner).
 *
 * Esc hanya mengakhiri Mode Cermin kalau belum dipakai elemen lain:
 *   - menu, dialog, atau pencarian Ctrl K yang menutup dengan Esc menandai
 *     event itu (`preventDefault`), jadi `defaultPrevented` bernilai true;
 *   - Esc saat mengetik di kolom isian tidak dihitung.
 *
 * File ini tanpa import, jadi `node --test` bisa memuatnya langsung.
 */

interface KeyEventLike {
  readonly key: string;
  readonly defaultPrevented: boolean;
  readonly target: unknown;
}

interface ElementLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
}

const EDITABLE_TAGS = new Set(["input", "textarea", "select"]);

export function isMirrorExitKey(event: KeyEventLike): boolean {
  if (event.key !== "Escape") return false;
  if (event.defaultPrevented) return false;
  const target = event.target as ElementLike | null;
  const tag = target?.tagName?.toLowerCase();
  if (tag && EDITABLE_TAGS.has(tag)) return false;
  if (target?.isContentEditable) return false;
  return true;
}

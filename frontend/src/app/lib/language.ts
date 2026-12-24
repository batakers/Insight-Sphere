/**
 * Bahasa yang dipilih, disimpan di browser ini supaya tidak kembali ke bahasa
 * Indonesia setiap kali halaman dimuat ulang. Server selalu mulai dari "ID".
 */
export type Language = "ID" | "EN";

const LANGUAGE_KEY = "ritma_language";
const listeners = new Set<() => void>();
/** Juga di memori: mode privat bisa menolak localStorage. */
let chosen: Language | null = null;

export function readLanguage(): Language {
  if (chosen === null) {
    try {
      chosen = window.localStorage.getItem(LANGUAGE_KEY) === "EN" ? "EN" : "ID";
    } catch {
      chosen = "ID";
    }
  }
  return chosen;
}

export const serverLanguage = (): Language => "ID";

export function chooseLanguage(lang: Language): void {
  chosen = lang;
  try {
    window.localStorage.setItem(LANGUAGE_KEY, lang);
  } catch {
    // Penyimpanan diblokir: pilihannya berlaku sampai halaman ditutup.
  }
  for (const listener of listeners) listener();
}

export function onLanguageChange(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Kabar sesi antar tab di browser yang sama. Tanpa ini, tab lain tetap menampilkan
 * data akun yang sudah keluar, atau data akun lama setelah orang lain masuk.
 */
const CHANNEL = "ritma-sesi";

export type SessionNews = { kind: "out" } | { kind: "in"; username: string };

export function announceSession(news: SessionNews): void {
  if (typeof BroadcastChannel === "undefined") return;
  const channel = new BroadcastChannel(CHANNEL);
  channel.postMessage(news);
  channel.close();
}

export function listenToSession(handle: (news: SessionNews) => void): () => void {
  if (typeof BroadcastChannel === "undefined") return () => {};
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = (event: MessageEvent<SessionNews>) => handle(event.data);
  return () => channel.close();
}

/** `me` is who this tab shows. The tab that sent the news hears it too, but shows nobody by then. */
export function sessionNewsAction(
  me: { username: string } | null | undefined,
  news: SessionNews,
): "ignore" | "leave" | "reload" {
  if (!me) return "ignore";
  if (news.kind === "out") return "leave";
  return news.username === me.username ? "ignore" : "reload";
}

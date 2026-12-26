/**
 * Link of a notification, only when it opens a page of this app (backend
 * `NotificationCreate.action_link` has the same rule). `//host`, `/\host`, and
 * anything with a space or a control character could leave the app or run a
 * script. No imports, so `node --test` can load this file.
 */
export function insideAppLink(link: string | null | undefined): string | undefined {
  return link && /^\/([^/\\\s][^\\\s]*)?$/.test(link) ? link : undefined;
}

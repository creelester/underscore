/**
 * Reading Spotify's 403. Shared by both connectors and by nothing else: the app-token
 * client and the reader-token client must never share a token, but they do face the same
 * refusal, which Spotify answers in plain text rather than its usual JSON envelope.
 */

/** Bounded because it goes to the log as a cause, and it is a body we did not write. */
export function refusalDetail(data: unknown): string | undefined {
  const text = typeof data === "string" ? data.trim() : undefined;
  return text && text.length <= 300 ? text : undefined;
}

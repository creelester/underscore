import type { ApiError as ApiErrorBody, ErrorCode } from "@underscore/shared";

/**
 * Statuses from the error code reference in the API design doc. Here rather than at
 * each throw site so one code cannot go out at two statuses.
 */
const STATUS_BY_CODE: Record<ErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHORIZED: 401,
  SPOTIFY_TOKEN_EXPIRED: 401,
  FORBIDDEN: 403,
  BOOK_NOT_FOUND: 404,
  PLAYLIST_NOT_FOUND: 404,
  EMAIL_EXISTS: 409,
  SPOTIFY_NOT_LINKED: 409,
  SPOTIFY_APP_BLOCKED: 502,
  YOUTUBE_QUOTA_SPENT: 503,
  RATE_LIMITED: 429,
  UPSTREAM_UNAVAILABLE: 502,
};

/**
 * Safe to render to the client as the documented envelope. Anything else thrown is a
 * bug, and app.ts renders it as an opaque 500 — a message we did not write is one we
 * have not checked for leaking internals.
 */
export class ApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly retryable: boolean;

  constructor(code: ErrorCode, message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = "ApiError";
    this.code = code;
    this.status = STATUS_BY_CODE[code];
    // Every other code describes something the client must change before retrying.
    // RATE_LIMITED is deliberately not retryable: the flag drives React Query's automatic
    // retry, which would go straight back into the same limit.
    this.retryable = code === "UPSTREAM_UNAVAILABLE";
  }

  toBody(): ApiErrorBody {
    return { code: this.code, message: this.message, retryable: this.retryable };
  }

  static invalidInput(message: string) {
    return new ApiError("INVALID_INPUT", message);
  }

  static bookNotFound(message = "Book not found") {
    return new ApiError("BOOK_NOT_FOUND", message);
  }

  static playlistNotFound(message = "Playlist not found") {
    return new ApiError("PLAYLIST_NOT_FOUND", message);
  }

  static forbidden(message = "You do not have access to this resource") {
    return new ApiError("FORBIDDEN", message);
  }

  static spotifyNotLinked(message = "Connect Spotify to put this playlist in your account") {
    return new ApiError("SPOTIFY_NOT_LINKED", message);
  }

  static spotifyTokenExpired(message = "Your Spotify connection has lapsed. Connect it again.") {
    return new ApiError("SPOTIFY_TOKEN_EXPIRED", message);
  }

  /**
   * Spotify refusing the app itself, not one reader — it answers catalogue search 403
   * when the account that owns the app has no Premium. No reader can clear it, so it is
   * not retryable and connecting an account does not help.
   */
  static spotifyAppBlocked(detail?: string) {
    // Spotify's own wording names the app owner's subscription, which a reader would
    // read as a demand on them. It goes to the log as the cause instead.
    return new ApiError(
      "SPOTIFY_APP_BLOCKED",
      "Spotify is not answering catalogue searches right now. That is on our side, not yours.",
      { cause: detail },
    );
  }

  /**
   * YouTube allows the whole project 100 searches a day, in a bucket of its own. Not
   * retryable: the limit resets at midnight Pacific, so a retry walks straight back in.
   */
  static youtubeQuotaSpent() {
    return new ApiError(
      "YOUTUBE_QUOTA_SPENT",
      "YouTube has answered all it will today. The Find link on each track still works.",
    );
  }

  static rateLimited(message = "Too many requests. Try again later.") {
    return new ApiError("RATE_LIMITED", message);
  }

  static upstreamUnavailable(message: string, cause?: unknown) {
    return new ApiError("UPSTREAM_UNAVAILABLE", message, { cause });
  }
}

export function isApiError(err: unknown): err is ApiError {
  return err instanceof ApiError;
}

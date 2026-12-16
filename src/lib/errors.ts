/**
 * Extracts a safe, actionable error message from Supabase Auth / PostgREST
 * error objects (which are plain objects, not always `instanceof Error`),
 * Errors, or unknown rejections without exposing sensitive credentials.
 */
export function extractErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message.trim()) {
    return err.message;
  }
  if (err && typeof err === "object") {
    const rec = err as Record<string, unknown>;
    const msg =
      typeof rec.message === "string" && rec.message.trim()
        ? rec.message.trim()
        : typeof rec.error_description === "string" && rec.error_description.trim()
          ? rec.error_description.trim()
          : typeof rec.error === "string" && rec.error.trim()
            ? rec.error.trim()
            : null;
    if (msg) {
      const code =
        typeof rec.code === "string" && rec.code.trim() ? ` (${rec.code.trim()})` : "";
      return `${msg}${code}`;
    }
  }
  if (typeof err === "string" && err.trim()) {
    return err.trim();
  }
  return fallback;
}

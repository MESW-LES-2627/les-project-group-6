/**
 * "host:port/database" of a connection string, for scripts that write to a database to say
 * which one before they start. Never includes the user or password. Throws when the URL is
 * missing (so a script never falls back to a default database) or cannot be parsed.
 */
export function databaseTarget(url: string | undefined): string {
  if (!url?.trim()) {
    throw new Error('DATABASE_URL is not set; point it at the database to change.');
  }
  let parsed: URL;
  try {
    parsed = new URL(url.trim());
  } catch {
    // The URL is not echoed: it may hold the password.
    throw new Error('DATABASE_URL is not a valid URL.');
  }
  return `${parsed.host}${parsed.pathname}`;
}

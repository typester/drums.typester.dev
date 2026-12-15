// A publisher's name on this site. Latin letters, digits, "_" and "-" only, as Clerk's usernames, so that
// look-alike letters from other scripts can't pass for someone else's name. Unique regardless of case.
export const USER_NAME = { min: 3, max: 30 } as const;

const ALLOWED = /^[A-Za-z0-9_-]+$/;

export function userNameProblem(name: string): string | null {
  if (name.length < USER_NAME.min) return `Use at least ${USER_NAME.min} characters`;
  if (name.length > USER_NAME.max) return `Use ${USER_NAME.max} characters at most`;
  if (!ALLOWED.test(name)) return "Use letters, digits, _ and - only";
  return null;
}

export function userNameKey(name: string): string {
  return name.toLowerCase();
}

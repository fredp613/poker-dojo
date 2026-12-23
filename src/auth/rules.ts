/** Kept simple on purpose: a passkey is always required as well, so the password is only half of signing in. */
export const MIN_PASSWORD = 8;

export function usernameProblem(u: string): string | null {
  if (u.length < 2) return 'Pick a username with at least 2 characters.';
  if (!/^[\p{L}\p{N}_.@+-]{2,64}$/u.test(u)) return 'Use letters, numbers or an email address, with no spaces.';
  if (u.toLowerCase() === 'root') return 'That name is reserved. Pick another.';
  return null;
}
export function passwordProblem(p: string): string | null {
  if (p.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters. You have ${p.length}.`;
  if (p.length > 200) return 'Keep it under 200 characters.';
  return null;
}

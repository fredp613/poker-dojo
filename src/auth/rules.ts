export function usernameProblem(u: string): string | null {
  if (!/^[A-Za-z0-9_.-]{3,24}$/.test(u)) return 'Use 3 to 24 letters, numbers, dots, dashes or underscores.';
  if (u.toLowerCase() === 'root') return 'That name is reserved. Pick another.';
  return null;
}
export function passwordProblem(p: string, username = ''): string | null {
  if (p.length < 12) return 'Use at least 12 characters. A short sentence works well.';
  if (p.length > 200) return 'Keep it under 200 characters.';
  if (username && p.toLowerCase().includes(username.toLowerCase())) return 'Leave your username out of the password.';
  if (new Set(p).size < 5) return 'Mix in a few more different characters.';
  return null;
}

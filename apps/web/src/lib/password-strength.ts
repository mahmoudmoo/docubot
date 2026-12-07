export type PasswordStrength = 'empty' | 'weak' | 'fair' | 'strong';

/**
 * A deliberately simple, explainable strength hint (not a security control: the API enforces
 * the real policy). Length matters most; mixing character classes adds a little.
 */
export function passwordStrength(password: string): PasswordStrength {
  if (password.length === 0) return 'empty';
  const classes = [/[a-z؀-ۿ]/, /[A-Z]/, /\d/, /[^\p{L}\d]/u].filter((re) =>
    re.test(password),
  ).length;
  const score = password.length + classes * 3;
  if (password.length < 8 || score < 14) return 'weak';
  return score < 22 ? 'fair' : 'strong';
}

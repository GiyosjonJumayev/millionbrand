/**
 * Password rules: at least 8 characters, not one of the passwords attackers try first, and
 * not the account's own email or name. Long passphrases are welcome; there is no upper-case
 * or symbol rule, which mostly produces "Password1!".
 */
const COMMON = new Set([
  "password", "password1", "password12", "password123", "password1234", "passw0rd", "p@ssw0rd", "p@ssword",
  "12345678", "123456789", "1234567890", "12345678910", "87654321", "11111111", "00000000", "88888888", "12121212",
  "qwerty123", "qwertyui", "qwertyuiop", "qwerty12", "1q2w3e4r", "1q2w3e4r5t", "1qaz2wsx", "zaq12wsx", "asdfghjk",
  "abc12345", "abcd1234", "iloveyou", "sunshine", "princess", "football", "baseball", "superman", "letmein1",
  "welcome1", "welcome123", "admin123", "administrator", "changeme", "trustno1", "dragon12", "monkey12",
  "11223344", "123123123", "123qweasd", "qweasdzxc", "aa123456", "a1234567", "q1w2e3r4", "starwars",
  "millionbrands", "milliondollar", "toshkent", "tashkent", "uzbekistan", "parol123", "parol1234", "пароль123", "йцукенгш",
]);

export function passwordProblem(password: string, email = "", name = ""): string | null {
  const p = String(password ?? "");
  if (p.length < 8) return "Use at least 8 characters for your password.";
  if (p.length > 200) return "Use at most 200 characters for your password.";
  const low = p.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(p) || /^(0123456789|123456789|abcdefgh)/.test(low)) return "This password is too easy to guess. Try a short phrase instead.";
  const local = email.toLowerCase().split("@")[0];
  if ((local.length >= 4 && low.includes(local)) || (name.trim().length >= 4 && low === name.trim().toLowerCase())) return "Don't use your email or name as your password.";
  return null;
}

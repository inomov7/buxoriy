// Brauzerda ham, serverda ham ishlaydi (Web Crypto)
const ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"; // o, l, i, 0, 1 yo'q — SMS'da adashmaslik uchun

/** O'qilishi oson, lekin taxmin qilib bo'lmaydigan parol: "kq7m-p3xa" (≈40 bit). */
export function generatePassword(): string {
  const bytes = new Uint8Array(8);
  globalThis.crypto.getRandomValues(bytes);
  const chars = Array.from(bytes, (b) => ALPHABET[b % ALPHABET.length]);
  return `${chars.slice(0, 4).join("")}-${chars.slice(4).join("")}`;
}

export function generatePasswords(count: number): string[] {
  return Array.from({ length: count }, generatePassword);
}

const WEAK = new Set([
  "study123", "talim2026", "alif777", "student1", "ilm2026", "bilim123", "ustoz2026",
  "teacher777", "123456", "12345678", "password", "qwerty", "11111111",
]);

/** Admin kiritgan parolni tekshirish. Xato matni yoki null. */
export function passwordProblem(password: string): string | null {
  if (password.length < 8) return "Parol kamida 8 ta belgidan iborat bo'lishi kerak";
  if (password.length > 128) return "Parol juda uzun";
  if (WEAK.has(password.toLowerCase())) return "Bu parol juda oddiy — boshqasini tanlang";
  return null;
}

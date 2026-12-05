const RESERVED_WORDS = /\b(admin|administrator|moderator|staff|support)\b/;
const RESERVED_BRANDS = /openappstore|systembydesign/;

/** Names that could pass as the store or its editors. */
export function isReservedDisplayName(name: string): boolean {
  const words = name.normalize("NFKC").toLowerCase().replace(/[^\p{L}]+/gu, " ");
  return RESERVED_WORDS.test(words) || RESERVED_BRANDS.test(words.replaceAll(" ", ""));
}

const EMAIL_ADDRESS = /\S@\S+\.\S/;

/** Public reviewer name, taken from the verified ID token and never the email. */
export function reviewDisplayName(tokenName: unknown): string {
  const name = typeof tokenName === "string" ? tokenName.trim().slice(0, 80).trim() : "";
  return name && !EMAIL_ADDRESS.test(name) && !isReservedDisplayName(name) ? name : "Member";
}

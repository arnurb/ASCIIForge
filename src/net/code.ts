/**
 * Join codes: short, easy to read aloud and type. The alphabet leaves out
 * look-alikes (0/O, 1/I/L), so 6 characters give about 887 million codes.
 */
export const JOIN_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const JOIN_CODE_LENGTH = 6;

/** A new random join code, e.g. "K7QX2M". `random` returns floats in [0, 1). */
export function makeJoinCode(random: () => number, length = JOIN_CODE_LENGTH): string {
  let code = '';
  for (let i = 0; i < length; i++) code += JOIN_ALPHABET[Math.floor(random() * JOIN_ALPHABET.length)]!;
  return code;
}

/**
 * Clean up a typed code: upper case, with spaces and dashes removed.
 * Returns undefined when it is not a valid code.
 */
export function parseJoinCode(typed: string, length = JOIN_CODE_LENGTH): string | undefined {
  const code = typed.toUpperCase().replace(/[\s\-_.]/g, '');
  if (code.length !== length) return undefined;
  for (const ch of code) if (!JOIN_ALPHABET.includes(ch)) return undefined;
  return code;
}

/** "K7QX2M" shown as "K7Q-X2M". */
export function formatJoinCode(code: string): string {
  const half = Math.ceil(code.length / 2);
  return `${code.slice(0, half)}-${code.slice(half)}`;
}

/** A random id for a peer or an instance of one, 12 characters. */
export function makePeerId(random: () => number): string {
  return makeJoinCode(random, 12).toLowerCase();
}

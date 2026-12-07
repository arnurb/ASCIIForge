/** One credits line: a role label shown as written, and the people in it. */
export interface CreditLine {
  role: string;
  names: string[];
}
export type Credits = CreditLine[];

/** Credits as text lines: "Role: name, name". */
export function formatCredits(credits: Credits): string[] {
  return credits.map((c) => `${c.role}: ${c.names.join(', ')}`);
}

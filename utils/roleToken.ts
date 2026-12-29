import { rolePath } from './rolePaths';

/* ------------------------------------------------------------------
   The links made for a job application: /for/<company>?t=<token>.

   Nothing is stored anywhere, so the token is all there is: who the page
   is for and which evidence to show. Anyone can write one, so it is read
   as what it is, a stranger's input. A token is only accepted if the
   builder would have made exactly that one from what it says: anything
   over length, out of shape, with markup or a web address in the wrong
   place, or damaged on its way, reads as no token at all.

   "1" + check (3) + base64url of
     [how many][3 bytes for each piece of evidence][company \n role \n note]

   Evidence travels as a short code of its id (utils/evidence.ts), so an
   id that has gone from content.json is one the page skips. A change to
   any of this needs a new version, or it breaks links already sent.
   ------------------------------------------------------------------ */

const version = '1';

export const roleLimits = {
  company: 48,
  role: 64,
  note: 140,
  evidence: { min: 3, max: 6 },
} as const;

/** Every text at its longest, in the widest characters, comes to under this */
const maxToken = 1500;

export interface RoleLink {
  company: string;
  role: string;
  /** One line from Lewis, '' for none */
  note: string;
  /** Codes of the evidence to show, in order (evidenceCode) */
  evidence: string[];
}

export type RoleField = 'company' | 'role' | 'note' | 'evidence';

/* ----------------------------------- Text ----------------------------------- */

/**
 * One line of plain text: no markup, no control characters, nothing
 * invisible (which could reverse the line, or hide words in it), and no
 * letter piled high with accents
 */
export const tidy = (value: string) =>
  value
    .normalize('NFC')
    .replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' ')
    .replace(/[<>\p{Cf}\p{Co}\p{Cs}]/gu, '')
    .replace(/(\p{M}{3})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();

/** Characters as a reader counts them, or near enough: an emoji is one */
export const lengthOf = (text: string) => [...text].length;

const scheme = /:\/\/|\bwww\.|\b(?:mailto|javascript|data|tel):/i;
const domains = /[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.\p{L}{2,}(?![\p{L}\d])/giu;
/** Names that only look like addresses: Next.js, ASP.NET */
const notAnAddress = /^(?:[^.]+\.(?:js|ts|jsx|tsx)|(?:asp|ado|vb)\.net)$/i;

/** The web address in a line of text, if it holds one */
export const webAddressIn = (text: string) =>
  scheme.exec(text)?.[0] ??
  [...text.matchAll(domains)].map(([name]) => name).find((name) => !notAnAddress.test(name)) ??
  null;

/** What is wrong with a link's details, field by field; empty when it can be made */
export function roleProblems({ company, role, note, evidence }: RoleLink) {
  const problems: Partial<Record<RoleField, string>> = {};
  const tooLong = (text: string, limit: number) =>
    lengthOf(text) > limit && `Keep it to ${limit} characters: it has ${lengthOf(text)}`;
  const address = (text: string) => {
    const found = webAddressIn(text);
    return found && `Leave out web addresses: “${found}” reads as one`;
  };

  // A company can be called Booking.com, so only a whole address is refused there
  const inCompany =
    (!company && 'Say which company it is for') ||
    tooLong(company, roleLimits.company) ||
    (scheme.test(company) && 'The company’s name, not its web address');
  const inRole =
    (!role && 'Say which job it is') || tooLong(role, roleLimits.role) || address(role);
  const inNote = tooLong(note, roleLimits.note) || address(note);
  const { min, max } = roleLimits.evidence;
  const inEvidence =
    (evidence.length < min && `Pick at least ${min} pieces of evidence`) ||
    (evidence.length > max && `Pick ${max} pieces of evidence at most`) ||
    (new Set(evidence).size !== evidence.length && 'Each piece of evidence goes in once');

  if (inCompany) problems.company = inCompany;
  if (inRole) problems.role = inRole;
  if (inNote) problems.note = inNote;
  if (inEvidence) problems.evidence = inEvidence;
  return problems;
}

/* ----------------------------------- Bytes ----------------------------------- */

const toText = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_')
    .replace(/=+$/, '');

const toBytes = (text: string) =>
  Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0));

/** FNV-1a: small, and the same everywhere. It catches damage, it is no secret */
function hash(text: string) {
  let h = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) h = Math.imul(h ^ byte, 0x01000193) >>> 0;
  return h;
}

/** A number's low bits as base64url digits, six to each */
const digits = (value: number, count: number) => {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
  return Array.from({ length: count }, (_, i) => alphabet[(value >>> (6 * i)) & 63]).join('');
};

/** The four characters a piece of evidence is known by in a link */
export function evidenceCode(id: string) {
  const h = hash(id);
  return digits((h ^ (h >>> 24)) & 0xffffff, 4);
}

const check = (body: string) => {
  const h = hash(version + body);
  return digits((h ^ (h >>> 18)) & 0x3ffff, 3);
};

/* ----------------------------------- Tokens ----------------------------------- */

/** The token for a link, or null if its details don't pass (roleProblems says why) */
export function encodeRoleToken(details: RoleLink): string | null {
  const link: RoleLink = {
    company: tidy(details.company),
    role: tidy(details.role),
    note: tidy(details.note),
    evidence: details.evidence,
  };
  if (Object.keys(roleProblems(link)).length) return null;
  if (!link.evidence.every((code) => /^[\w-]{4}$/.test(code))) return null;
  const text = new TextEncoder().encode([link.company, link.role, link.note].join('\n'));
  const codes = link.evidence.flatMap((code) => [...toBytes(code)]);
  const body = toText(Uint8Array.from([link.evidence.length, ...codes, ...text]));
  return version + check(body) + body;
}

/** What a token says, or null for one the builder didn't make */
export function decodeRoleToken(token: unknown): RoleLink | null {
  if (typeof token !== 'string' || token.length > maxToken) return null;
  if (!/^1[\w-]{8,}$/.test(token)) return null;
  try {
    const bytes = toBytes(token.slice(4));
    const [count] = bytes;
    const start = 1 + count * 3;
    const evidence = Array.from({ length: count }, (_, i) =>
      toText(bytes.slice(1 + i * 3, 4 + i * 3))
    );
    const lines = new TextDecoder('utf-8', { fatal: true }).decode(bytes.slice(start)).split('\n');
    if (lines.length !== 3) return null;
    const [company, role, note] = lines;
    const link = { company, role, note, evidence };
    // Made again from what it says, it has to come out the same
    return encodeRoleToken(link) === token ? link : null;
  } catch {
    return null;
  }
}

/* ----------------------------------- Addresses ----------------------------------- */

/** The readable part of the address. Only for people: the page goes by the token */
export function companySlug(company: string) {
  const slug = company
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .slice(0, 32)
    .replace(/^-+|-+$/g, '');
  // /for/new is the builder's own
  return slug === 'new' ? 'new-company' : slug || 'you';
}

/** The link's path and query, or null if its details don't pass */
export function roleHref(link: RoleLink) {
  const token = encodeRoleToken(link);
  return token && `${rolePath}/${companySlug(link.company)}?t=${token}`;
}

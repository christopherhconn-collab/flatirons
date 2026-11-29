/**
 * Who may open a move. Pure functions — the Supabase-aware plumbing that
 * feeds them lives in `src/lib/auth.ts`, kept separate so this file can be
 * unit-tested without a session or a network.
 *
 * The rule is deliberately small: a signed-in visitor may open `/move/[id]`
 * when their email is the one on the job, or when they are staff. Email is
 * the join key because it is the one identifier both sides already have —
 * the booking wrote it on the job, and the magic link proved the visitor
 * owns it. No account table, no linking step, nothing to forget to clean up.
 */

/**
 * `STAFF_EMAILS`, parsed: comma-separated, case-insensitive, whitespace
 * forgiven. Unset means no staff — not everyone.
 */
export function parseStaffEmails(raw: string | undefined): ReadonlySet<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e.includes("@")),
  );
}

/** Case- and whitespace-insensitive email equality. */
export function sameEmail(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/**
 * May `sessionEmail` open a job addressed to `jobEmail`?
 *
 * A null session may open nothing — the caller decides whether that means
 * "redirect to /login" (pages) or "refuse" (actions).
 */
export function canOpenMove(
  sessionEmail: string | null,
  jobEmail: string,
  staff: ReadonlySet<string>,
): boolean {
  if (!sessionEmail) return false;
  const email = sessionEmail.trim().toLowerCase();
  return staff.has(email) || sameEmail(email, jobEmail);
}

/**
 * Where may an auth flow return to? Only same-origin paths — anything else
 * collapses to the portal root. `//evil.example` is a protocol-relative URL,
 * which is why the check is "one slash, then not a slash".
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/";
  return raw;
}

/** The employee surfaces. Everything else on the site is customer-facing. */
const STAFF_PREFIXES = ["/office", "/dispatch"] as const;

/**
 * Is this path an employee surface?
 *
 * Only used for wording — `/login` is one door, and an office manager sent
 * there from `/office` should not be told to use "the same email you booked
 * with". Authorization is `requireStaffAccess`, never this.
 *
 * Matches the prefix or a child of it, so `/officer` is not `/office`. The
 * query string is cut off first because `next` carries one: the office board
 * keeps its search and stage filter in the URL.
 */
export function isStaffPath(raw: string): boolean {
  const path = raw.split(/[?#]/)[0];
  return STAFF_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * The state of the employee gate, which has three cases and not two — the
 * middle one is the whole reason this exists.
 *
 *   open    Auth is unconfigured, so `requireStaffAccess` returns early and
 *           /office is readable by anyone who knows the URL. The prototype
 *           default, and invisible from inside: the board looks the same
 *           signed in as it does to a stranger.
 *   locked  Auth is on but STAFF_EMAILS is empty, so nobody is staff and
 *           every employee gets a bare 404. Unset deliberately does not mean
 *           everyone (see `parseStaffEmails`), which is the safe reading and
 *           also an easy way to lock the office out of its own board.
 *   ready   Auth is on and somebody is on the list.
 *
 * Pure so both the staff pages and /login can render the same sentence.
 */
export type StaffGate =
  | { kind: "open"; note: string }
  | { kind: "locked"; note: string }
  | { kind: "ready" };

export function staffGate(authOn: boolean, staffCount: number): StaffGate {
  if (!authOn) {
    return {
      kind: "open",
      note:
        "This board has no sign-in. Anyone who knows the address can open it " +
        "and read every customer's name, phone number and address. Set " +
        "NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY and " +
        "STAFF_EMAILS, then redeploy.",
    };
  }
  if (staffCount === 0) {
    return {
      kind: "locked",
      note:
        "Staff sign-in is switched on but STAFF_EMAILS is empty, so no one " +
        "is staff and the office board refuses everybody. Add the employees' " +
        "addresses to STAFF_EMAILS and redeploy.",
    };
  }
  return { kind: "ready" };
}

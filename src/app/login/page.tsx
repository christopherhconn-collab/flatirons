import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { LogoLockup } from "@/components/logo";
import { PHONE, PHONE_HREF } from "@/lib/site";
import { isStaffPath, safeNextPath } from "@/lib/access";
import { authEnabled, sessionEmail, staffGateState } from "@/lib/auth";
import { sendMagicLink, signInWithGitHub } from "./actions";

export const metadata: Metadata = {
  title: "Sign in — Flatirons Movers",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

const ERRORS: Record<string, string> = {
  email: "That doesn't look like an email address — check it and try again.",
  send: "The sign-in email couldn't be sent just now. Wait a minute and try again.",
  github: "GitHub sign-in couldn't start. Try again, or use the email link.",
  link: "That sign-in link has expired or was already used. Request a fresh one below.",
};

/**
 * The door — to the customer portal and to the employee portal both.
 *
 * Everyone gets a magic link. Customers are homeowners mid-move and a
 * password is a support call waiting to happen; employees are a four-person
 * office with no appetite for another credential, and a link to a work
 * address proves the same thing a password would. GitHub is kept as a second
 * staff route for whoever already has an account. All of them come back
 * through /auth/callback and land on `next`.
 *
 * One page, two sets of words: `next` says which side of the business is
 * knocking, and an office manager bounced here from /office should not be
 * told to use the email they booked with. The gate itself does not care —
 * `requireStaffAccess` re-decides on the way back in.
 */
export default async function LoginPage(props: PageProps<"/login">) {
  // With auth unconfigured the portal is open and this page has no job.
  if (!authEnabled()) redirect("/");

  const params = await props.searchParams;
  const next = safeNextPath(
    typeof params.next === "string" ? params.next : null,
  );
  const sent = typeof params.sent === "string" ? params.sent : null;
  const error =
    typeof params.error === "string" ? (ERRORS[params.error] ?? null) : null;
  const staff = isStaffPath(next);

  // Auth on with an empty STAFF_EMAILS admits nobody, and the refusal is a
  // bare 404 on the far side. This is the only screen the locked-out
  // employee reaches, so it is the only place the reason can be said.
  const gate = staffGateState();
  const locked = staff && gate.kind === "locked" ? gate.note : null;

  // Already signed in — nothing to do here. Wrong-account cases are handled
  // by the portal itself; re-signing-in requires signing out first.
  if (await sessionEmail()) redirect(next);

  return (
    <div className="bg-desk flex min-h-dvh justify-center px-4 py-[26px]">
      <div className="w-full max-w-[414px]">
        <div className="bg-ink px-[22px] pt-6 pb-7">
          <LogoLockup markWidth={28} wordSize={13} subSize={7} gap={9} tone="dark" />
          <h1 className="display text-paper mt-5 text-[28px] leading-[1.05]">
            {staff ? "Sign in to the office" : "Sign in to your move"}
          </h1>
          <p className="text-cream-muted mt-2 text-[13.5px] leading-[1.55]">
            {staff ? (
              <>
                Employees only. We&rsquo;ll email a sign-in link — no password
                to remember. Use your Flatirons work address.
              </>
            ) : (
              <>
                We&rsquo;ll email you a sign-in link — no password to
                remember. Use the same email you booked with.
              </>
            )}
          </p>
        </div>

        <div className="bg-paper px-[22px] py-6">
          {locked && (
            <p
              role="alert"
              className="border-line-strong bg-olive-tint text-ink mb-5 border p-3 text-[13.5px] leading-[1.5]"
            >
              <strong className="font-semibold">
                Nobody can sign in yet.
              </strong>{" "}
              {locked}
            </p>
          )}

          {error && (
            <p
              role="alert"
              className="border-line-strong bg-olive-tint text-ink mb-5 border p-3 text-[13.5px] leading-[1.5]"
            >
              {error}
            </p>
          )}

          {sent ? (
            <>
              <p className="text-olive mb-2 text-[10px] leading-none font-medium tracking-[0.2em] uppercase">
                Check your email
              </p>
              <p className="text-ink mb-1 text-[15px] leading-[1.55]">
                A sign-in link is on its way to{" "}
                <strong className="font-semibold">{sent}</strong>.
              </p>
              <p className="text-ink-muted text-[13.5px] leading-[1.55]">
                It signs you in on the device that opens it, so it&rsquo;s
                fine to tap it on your phone. Wrong address?{" "}
                <Link
                  href={`/login?next=${encodeURIComponent(next)}`}
                  className="underline"
                >
                  Start over
                </Link>
                .
              </p>
            </>
          ) : (
            <>
              <form action={sendMagicLink}>
                <input type="hidden" name="next" value={next} />
                <label className="block">
                  <span className="text-label text-ink-muted mb-1.5 block">
                    Email address
                  </span>
                  <input
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    className="border-line-strong bg-bg mb-3.5 w-full border p-3 text-[14.5px]"
                  />
                </label>
                <button
                  type="submit"
                  className="bg-olive text-paper text-btn-sm interactive w-full px-6 py-3.5 text-[13px]"
                >
                  Email me a sign-in link
                </button>
              </form>

              <div className="my-6 flex items-center gap-3">
                <span className="bg-line h-px flex-1" />
                {/* On the staff door the whole page is already staff, so the
                    rule marks an alternative rather than an audience. */}
                <span className="text-ink-quiet text-[10px] leading-none font-medium tracking-[0.2em] uppercase">
                  {staff ? "Or" : "Flatirons staff"}
                </span>
                <span className="bg-line h-px flex-1" />
              </div>

              <form action={signInWithGitHub}>
                <input type="hidden" name="next" value={next} />
                <button
                  type="submit"
                  className="bg-ink text-paper text-btn-sm interactive w-full px-6 py-3.5 text-[13px]"
                >
                  Sign in with GitHub
                </button>
              </form>
            </>
          )}
        </div>

        <p className="text-ink-muted mt-4 text-center text-[12.5px]">
          {staff ? (
            // A new hire's address has to be added to STAFF_EMAILS before the
            // link admits them, and the link itself gives no hint of that: it
            // arrives, it works, and the board 404s. Say where to go.
            <>Link works but the board still says not found? Ask the owner to add your address to the staff list.</>
          ) : (
            <>
              Booked by phone and not sure which email we have?{" "}
              <a href={PHONE_HREF} className="underline">
                {PHONE}
              </a>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

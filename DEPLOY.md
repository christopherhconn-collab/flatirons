# Deploying

Vercel runs the app; Supabase holds the database. The app itself needs no
Supabase API keys — it speaks plain Postgres over `DATABASE_URL`, so the only
things that cross the wire are the two connection strings.

Order matters: schema first, then the app. The build prerenders the home page,
and that page reads real crew capacity, so a deploy against an empty database
fails the build rather than serving a broken page.

## What you need

- This repo cloned locally, `npm install` run, on the commit you are deploying.
- A Supabase project (free tier is fine).
- A Vercel account connected to the GitHub account that owns this repo.

## 1. Put the schema on Supabase

From the dashboard, **Connect** (top of the project page), and take two
strings — both from the pooler, and only the port differs:

| Goes in | Labelled | Port |
| --- | --- | --- |
| `DATABASE_URL` | Transaction pooler | 6543 |
| `DIRECT_URL` | Session pooler | 5432 |

Skip the one labelled "Direct connection" (`db.<ref>.supabase.co`). It is
IPv6-only and fails from most CI and many networks with a misleading
`ENETUNREACH` — the README's "Running on Supabase" section has the full story.

Then, locally:

```bash
cp .env.example .env     # paste both strings in
npm run db:deploy        # applies prisma/migrations/ from scratch
npm run db:seed          # catalogue, crews, counter, fixture jobs
```

Check the Table Editor: ten tables, each badged **RLS enabled**, and `jobs`
holding the eight fixtures. "RLS enabled, no policies" is the intended state,
not a warning to fix — it is what keeps PostgREST and the publishable key away
from customer data while the app, connecting as the table owner, is unaffected.
Do not click "Disable RLS" and do not add permissive policies.

The seed is idempotent; `npm run db:seed -- --force` wipes and rewrites the
fixture jobs once real data should replace them (it never touches jobs you
have edited into other states — force clears everything, so use it only
before go-live).

## 2. Import the repo on Vercel

**Add New → Project**, import this repository. Vercel detects Next.js, and
`vercel.json` in the repo already sets the build command to
`npm run db:deploy && npm run build` — confirm the import screen shows it,
change nothing else. Every production deploy then applies any new committed
migrations before the build, so schema and code cannot get out of step.
`migrate deploy` only ever applies committed migration files — it generates
nothing and asks nothing.

The one thing the dashboard still needs from you is the environment:

**Environment variables** — add three, scoped to **Production only**:

| Name | Value |
| --- | --- |
| `DATABASE_URL` | the 6543 string from step 1 |
| `DIRECT_URL` | the 5432 string from step 1 |
| `NEXT_PUBLIC_SITE_URL` | `https://<project>.vercel.app`, or the custom domain |

Production-only is deliberate. Scoped to Preview as well, every PR's preview
deployment would run its migrations against — and read and write — the
production database, which means an unmerged PR could alter prod schema.
The cost is that preview builds fail for lack of a database; live previews
need a database per branch, which is Supabase branching, and
`supabase/README.md` covers what adopting that would involve.

Deploy. The first build takes a couple of minutes; the site is then at
`https://<project>.vercel.app`, and every push to `main` redeploys.

## 3. Prove it works

- `/` — renders, and the availability line shows real capacity (that number
  came from the database at build time).
- `/estimate` — prices update as rooms change; refresh mid-quote and the
  draft survives (that is a `quote_drafts` row, not browser state).
- Book a move — it issues an `FM-XXXX` reference from the counter.
- `/track` with that reference — the portal loads; tick a checklist item,
  reload, still ticked.
- `/reviews` — post one, the average recomputes.

If the build fails with `ENETUNREACH`, a connection string is the IPv6 direct
host — go back to step 1. If it fails with an advisory-lock timeout in
`db:deploy`, `DIRECT_URL` is pointing at port 6543.

## 4. Switch on the employee portal

Steps 1–3 leave `/office`, `/office/new` and `/dispatch` reachable by anyone
who knows the address — every customer's name, phone number and street
address with them. The gates are in the code and wired to every page and
every Server Function; they are inert until the environment names a Supabase
project to hold the sessions, and the boards say so on themselves until it
does.

**One switch covers both portals.** Setting the two Supabase variables also
starts requiring a sign-in on `/move/[id]`, the customer tracking link. That
is the right outcome — the reference is short enough to guess and the page
behind it is PII — but it is a change customers will notice: a link they have
already been texted asks for their email first, and the magic link admits
them because the booking wrote that address on the job. Expect the questions
that go with it.

### Supabase

1. **Authentication → Sign In / Up → Email** — leave the email provider on.
   That is the magic link, and it is how employees sign in.
2. **Authentication → URL Configuration**:
   - *Site URL*: `https://www.flatironsmoves.com`
   - *Redirect URLs*: add `https://www.flatironsmoves.com/auth/callback`
   Without the callback on the allow-list every link bounces to
   `/login?error=link`, which reads like an expired link rather than a
   missing setting.
3. Optional: **GitHub** under the same Sign In / Up screen, for the second
   staff route on the login page. Skip it and the email link still works; the
   button errors if it is pressed with no provider configured.

### Vercel → Settings → Environment Variables (Production)

| Name | Value |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Project settings → API → Project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | the publishable (`sb_publishable_…`) key beside it |
| `STAFF_EMAILS` | every employee address, comma-separated |

The publishable key is designed to be public and ships in the page. The
secret key is not used by this app and belongs in no environment.

`STAFF_EMAILS` is the whole allow-list. An address not on it can still sign
in — Supabase will happily create a user for any email — and then gets a 404
on `/office`, which is deliberate: the boards' existence is not
customer-facing. Leave the variable empty while auth is on and nobody is
staff, including you; `/login` says as much when an employee lands there from
`/office`.

**Then redeploy.** `NEXT_PUBLIC_*` variables are read at build time, so the
running deployment cannot see a variable added after it was built. Deployments
→ ⋯ → Redeploy on the current production deployment.

### Prove it

- Open `/office` in a private window — it should bounce to `/login`, headed
  "Sign in to the office", not "Sign in to your move".
- Request a link to an address on `STAFF_EMAILS`, open it: `/office` loads
  and the header names the signed-in address beside **Sign out**.
- Request one to an address that is *not* on the list: the link works, and
  `/office` returns 404. That is the gate holding.
- `/move/<a real reference>` in that private window now asks for a sign-in
  too. Signing in as that job's customer email opens it; another customer's
  address gets a 404.

## Things to know

- **GitHub Pages must be off**, in two places: repo Settings → Pages →
  Source → None, and delete `.github/workflows/nextjs.yml` if it exists.
  That file is GitHub's stock "Next.js to Pages" workflow, and it cannot
  succeed here: it builds with no database (the prerender fails) and uploads
  an `./out` folder that only exists for statically-exported sites — which
  this app, with its Server Functions and cookies, cannot be. Pages serves
  static files; it cannot run this app under any configuration, so any Pages
  setup only produces failing checks or publishes the raw source tree.
- **Auth is built but off until step 4.** Until the two Supabase variables
  are set, `/move/[id]` is readable by anyone holding the reference and the
  staff boards by anyone holding the URL. Fine for staging; treat the
  addresses accordingly, and see step 4 before real customer data lands.
- **Custom domain** — Vercel project → Settings → Domains, then update
  `NEXT_PUBLIC_SITE_URL` to match so the sitemap advertises the right host.

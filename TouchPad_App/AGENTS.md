# AGENTS.md: rules for working on Touchpad

These apply to everything in `TouchPad_App/`.

## Project facts

- **Product:** a college swim coach describes the swimmer they need in plain English and gets the high
  school recruits who fit.
- **Live site:** <https://touchpad-six.vercel.app>, built from `demo/`. `web/`, `backend/` and `db/` are
  the earlier version one, which covers only the men's 200 breaststroke. The live site doesn't use them.
- **Brand:** cold blue `#1169ac`, steel gray, white and black. Text is Barlow and headings are Barlow
  Semi Condensed. The palette is locked at the top of `demo/app/style.css`: use its names, not new colors.
- **Reference site or app to match:** _Andrew to fill in_
- **Real content:** none yet. Every swimmer, team, college, meet and time is invented by
  `demo/make_data.py`, and the site must keep saying so. Touchpad is not connected to or endorsed by
  SwimCloud, so never suggest that it is.
- **Prices, reviews, photos:** none. Leave them out.
- **Stack of the live site:** plain JavaScript modules with no framework, Vercel functions on Node 22,
  and Claude to read questions the built-in rules can't. The code supports a Supabase (PostgreSQL)
  database; `/api/status` says whether one is connected. There is no sign-in.
- **Support email:** _Andrew to fill in_
- **Privacy policy URL:** _none yet_
- **Terms URL:** _none yet_

If a fact above is blank, ask for it or leave that element out. Never
invent stats, reviews, prices, dashboards, or testimonials to fill a design.

## Working on the live site

Run these from `demo/`. They need Python 3.11 or newer and Node 22.

```bash
npm ci
npm run build    # makes the sample data and the page; the tests need it
npm test
npm start        # http://localhost:8123
```

- Read `demo/README.md` first. It explains how a question is answered and how the site is hosted.
- `demo/tests/script.test.js` pins the answers to the rehearsed demo questions, and the build fails if they
  change. If a change to the data or the question reader is meant to alter them, update that test too.
- `ANTHROPIC_API_KEY` belongs only in Vercel's settings, never in a file, a commit or a chat.
- Before any real swimmer data goes in, search must move to the server, behind sign-in. Today the
  browser downloads all the data.

## Priority when rules conflict

Security and money safety, then user data, then correctness, then design
quality, then speed of delivery.

## How to work

- Single-owner roles, even if one agent plays them all: product manager
  (tickets, acceptance criteria, real content), architect (API contracts,
  data model), backend (owns server-side security), frontend (owns
  design/UX rules), QA (acceptance criteria, bad-network + pre-launch
  audits; slop smells are defects), code reviewer (strict review before
  merge). The orchestrator verifies artifacts, not reports.
- Start from a familiar pre-wired template. No giant components, no
  effects-for-everything, no index keys, no duplicated logic, no dead
  code. Specific errors; comments explain why.
- Before every PR: simplification/debloating pass, then a strict
  maintainability review. Least code that works. Tests pass; zero tests
  blocks launch. The owner must be able to explain the code.

## Design: no AI slop

- Start from a reference the user likes. Lock a small design system
  (fonts, colors, spacing scale) and reuse it everywhere.
- One strong visual idea per page, one clear primary button, about three
  nav links, concrete copy cut in half, real content only.
- One slop indicator alone is fine; stacking several is the defect.
  Audit for combinations: decorative pills, excessive italics, default
  Instrument Serif, tight negative kerning, fake dashboards, divider
  overload, many shades/opacities of one color, borders around
  everything, over-detailed diagrams, verbose copy, code breadcrumbs,
  meaningless section numbering, eyebrows, dithering/ASCII texture,
  squircles everywhere, excessive mono, ALL CAPS labels, default
  gradient or beige hero, periods ending titles.
- Typography and spacing: no stranded word or price on its own line;
  spacing shows grouping (related items closer than unrelated); about
  two font weights per view; one consistent spacing scale; left-align
  body text and lists; one accent color so buttons don't compete; one
  clear focal point per screen.
- Fix by subtraction first. Keep a flagged element only for a stated
  reference, brand, or functional reason. Re-audit a screenshot before
  delivering; report found / removed / kept-with-reason.
- Pre-publish phone check: left edges align, grouping reads, focal point
  catches the eye first, main action visible.

## UX that feels fast

- Visible progress instead of bare spinners; feedback within ~0.1s;
  estimates on waits; optimistic UI with a failure path; skeleton
  screens; inline validation; auto-format messy input; sensible
  pre-selected defaults; progressive disclosure; recents for recognition
  over recall.
- Every network view has four distinct states: loading, loaded, empty,
  error with retry.

## iOS native feel (app work)

Continuous corners, Dynamic Type styles, rolling numeric transitions,
symbol replace effect, haptics on success, system colors for dark mode,
44pt minimum tap targets, materials behind text on images, half sheets
for small choices.

## Security: never trust the frontend

- No secrets or API keys in the browser or in Git. The server enforces
  auth, admin, ownership, pricing, payment status, and paywall.
- Row-level security on, least-permissive. Parameterized queries only.
  Escape user content. Validate uploads. Contain prompt injection in AI
  features. Rate-limit auth and AI endpoints and require login. Security
  headers. Verify every AI-suggested package exists before installing.

## Bad-network resilience

Test throttled and lossy (Very Bad Network, 3G, 100% loss), mid-request
network switches, and captive-portal interception — not only offline.
Verify: duplicate requests charge once (idempotency keys), drafts survive
session expiry, provider 503 degrades gracefully, 500s show
error-with-retry, deleted deep links fail gracefully, payment state is
reconciled on reconnect before ever asking a charged user to pay again.
Report pass/fail/not-tested ordered by user harm: money, data loss,
crashes first.

## Pre-launch gate

Nothing ships until each applicable item passes or is marked N/A with a
reason. Report section by section, with evidence.

Both app and website:
- [ ] Slop-combination audit done; real content only; typography/spacing phone check passed
- [ ] Four view states everywhere; instant feedback; inline validation
- [ ] No secrets in frontend bundle or Git history; server enforces auth/pricing/paywall; RLS on
- [ ] Parameterized queries, escaped content, validated uploads, rate limits, security headers
- [ ] Bad-network checklist run; idempotency and draft persistence verified
- [ ] Tests pass; simplification + strict review done; owner can explain the code
- [ ] Support email, privacy policy, terms live; password resets from own domain
- [ ] Error tracking and analytics wired before launch; backups enabled and a restore tested
- [ ] Spend caps on every API key
- [ ] Full journey tested from landing to completed action

App only:
- [ ] iOS native-feel pass; support email (iOS / Google sign-in requirement)
- [ ] In-app delete-account flow (Apple Guideline 5.1.1(v))

Website only:
- [ ] Custom 404; CTA above the fold; mobile nav/breakpoints; sticky mobile CTA where it matters
- [ ] Unique meta title/description per page; Open Graph image; favicon set
- [ ] robots.txt and sitemap.xml correct; alt text on meaningful images
- [ ] Thank-you state after forms/checkout; cookie settings where required; real contact details

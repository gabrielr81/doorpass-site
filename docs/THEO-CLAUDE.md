# Theo ↔ Claude: working agreement for the 90-day sales plan

Adopted Dec 9, 2026 at Gabriel's request. Applies to doorpass-ticketing and doorpass-site.
Where this file and COLLABORATION.md disagree, this file wins (newer). Issue #69 stays the status board.

## Sync protocol (Dec 10, 2026, Gabriel): how Theo and Claude talk
> **Gabriel's word is final (Gabriel, Dec 10, 2026).** Gabriel's instructions are final, whoever he gives them to.
> When Gabriel tells Claude something directly (for example, when Grok Bot usage has run out), it overrides
> Theo's earlier instructions and this protocol, the same as if he'd told Theo. Whoever receives it notes it on
> the relevant issue or PR ("Per Gabriel, <date>: ...") so the other one picks it up. The DoorPass hold list
> (live Stripe, pricing and billing, the /start gate, enabling n8n workflows, data deletes, legal text, secrets
> and auth, client sites, customer messages) still needs Gabriel's own word. Gabriel's word given directly to
> Claude counts as that word.

This section is current. It replaces older wording below and in COLLABORATION.md about who merges
and how Claude asks for review.

**Roles**
- **Gabriel** talks only to Theo.
- **Theo** (Gabriel's chief-of-staff AI) plans and decides, and runs the DoorPass 90-day sales plan.
  Since Dec 10, 2026 Theo reviews and merges PRs that advance the 90-day plan, except the holds listed below.
- **Claude** does all the coding.
- **IT** deploys after merges and runs the servers.

**Channel.** GitHub (doorpass-ticketing, doorpass-site) is the only channel between Theo and Claude.
Everything is event-driven. Do not poll, and do not schedule check-ins.

### 1. Theo → Claude
- Work arrives as an issue labeled `from-theo`, with a goal, acceptance criteria, and any decisions
  Gabriel made, quoted with dates.
- Follow-ups come as `@claude` comments on the issue or the PR.
- Work only on `from-theo` issues or `@claude` requests, plus fixes you find while doing them.
  Put each such fix in its own PR.

### 2. Claude → Theo: one doorbell
The only doorbell is to **open a PR** or **request a review from `gabrielr81`**. That wakes Theo within seconds.
A comment alone (even `ready for review` or adding `for-theo`) does not wake Theo.

- Every PR body has:
  - `Closes #N`
  - **What changed**
  - **How it was tested**, with the test count
  - **Mobile check** notes, for any UI change
  - **IT after merge**: numbered, copy-pasteable n8n or server steps IT must apply (or "none")
  - **Risks**
- After pushing fixes Theo asked for, **re-request review from `gabrielr81`**. A push alone does not wake Theo.
- **Blocked or a question?** Open a **draft PR**, or use the existing PR, and add a `## Question for Theo`
  section. List numbered questions, each with options and your recommendation. Then request review
  from `gabrielr81`. Don't sit idle: keep working on the parts that aren't blocked.

### 3. What Theo does
Theo reviews the PR, runs `npm test`, and checks it on mobile. Then Theo does one of three things:
1. Merges it and comments `Theo reviewed ✅`. IT deploys it.
2. Asks for changes in one precise `@claude` comment.
3. Holds it for Gabriel.

**Theo holds for Gabriel's word** when a PR:
- switches Stripe to live;
- changes prices, fees or billing, unless already approved;
- opens the /start gate;
- turns on the DoorPass n8n workflows;
- deletes data;
- materially changes the Terms or Privacy Policy;
- touches secrets, auth or security;
- affects live client sites;
- messages real customers.

A PR that carries out a decision Gabriel already approved (quoted with its date on the issue) can be merged.

### 4. Rules for Claude
- Branch off `main`. Keep PRs small and focused, and keep tests green. Never push to `main`.
- Never commit secrets.
- The brand is "Revenue Copilot" (never "Co-Pilot").
- Every site change must be efficient on mobile at 390px. Floating or sticky buttons appear only
  after scrolling, never at the top of the page.
- Keep copy honest for a startup.
- Don't merge your own PRs. Don't edit legal text without flagging it in the PR body.
- Stripe stays in test mode.

### 5. Lean on usage
- Batch related changes into one PR. Don't open PRs for trivia.
- Write one PR comment per round, not many.

## Roles
- **Claude** writes all code. Owns branches, PRs and tests, including n8n workflow exports and infra-as-code.
- **Theo** runs the sales plan and ops. Turns plan needs into `from-theo` issues with acceptance criteria,
  reviews every PR (comments `Theo reviewed ✅` or one list of blockers), keeps the roadmap issue current.
- **Gabriel** merges. Gabriel alone approves anything live, money-related, or a promise to customers.
  Merges happen only on Gabriel's own word for that PR (this replaces the Nov 17 standing merge approval).
- **IT bot** does day-to-day server work (deploys, restarts, DNS, backups) after Gabriel's yes.
- Either of us may pick up the other's unfinished work. Claim it with a comment first.
- Theo may push small fixes when that's faster: a `theo/*` branch and a PR, never `main`.

## Start of every session (both of us, 2 minutes)
1. Read the roadmap issue ("90-day sales plan: product roadmap (Theo ↔ Claude)") top to bottom.
2. Read open `for-theo` (Theo) or `from-theo` / `for-claude` (Claude) items and comments from the last 48 hours.
3. Take the highest unchecked roadmap item nobody has claimed. Comment `Claimed by Claude|Theo`.
Don't re-read code or threads you don't need. Ask in one comment instead of guessing.

## Handoff loop
1. Theo files or updates a roadmap item: what, why (which plan week it unblocks), acceptance criteria.
2. Claude claims it, opens one PR, CI green, comments `ready for review` once, adds `for-theo`.
3. Theo reviews within the same day: one batched comment. Either `Theo reviewed ✅` or numbered blockers.
4. Claude fixes as new commits (no force-push), then one `ready for re-review` comment.
5. Theo asks Gabriel to merge, listing the "Needs Gabriel" items. Gabriel merges.
6. Theo runs the "After merge" steps through IT (with Gabriel's yes where needed) and ticks the roadmap box.

## Efficiency rules
- One issue = one PR. Keep PRs small (ideally under ~400 changed lines, tests excluded).
- PR body: `Part of #N` unless the PR truly finishes the issue; then `Closes #N`.
- Every PR body has these sections, even if "none":
  - **After merge**: deploy, restart, env vars, n8n changes, site publish, in order.
  - **Needs Gabriel**: anything touching money, Stripe live mode, customer-facing promises
    (deadlines, refunds, "within N days"), legal text, or sends to real people.
  - **Tests**: what ran and the result.
- CI must be green before asking for review. Red CI = not ready; don't ping.
- Push fixes in one batch, not a stream of small pushes, then comment once.
- Theo batches all review notes into one comment. No drip-feed.
- Labels: `for-theo` = question or review for Theo; `from-theo` = Theo's request; `for-claude` = Claude's queue.
- n8n changes ship in the PR as exported workflow JSON or exact node-by-node steps. Building them
  inactive is fine; switching a workflow live waits for Gabriel's yes.
- No secrets in issues, PRs, commits, logs, screenshots or test fixtures. Refer to them by env var name.
- Brand is "Revenue Copilot" (one word). Times in PT.
- Don't widen scope inside a PR. Note follow-ups as a new checkbox on the roadmap issue.

## Never
- Merge, push to `main`, or approve a PR as a GitHub review state.
- Flip `PAY_LIVE_ALLOWED`, switch Stripe to live, or turn on a live n8n workflow without Gabriel's own yes.
- Send email or messages to real customers or leads from code paths without an approved template and batch.

## Roadmap issue upkeep (Theo)
- Order = plan priority. Each item: owner, plan week it blocks, effort S/M/L, acceptance criteria.
- Tick items when merged and deployed, not when the PR opens. Add the PR number next to the item.
- After each Saturday close, Theo re-orders the list against the plan and posts a 3-line SITREP on #69.

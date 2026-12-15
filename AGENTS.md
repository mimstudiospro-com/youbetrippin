# AGENTS.md — YouBeTrippin

Passcode-gated trip planning together
(youbetrippin.mimstudiospro.com). The shared passcode always works;
optional accounts (email/password or Google on the main Supabase
project) add per-trip owner/editor/viewer membership — an account
must never become required to use the passcode.

- Stack: Vite + React 19 + TypeScript + Tailwind v4 SPA. Scripts:
  `npm run dev`, `npm run build`, `npm test` (vitest),
  `npm run lint` (oxlint).
- Trips live in Supabase; trip features are stored in the existing
  `details` JSONB (no schema migration for trip features). Setup SQL
  lives in `supabase/`; see README before changing it.
- The passcode is a soft gate, not real security: only its SHA-256
  hash is stored, never the passcode itself. Keep the honest-limits
  wording; never present the gate as real security, and never log
  or commit a passcode.
- "Smart suggestions" are rule-based and explicitly not AI. The AI
  Edge Function scaffold returns HTTP 501 and the UI does not call
  it; never fake AI output.
- Trip content belongs to the group: TBDs stay TBD, never invent
  itinerary details, prices, or bookings. Keep OpenStreetMap
  attribution where place search / maps are used.

<!-- mim-forge:start — shared section managed by mim-forge/setup.sh; edits inside are overwritten on re-run -->
# AGENTS.md — mimstudiospro shared conventions

Source of truth for every AI agent (Muse, Codex, Gemini, Muse)
working on mimstudiospro projects. Per-tool files in `.claude/`, `.codex/`,
`.gemini/` point here; per-app detail lives in `apps/`.

## How work gets done

- **One thing at a time.** Finish the current item, report it done or
  blocked, only then start the next. Park new ideas visibly; don't start
  them mid-task.
- **Execute, don't hand over homework.** No manual diffs/SQL for the owner
  to apply. Do the work directly.
- **Make it simpler.** Fewest steps, fewest approval cards. Batch GitHub
  writes into one push per commit; large sets use a snapshot push with a
  paths file (single CLI argument caps at 128KB).
- **Verify before claiming.** Check the live repo, schema, site, or store
  listing before saying something is missing, shipped, or safe. Re-derive
  numbers; don't trust stale local trees — re-sync from main first.
- **Verify after shipping.** Confirm the deployed version on the live site.
  Deploys may precede sync; a second deploy is routinely needed.
- **CI is the gate.** No merge/deploy until checks are green. Translate CI
  failures plainly: what failed, whether anything live is broken, whose
  change caused it.
- **Approval cards:** do all prechecks first, fire cards only while the
  owner is actively watching, say the moment one is up. If a card expires,
  stop and re-fire only when they're watching again.
- **Sign-in:** "Continue as" / saved login first, always. Never ask for a
  password when a saved login exists.

## Licensing

- Other projects are **patterns-only inspiration**: own code, own copy,
  own art, own translations. Check the license before borrowing anything;
  non-commercial licenses (e.g. CC BY-NC) mean no code/strings/art reuse.
- Reference sites (e.g. jw.org for language lists/terminology) are for
  naming/reference only, never copied content.
- Known reference repos and their licenses live in `references/`
  (e.g. `references/levifrosty-repos.md`): MIT code reuse requires
  preserved copyright/license attribution in the using repo;
  CC BY-NC (witness-work) is patterns-only, never code/strings/art;
  unlicensed repos are structure-only. Check there before borrowing.

## CongHub specifics

- **Never ask Lovable's chat to edit CongHub code or fix migrations.**
  Code goes through GitHub pushes; Lovable pulls main and deploys.
- Personal-first product. Admins can approve their own volunteer reports —
  never add a self-approval block.
- No placements/video-showings tracking. Whole hours only for new
  field-service entries. App icon never changes.
- State language coverage honestly (core strings + English fallback).

## Secrets

- Never commit secrets, tokens, passwords, or personal data. Templates in
  this repo are placeholders only.
<!-- mim-forge:end -->

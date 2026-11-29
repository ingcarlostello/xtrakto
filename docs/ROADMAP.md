# Xtrakto — Roadmap

Single source of truth for **what** to build and **in which order**. **How** to write the code is defined by the project rules installed in this repository; they are not repeated here.

---

## 1. How to work with this roadmap

These instructions are for the coding agent (Claude Code, Cursor) and for the human reviewing its work.

**One phase at a time**

1. Start each phase by stating its id, its goal, the files you plan to create or change, and any open question.
2. If the phase is marked **[HUMAN]** or depends on a decision gate (section 4), stop and wait for the human before writing code.
3. Implement only what the phase asks. Don't anticipate later phases: no speculative abstractions and no dependencies the phase doesn't need. If work from a later phase turns out to be required, stop and propose a reordering.
4. Finish by running `pnpm turbo check-types lint test` (plus the `ml/` checks in Stage 14). Everything must pass.
5. Update this file: tick the phase in section 5 and add an entry at the end of the phase log (`docs/phase-log.md`) with what was done, deviations and follow-ups.
6. Stage the changes and propose a Conventional Commit message. Commit only after the human approves. Never push unless asked.
7. Stop and wait for "continue".

**Phase size:** a phase must fit in one reviewable commit. If its code outside tests grows beyond roughly 400 changed lines (fixtures, lockfiles and generated files don't count either), split it into sub-phases (2.4a, 2.4b…), update this file and ask for approval.

**Branches:** until CI exists (Phase 0.7), work on `main`. After that, one branch, one commit and one pull request per phase. Branch names follow `<type>/<phase>-<short-description>`, with the Conventional Commit type and the phase id: `docs/0.8-readme-adr`, `feat/1.2-money-minor-units`.

**Conflicts:** if this roadmap contradicts the project rules, the rules win. Point out the conflict and propose an update to this file.

**Outlined stages:** stages 12 to 16 are outlines. Before starting one, expand each of its phases into the same format as the detailed ones (goal, tasks, done when, commit) and get approval.

**Real data:** real files live only in git-ignored `fixtures/private/` folders. The agent may open them locally to learn a format (authorized by the human), but never commits, pastes into tracked files or logs real data; committed fixtures stay invented, and private tests print no content (Phase 2.8).

**Decisions:** when a phase makes a decision worth remembering, record it as an ADR in `docs/adr/`.

---

## 2. Product brief

**Xtrakto** turns a bank statement into a plain-language explanation of where the money went.

- **Users:** people in Colombia first (Bancolombia); more banks and countries later.
- **Language:** the UI is in Spanish (`es-CO`) with amounts in COP. Code and documentation are in English.
- **Key insight:** banks report total debits, but much of that is not spending. Xtrakto separates:
  - **Real spending:** purchases, bills, loan payments, cash withdrawals, transfers to other people.
  - **Money that only moved:** transfers between the user's own accounts, investments and credit card payments (the card's spending belongs to the card statement), in either direction: money back from the user's own Nequi or name is not income.
  - **Income.**
- On top of that: categories, recurring payments, fees such as the 4x1000 tax, plain-language explanations of cryptic lines ("Tu extracto, traducido") and, later, a chat to ask questions about the data.

**MVP (stages 0–7):** Bancolombia savings account; quarterly statement and movements export, both as spreadsheets; deterministic parsing with balance verification; rule-based categorization; summary, transactions, recurring payments and insights; authentication; private beta deployment.

**After the MVP:** LLM features (8), PDF (9), monthly use and email (10), unknown bank formats with an agent (11), credit cards (12), chat (13), own ML model (14), RAG (15), portfolio polish (16).

**Out of scope:** open banking connections, multiple currencies, a native mobile app, investment tracking.

**Portfolio goal:** demonstrate production work with LLMs — extraction with evals, PII handling, cost control, agents, RAG and a complete ML lifecycle — each backed by ADRs and measured results.

### Usage limits (free tier)

| Limit                                   | Value                           |
| --------------------------------------- | ------------------------------- |
| Statements processed per user per month | 10                              |
| File size                               | 10 MB                           |
| PDF pages                               | 30                              |
| Chat questions per user per day         | 30                              |
| API requests per user per minute        | 60                              |
| LLM cost per user per month             | USD 1                           |
| Platform LLM budget                     | Alert at 80%, hard stop at 100% |

---

## 3. Plan-specific decisions

These complement the project rules.

1. **Files are read in the browser.** The server receives the extracted content (spreadsheet rows or PDF text items), never the original file and never the PDF password. There is no file storage in the MVP.
2. **Extraction and parsers are isomorphic** and live in `@xtrakto/parsers`. The browser extracts the content and runs format detection to show a preview; the server re-runs detection and parsing, and its result is the authoritative one.
3. **Ingestion is asynchronous with Inngest.** The server action stores the extracted content in an `ingestion_jobs` row and sends an event that carries **IDs only** (Inngest stores and displays event payloads). The extracted content is deleted when the job finishes; a daily job deletes anything left after 24 hours.
4. **Deterministic first:** rules → own ML model (Stage 14) → LLM. The LLM never computes amounts.
5. **Data isolation:** all financial tables use forced Row-Level Security through a transaction-local `app.user_id` setting, in addition to filtering by `userId` in every query. The `users` table (identity mapping only, no financial data) can be read and added to freely; its Row-Level Security only limits deletion to the user's own row (ADR 0016).
6. **Third-party identifiers** (such as phone numbers in the `Referencia` column) are stored only as HMAC-SHA-256 with a secret key, plus their last 4 digits for display (design v8, Phase 5.5). A plain hash of a phone number can be reversed by brute force; 4 digits can't rebuild it.
7. **The account holder's name** is stored normalized on the account to detect transfers between the user's own accounts. It is never logged or sent to an LLM.
8. **Services:** Vercel (app and Inngest functions), Inngest Cloud, Clerk, Neon for PostgreSQL (chosen at gate 3.1, ADR 0013); later Langfuse, Sentry, PostHog and Resend. Domain: `xtrakto.site`, DNS managed at Hostinger.
9. **Development machine:** macOS on Intel (`darwin-x64`), Node 22 via nvm, pnpm 12.9.1. Some packages ship native binaries; if one has no `darwin-x64` build, stop and report instead of working around it. Node 22 reaches end of life in April 2027: plan the upgrade before then.
10. **TypeScript 6.0 across the monorepo.** TypeScript 7 has no JavaScript compiler API yet, so typescript-eslint (which supports TS `<6.1`) and the Next.js ESLint config can't use it. Move to TypeScript 7 when typescript-eslint supports it.

---

## 4. Decision gates

The human decides before the phase starts. The agent may propose options with trade-offs.

| Gate                | Phase | Options                                                                                                                                                                                               |
| ------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Spreadsheet library | 2.2   | SheetJS from its official distribution (the `xlsx` package on the npm registry is outdated) or ExcelJS. Must work in Node and in a Web Worker.                                                        |
| PostgreSQL provider | 3.1   | Neon (recommended: serverless, database branches for previews) or Supabase.                                                                                                                           |
| Design direction    | 4.3   | Resolved: v8 (October 2026), v7 (the layout of v4 with the style of v6) adjusted after checking real Bancolombia files (`.claude/rules/design-system.md`); screenshots of every screen in `docs/ui/`. |
| LLM providers       | 8.1   | Resolved: DeepSeek's own API, `deepseek-flash` with `deepseek-v4-pro` as fallback (October 2026; a personal, non-commercial project whose users accept that their redacted bank texts go to China).   |
| Credit card sample  | 12.1  | Resolved: the human's Bancolombia Mastercard statement (one month, Excel and PDF) and three Nu statements (PDF), November 2026, read locally and never committed (Appendix A.4 and A.5).              |
| Usury rate source   | 12.4  | Resolved: the Superintendencia Financiera's "Histórico Tasa de Usura", the Excel its site links with every month's certified rates since 2007 (November 2026).                                        |

---

## 5. Progress

**Stage 0 — Repository foundations**

- [x] 0.1 Audit the repository (read-only)
- [x] 0.2 Clean up the boilerplate
- [x] 0.3 Shared TypeScript configuration
- [x] 0.4 Shared ESLint configuration
- [x] 0.5 Testing setup
- [x] 0.6 Formatting, editor and ignore files
- [x] 0.7 [HUMAN] GitHub repository and CI
- [x] 0.8 README and ADR scaffolding
- [x] 0.9 ADRs for decisions already made

**Stage 1 — Domain core (`packages/core`)**

- [x] 1.1 Package scaffold, Result and AppError
- [x] 1.2 Money in minor units
- [x] 1.3 Dates: LocalDate and conversions
- [x] 1.4 Categories as a shared contract
- [x] 1.5a Base schemas and extracted content
- [x] 1.5b Parsed statement schemas
- [x] 1.6 PII redaction
- [x] 1.7 Identifier hashing

**Stage 2 — Spreadsheet extraction and parsers (`packages/parsers`)**

- [x] 2.1 Parser contract and registry
- [x] 2.2 Spreadsheet extraction (gate: library)
- [x] 2.3 Synthetic fixtures
- [x] 2.4a Quarterly statement header and summary
- [x] 2.4b Quarterly statement movements
- [x] 2.4c Quarterly statement parser and registry
- [x] 2.5 Statement reconciliation
- [x] 2.6 Bancolombia movements export parser
- [x] 2.7 Format detection
- [x] 2.8 [HUMAN] Private verification with real files

**Stage 3 — Database (`packages/db`)**

- [x] 3.1 [HUMAN] Database provider and local PostgreSQL
- [x] 3.2 Package scaffold and migration tooling
- [x] 3.3 Schema v1
- [x] 3.4 Row-Level Security and user context
- [x] 3.5 Persistence functions and dev seed

**Stage 4 — Web app foundations (`apps/web`)**

- [x] 4.1 Environment validation
- [x] 4.2 UI base: shadcn/ui and root layout
- [x] 4.3a [HUMAN] Design direction, tokens and base components
- [x] 4.3b Design system development page
- [x] 4.4 [HUMAN] Authentication with Clerk
- [x] 4.5 User lifecycle and data deletion
- [x] 4.6 App shell and empty states

**Stage 5 — First end-to-end slice: spreadsheet ingestion**

- [x] 5.1 Inngest setup
- [x] 5.2a Content minimization and synthetic XLSX files
- [x] 5.2b Extraction in a Web Worker
- [x] 5.3a Drop zone and pre-upload preview
- [x] 5.3b Accounts, formats and privacy panel
- [x] 5.4a Submit action and ingestion job
- [x] 5.4b Submit from the upload screen
- [x] 5.5a Persistence rules for ingestion
- [x] 5.5b Ingestion function
- [x] 5.5c Daily cleanup of stale jobs
- [x] 5.6a Status polling
- [x] 5.6b Upload result
- [x] 5.6c Uploaded files and "Encadenado"
- [x] 5.7a Movements by day _(after 16.0a to 16.0d, pulled forward by the human)_
- [x] 5.7b Period selector and account switch
- [x] 5.7c Search
- [x] 5.7d "Ver dónde no cuadra"
- [x] 5.8 Onboarding _(design v8)_

**Stage 6 — Deterministic insights**

- [x] 6.1a Rules from Appendix B
- [x] 6.1b Categorized movements
- [x] 6.2a Internal movement detection
- [x] 6.2b Kinds in Movimientos
- [x] 6.3a User rules
- [x] 6.3b Quick review: ask and answer
- [x] 6.3c Quick review: answered groups and the banner
- [x] 6.3d Nequi numbers
- [x] 6.3e "Lo que está en juego"
- [x] 6.3f Detail panel
- [x] 6.3g Corrections
- [x] 6.3h Your own accounts and undo
- [x] 6.4 Summary computations
- [x] 6.5 Recurring payments
- [x] 6.5b Recurring payments page _(design v8)_
- [x] 6.5c Recurring payments: what to expect _(design v8)_
- [x] 6.6 Insights ("Para revisar")
- [x] 6.7a Summary at a glance
- [x] 6.7b Your account card
- [x] 6.7c Balance and real spending, day by day
- [x] 6.7d Where it went and what to review
- [x] 6.7e Interest by month in Movimientos
- [x] 6.8a Categories page _(design v8)_
- [x] 6.8b A category's detail _(design v8)_
- [x] 6.8c A category's weeks and places _(design v8)_

**Stage 7 — First deployment (private beta)**

- [x] 7.1 [HUMAN] Domain xtrakto.site on Vercel
- [x] 7.2 [HUMAN] Production services
- [x] 7.3 Error monitoring with Sentry
- [x] 7.4a Consent and PostHog, through an allowlist
- [x] 7.4b Upload and correction events
- [x] 7.5 Data flow document and privacy page
- [x] 7.6 Export my data
- [x] 7.7a Profile in the dock _(design v8)_
- [x] 7.7b Your account, plan and session _(design v8)_
- [x] 7.7c How the bank writes you and what's yours _(design v8)_
- [x] 7.8 Sample data to explore _(design v8)_

**Stage 8 — LLM layer**

- [x] 8.1 [HUMAN] AI module with primary and fallback providers
- [x] 8.2 Versioned prompts and Langfuse tracing
- [x] 8.3 Usage tracking and limits
- [x] 8.4 Evaluation harness and the categorization prompt
- [x] 8.5a LLM categories in the database
- [x] 8.5b Categorize after ingestion
- [x] 8.6a Titles from the rules
- [x] 8.6b Titles from the LLM
- [x] 8.6c Your statement, translated
- [x] 8.6d Plain words in Pagos fijos and Categorías

**Stage 9 — PDF statements**

- [x] 9.1 PDF text extraction
- [x] 9.2 Rows from text positions
- [x] 9.3 Quarterly statement PDF parser
- [x] 9.3b Movements export PDF parser _(design v8)_
- [x] 9.4a PDFs on the upload screen
- [x] 9.4b PDFs across the app

**Stage 10 — Monthly use and retention**

- [x] 10.1a Match movements across formats
- [x] 10.1b Matches in the upload result
- [x] 10.1c Matches in Movimientos
- [x] 10.2a Coverage timeline
- [x] 10.2b A year in Movimientos and Categorías
- [x] 10.2c A year in Resumen and Pagos fijos
- [x] 10.2d Gaps and which file to download
- [x] 10.3 Today's balance as a check
- [x] 10.4a [HUMAN] Email with Resend and the upload notice
- [x] 10.4b Review and fixed-payment notices
- [x] 10.5 Monthly email

**Stage 11 — Unknown formats: ingestion agent**

- [x] 11.1a Read a spreadsheet with a mapping
- [x] 11.1b Saved mappings
- [x] 11.2a Invented formats to evaluate with
- [x] 11.2b The mapping proposal
- [x] 11.3a Confirm how to read it
- [x] 11.3b Correct the columns
- [x] 11.3c Other banks across the app
- [x] 11.4 The agent: repair and retry before asking
- [x] 11.5 Agent evals

**Stage 12 — Credit cards**

- [x] 12.1 [HUMAN] Card statement sample and phase refinement
- [x] 12.2a Card statements in core
- [x] 12.2b Bancolombia's card statement in Excel
- [x] 12.2c Bancolombia's card statement in PDF
- [x] 12.2d Nu's card statement in PDF
- [x] 12.3a Card accounts saved
- [x] 12.3b Cards on the upload screen and in the welcome
- [x] 12.3c Your card
- [x] 12.3d A card's movements and installments
- [x] 12.3e Card payments across accounts
- [x] 12.4a [HUMAN] Usury rates by month
- [x] 12.4b The card's rate against usury
- [x] 12.5a What a card costs and what's due
- [ ] 12.5b Paying only the minimum

**Stage 13 — "Pregúntale a tu extracto": chat agent** _(outline)_

- [ ] 13.1 Typed data tools
- [ ] 13.2 Chat agent with LangGraph.js
- [ ] 13.3 Chat UI with streaming and cited transactions
- [ ] 13.4 Prompt-injection hardening
- [ ] 13.5 Chat evals
- [ ] 13.6 (Optional) Analysis sandbox with Pyodide

**Stage 14 — Machine learning (`ml/`)** _(outline)_

- [ ] 14.1 `ml/` scaffold
- [ ] 14.2 Anonymized labeled dataset
- [ ] 14.3 Baseline and split by statement
- [ ] 14.4 Training with MLflow
- [ ] 14.5 Evaluation report
- [ ] 14.6 ONNX export (`packages/models`)
- [ ] 14.7 Inference in Node and parity test
- [ ] 14.8 Anomaly detection

**Stage 15 — RAG and vector search** _(outline)_

- [ ] 15.1 Public sources corpus
- [ ] 15.2 Chunking, embeddings and pgvector
- [ ] 15.3 Retrieval evals
- [ ] 15.4 Pinecone implementation and benchmark
- [ ] 15.5 Cited answers in the chat

**Stage 16 — Portfolio polish** _(outline)_

- [x] 16.0a Promo video _(pulled forward, before 5.7a)_
- [x] 16.0b Waitlist entries and join form _(pulled forward, before 5.7a)_
- [x] 16.0c Waitlist landing page _(pulled forward, before 5.7a)_
- [x] 16.0d Waitlist-only deployment _(pulled forward, before 5.7a)_
- [ ] 16.1 Landing page
- [ ] 16.2 Final README with architecture and results
- [ ] 16.3 [HUMAN] Technical write-up and demo video
- [ ] 16.4 Public launch checklist

---

## 6. Stages and phases

Every phase's "Done when" implicitly includes: `pnpm turbo check-types lint test` passes, the progress checklist and the phase log (`docs/phase-log.md`) are updated.

### Stage 0 — Repository foundations

#### 0.1 Audit the repository (read-only)

**Goal:** know the real starting point before changing anything.

**Tasks**

- List the workspace packages with their names, scripts and dependencies.
- Report the versions of Node, pnpm, Turborepo, Next.js, React, TypeScript, Tailwind, ESLint and Vitest (if present).
- Check: does `apps/docs` exist? `packages/ui`? Is `apps/web` an App Router app with `src/` and Tailwind? Does `packages/parsers` exist with `normalizeDescription` and its tests? Where are the project rules installed?
- Run `pnpm install` and `pnpm turbo check-types lint test build` and report the results.
- The install log showed TypeScript 7.x. Check that the tooling in use (typescript-eslint, Next.js type checking, Vitest) supports it. If something doesn't, report the options instead of working around it.

**Done when:** a report in the chat with findings and proposed adjustments to phases 0.2 to 0.6. No files changed.

**Commit:** none.

#### 0.2 Clean up the boilerplate

**Tasks**

- Remove template leftovers and every reference to them: `packages/ui` (there is no `apps/docs`), `apps/web/README.md`, the unused `public/*.svg` files and the empty `.npmrc`. Replace the template `README.md` with a stub until Phase 0.8.
- Remove the nested workspace inside `apps/web` (its `pnpm-lock.yaml`, `pnpm-workspace.yaml` and `packageManager`): the root owns the lockfile and the pnpm settings.
- In the root `pnpm-workspace.yaml`, replace the `allowBuilds` placeholder, which makes `pnpm install` fail with `ERR_PNPM_IGNORED_BUILDS`, with `sharp: false` and `unrs-resolver: false` (both ship prebuilt binaries).
- Keep the root package named `xtrakto` and `packageManager` pinned to the installed pnpm version (the template's version has no `darwin-x64` binary).
- Rename the configuration packages to `@xtrakto/typescript-config` and `@xtrakto/eslint-config` and update every reference.
- Replace the default home page with a minimal placeholder in Spanish.
- Root scripts: `dev`, `build`, `lint`, `check-types`, `test`, `format`. Add a minimal `test` task to `turbo.json` so `pnpm turbo check-types lint test` runs from this phase on (Phase 0.5 completes it).
- No `transpilePackages`: Next.js 16.3 transpiles workspace packages automatically with the App Router. Check this when `apps/web` imports its first internal package.

**Done when:** `pnpm install --frozen-lockfile` passes with a single lockfile; `pnpm dev` serves only `apps/web`; `git grep "@repo/" -- ':!docs/ROADMAP.md'` returns nothing.

**Commit:** `chore: clean up monorepo boilerplate`

#### 0.3 Shared TypeScript configuration

**Tasks**

- `typescript` pinned to `6.0.3` at the root and in every package (decision 10); `@types/node` on `^22`.
- `@xtrakto/typescript-config` with a base config for packages and a Next.js config that `apps/web` extends. Packages export TypeScript source consumed by Next.js and Vitest, so the base config uses `moduleResolution: "Bundler"` and `noEmit`. Remove `react-library.json`.
- `strict` and `noUncheckedIndexedAccess` enabled (parsers index into rows constantly; this catches missing cells).
- TypeScript 6 changed some defaults: check the effective config with `tsc --showConfig` and set `types` explicitly.
- Every package with TypeScript code has a `check-types` script. In `apps/web` it is `next typegen && tsc --noEmit`, because route types such as `LayoutProps` are generated and CI has no previous build.

**Done when:** check-types passes everywhere; an unchecked index access is reported as an error (verify locally, don't commit the test case).

**Commit:** `chore: shared strict TypeScript configuration`

#### 0.4 Shared ESLint configuration

**Tasks**

- ESLint 9 across the monorepo: the plugins bundled in `eslint-config-next` (react, import, jsx-a11y) don't support ESLint 10 yet.
- Flat config in `@xtrakto/eslint-config` with presets for packages and for the Next.js app (built on `eslint-config-next`). typescript-eslint replaces the template's Babel parser. Remove `eslint-plugin-only-warn`, which turns every error into a warning, and the unused `react-internal` preset.
- Automate what the project rules allow:
  - Errors: `any`, `enum` (via `no-restricted-syntax`), deep imports into another package (`@xtrakto/*/src/**`).
  - Warnings: `max-lines` 300 (skipping blank lines and comments), `max-lines-per-function` 40, `max-depth` 3, `max-params` 3, `no-console`.
  - Overrides relaxing size rules for tests, fixtures and generated files.

**Done when:** lint passes; each rule triggers on a sample violation, with `any` and `enum` reported as errors (verify locally, don't commit it).

**Commit:** `chore: shared ESLint configuration with project rules`

#### 0.5 Testing setup

**Tasks**

- Vitest in `apps/web`, the only TypeScript package with code so far, with its own config and `test` script; `test` task in `turbo.json` with correct inputs and coverage as output. Packages created later (1.1, 2.1, 3.2) add Vitest the same way.
- In `apps/web`: Node environment by default, and an alias that replaces `server-only` with an empty module in tests (the real package throws outside React Server Components). `passWithNoTests` until the app has its first test.
- Coverage reporter configured, without thresholds yet.

**Done when:** `pnpm turbo test` from the root runs the app's Vitest setup.

**Commit:** `chore: Vitest setup`

#### 0.6 Formatting, editor and ignore files

**Tasks**

- Prettier (single config, with a `.prettierignore` for lockfiles and build output) with `format` and `format:check` scripts; `.editorconfig`; `.nvmrc` with Node 22; `engines` in the root `package.json` set to `^22.12.0` (it says `>=24` today; Vitest needs 22.12 or later).
- `.gitignore`: `.env*` except `.env.example`, `**/fixtures/private/`, `ml/data/`, `ml/artifacts/`, coverage output, `.turbo`. Today's `fixtures/private/` pattern only matches at the root, so `packages/parsers/fixtures/private/` is **not** ignored. Merge `apps/web/.gitignore` into the root file.
- Root `.env.example`, documented and empty for now.

**Done when:** `pnpm format:check` passes; `git check-ignore -v` confirms that `packages/parsers/fixtures/private/test.xlsx` and `.env.production` would be ignored.

**Commit:** `chore: formatting, editor config and ignore rules`

#### 0.7 [HUMAN] GitHub repository and CI

**Human:** create a **private** GitHub repository named `xtrakto`, add it as the remote and push `main`.

**Tasks**

- `.github/workflows/ci.yml` on pull requests and pushes to `main`: pnpm version from `packageManager`, Node from `.nvmrc`, `pnpm install --frozen-lockfile`, `pnpm turbo check-types lint test`, `pnpm format:check`. Cancel outdated runs of the same branch.

**Done when:** CI passes on a pull request.

**Commit:** `ci: type check, lint, test and format on pull requests`

#### 0.8 README and ADR scaffolding

**Tasks**

- `README.md`: what Xtrakto is (two or three sentences), status, stack, monorepo layout, local setup, scripts, links to `docs/`.
- `docs/adr/README.md` (index and how to write an ADR) and `docs/adr/0000-template.md` (context, decision, alternatives considered, consequences).

**Commit:** `docs: README and ADR template`

#### 0.9 ADRs for decisions already made

**Tasks:** short ADRs (one page at most), based on section 3 of this roadmap and the project rules:

- 0001 Monorepo with pnpm workspaces and Turborepo.
- 0002 TypeScript on Node for the backend (Node 22, end of life in April 2027); Python only for ML training.
- 0003 PostgreSQL with Drizzle (alternative considered: Convex).
- 0004 Clerk for authentication.
- 0005 Inngest for background work (alternative considered: pg-boss, which needs an always-on worker that Vercel doesn't provide).
- 0006 Money as integer minor units.
- 0007 Transaction dates as `LocalDate`.
- 0008 Files are read in the browser; the server receives extracted content only.
- 0009 Deterministic parsing first, LLM as a fallback.
- 0010 TypeScript 6.0 until typescript-eslint supports TypeScript 7 (decision 10).

**Commit:** `docs(adr): record initial architecture decisions`

---

### Stage 1 — Domain core (`packages/core`)

#### 1.1 Package scaffold, Result and AppError

**Tasks**

- Create `@xtrakto/core`, the first internal package: public API only in `src/index.ts`, shared TypeScript and ESLint configs, Vitest. Later packages copy its structure.
- `Result<T, E>` with `ok()` and `err()` helpers.
- `AppError` with a `code` from an `as const` object (`INVALID_INPUT`, `UNKNOWN_FORMAT`, `PARSE_FAILED`, `BALANCE_MISMATCH`, `LIMIT_REACHED`, `NOT_FOUND`, `UNAUTHORIZED`) and optional `details` that never contain PII.

**Done when:** helpers are tested; the package's API is exported only from `src/index.ts`.

**Commit:** `feat(core): package scaffold with Result and AppError`

#### 1.2 Money in minor units

**Tasks**

- Branded `AmountMinor` type and a `Currency` type (ISO 4217, starting with `COP`).
- `parseAmountText(text)` for statement text amounts: `"1,234.56"`, `"-15,000.00"`, `".00"`, `"12.34"`, `"9,876,543"`. Returns a `Result`.
- `amountFromNumber(n)` for numeric spreadsheet cells (`-50000`, `12.34`) without floating-point drift.
- `sumAmounts`, and `formatAmount(amount, currency, locale = "es-CO")` with `Intl.NumberFormat`.

**Done when:** table-driven tests cover negatives, zero, `".00"`, values up to 10^13 COP, invalid strings and floating-point traps.

**Commit:** `feat(core): money in integer minor units`

#### 1.3 Dates: LocalDate and conversions

**Tasks**

- Branded `LocalDate` (`"YYYY-MM-DD"`) with comparison helpers; time zones via `@date-fns/tz`.
- `localDateFromInstant(instant, timeZone)`.
- `localDateFromExcelSerial(serial, { serialTimeZone, targetTimeZone })` for the Excel 1900 date system. Each parser declares how its bank stores dates (Bancolombia's movements export stores local midnight as 05:00 UTC).
- `parseSlashDate("2026/06/30")`.
- `inferDayMonthDate("1/07", period)`: the only date inside the statement period with that day and month; an error if there is none. Must handle periods that cross from December to January.

**Done when:** tests cover 05:00 UTC → same day in Bogotá, year rollover, leap years and invalid input.

**Commit:** `feat(core): LocalDate and date conversions`

#### 1.4 Categories as a shared contract

**Tasks**

- `packages/core/categories.json` as the single source of truth (Python reads it in Stage 14). Each category: `id` (snake_case), `labelEs`, `kind` (`spending` | `income` | `internal`).
- Initial set:
  - **spending:** `groceries`, `restaurants`, `transport`, `utilities`, `housing`, `health`, `education`, `entertainment`, `shopping`, `subscriptions`, `loan_payment`, `transfers_to_people`, `digital_wallet`, `cash_withdrawal`, `taxes_and_fees`, `other_spending`
  - **income:** `income_transfer`, `interest`, `deposit`, `refund`, `other_income`
  - **internal:** `own_account_transfer`, `credit_card_payment`, `investment`
- A small script generates `categories.constants.ts` (with a "generated, do not edit" header) so TypeScript gets literal types (`CategoryId`). A test fails if the generated file is out of date.

**Done when:** tests validate the JSON (unique ids, valid kinds) and the freshness of the generated file.

**Commit:** `feat(core): spending categories as a shared contract`

#### 1.5a Base schemas and extracted content

Phase 1.5 was split in two (about 500 changed lines), with the human's approval.

**Tasks:** Zod schemas with inferred types:

- Type guards `isLocalDate` and `isAmountMinor`, and the schemas `localDateSchema`, `amountMinorSchema`, `currencySchema` and `periodSchema` (`from` ≤ `to`). They produce the branded types from phases 1.2 and 1.3.
- `ExtractedContent`, a discriminated union:
  - `spreadsheet`: sheets → rows → cells. A cell is `string | number | null | { excelSerial: number }` (date cells are flagged, never converted to JavaScript `Date`).
  - `pdf`: pages → text items with `str`, `x`, `y`, `width`, `height` (used in Stage 9, defined now).
- Size bounds (sheets, rows, cells per row, text lengths, pages, items per page) to reject oversized payloads early.

**Done when:** schemas are tested with valid and invalid examples, including each size bound.

**Commit:** `feat(core): base schemas and extracted content`

#### 1.5b Parsed statement schemas

**Tasks:** Zod schemas with inferred types:

- `ParsedTransaction`: `date`, `descriptionRaw`, `descriptionNormalized`, `amountMinor`, optional `balanceAfterMinor`, optional `referenceRaw` and `referenceKind`, `sourceRow`.
- `ParsedStatement`: `bankId`, `formatId`, `accountType` (`savings` | `credit_card`), optional `accountLast4`, `currency`, `period` and its source (`statement` | `rows`), optional opening and closing balances, optional totals (credits, debits, interest, withholding, average balance), optional `holderName`, `transactions`, `warnings`.
- Size bounds for transactions, warnings and text fields.

**Done when:** schemas are tested with valid and invalid examples.

**Commit:** `feat(core): parsed statement schemas`

#### 1.6 PII redaction

**Tasks**

- `redactPii(text, { knownNames })` replaces Colombian mobile numbers, digit runs of 6 or more (IDs, accounts, contracts), emails, the account holder's name, and the name after person-transfer prefixes (`TRANSF A`, `TRANSF DE`, `PAGO LLAVE`) with placeholders (`[PHONE]`, `[NUMBER]`, `[EMAIL]`, `[NAME]`).
- Keeps merchant names (`COMPRA EN …`, `PAGO QR …`): categorization needs them.
- Document known limitations in the code.

**Done when:** table-driven tests with realistic synthetic descriptions pass, including truncated names.

**Commit:** `feat(core): PII redaction`

#### 1.7 Identifier hashing

**Tasks**

- `hashIdentifier(value, key)`: HMAC-SHA-256 with Web Crypto, after normalizing the value (digits only for phone numbers).
- The key is passed by the caller; `apps/web` will read it from `IDENTIFIER_HASH_KEY` (at least 32 random bytes). Document it in `.env.example`.

**Done when:** fixed test vectors pass; the same value with different keys gives different hashes.

**Commit:** `feat(core): keyed hashing for third-party identifiers`

---

### Stage 2 — Spreadsheet extraction and parsers (`packages/parsers`)

#### 2.1 Parser contract and registry

**Tasks**

- Create `@xtrakto/parsers` with the same structure as `@xtrakto/core`.
- `BankParser` as defined in the project rules, with `id`, `bankId`, `canParse(content)` and `parse(content)` → `Result<ParsedStatement>`.
- A registry and `findParser(content)`.
- Create and export `normalizeDescription` (trim and collapse whitespace), with tests.

**Done when:** a test-only parser proves the registry; the public API is exported only from `src/index.ts`; `@xtrakto/parsers` imports from `@xtrakto/core` through its public API.

**Commit:** `feat(parsers): parser contract and registry`

#### 2.2 Spreadsheet extraction — gate: library

**Tasks**

- Propose SheetJS or ExcelJS with trade-offs; record the decision in an ADR.
- `extractSpreadsheet(bytes)` → `ExtractedContent` for XLSX and CSV. Raw values only: no styles, no formulas evaluated, date cells as `{ excelSerial }`.
- Must run in Node and in a Web Worker (it will run in the browser in Stage 5).
- A script generates small synthetic XLSX files to test extraction.

**Done when:** extracting each synthetic XLSX produces the expected `ExtractedContent`; date cells come out as serials, never as `Date` objects.

**Commit:** `feat(parsers): spreadsheet extraction`

#### 2.3 Synthetic fixtures

**Tasks**

- `packages/parsers/fixtures/` with `ExtractedContent` JSON reproducing the formats in Appendix A, with invented names and numbers only:
  - `quarterly-basic` (about 30 rows), `quarterly-year-rollover` (December to January), `quarterly-repeated-header`, `quarterly-broken-balance` (one wrong amount), `quarterly-large` (about 450 rows, from a seeded script).
  - `movements-basic` (newest first, 05:00 serial dates, phone references) and `movements-overlap` (same month as a quarterly fixture, with interest rows dated one day later).
- `fixtures/README.md` explaining each fixture and that real data is forbidden in this folder.

**Done when:** every fixture validates against `ExtractedContent`.

**Commit:** `test(parsers): synthetic Bancolombia fixtures`

#### 2.4a Quarterly statement header and summary

Phase 2.4 was split in three (estimated at about 990 changed lines), with the human's approval.

**Tasks**

- Implement the blocks of Appendix A.1 before the movements. Find blocks by their labels and columns by their header names, not by fixed positions.
- Read the holder name, the period, the account type (only `CUENTA DE AHORROS`), the last 4 digits of the account, the balances and the totals. `TOTAL CARGOS` keeps its printed, positive sign.
- Never read the address or the city, and never output the full account number.
- A missing block, column or value, an invalid amount or date, or another account type returns `PARSE_FAILED` with the reason, block and column, never the cell's text.

**Done when:** the quarterly fixtures give the expected header; each failure has its own test.

**Commit:** `feat(parsers): quarterly statement header and summary`

#### 2.4b Quarterly statement movements

**Tasks**

- Read movements until `FIN ESTADO DE CUENTA`, skipping blank rows and the blocks each page repeats; any other non-movement row gives an `UNEXPECTED_ROW` warning.
- Amounts with `parseAmountText`, dates with `inferDayMonthDate`, descriptions normalized (keeping the raw text too).
- In descriptions, runs of 6 or more digits keep only their last 4, with the same length (`INTERES INV VIRT *******7525`). Record the decision in an ADR.
- A movement that can't be read, a damaged page header or a missing end marker returns `PARSE_FAILED` with the row.

**Done when:** the quarterly fixtures' movements parse; each movement quirk in Appendix A.1 has its own test.

**Commit:** `feat(parsers): quarterly statement movements`

#### 2.4c Quarterly statement parser and registry

**Tasks**

- `bancolombiaQuarterlyParser` (`bancolombia-savings-quarterly`) joins the header and the movements and validates its output with `parsedStatementSchema`. Its `canParse` checks the exact movements header; Phase 2.7 makes it tolerant.
- A default registry, with a ready `findParser` exported by the package.

**Done when:** all quarterly fixtures produce the expected output; `findParser` finds the parser for them and returns `UNKNOWN_FORMAT` for other content.

**Commit:** `feat(parsers): Bancolombia quarterly statement parser`

#### 2.5 Statement reconciliation

**Tasks**

- `reconcile(statement)` → `{ balanceVerified, issues }` with exact integer comparisons:
  - Each row: previous balance + amount = balance.
  - Opening balance + sum of amounts = closing balance.
  - Sum of credits = total credits; sum of debits = total debits.
- A statement without balances returns `balanceVerified: false` with reason `NO_BALANCE_DATA`; that is not an error.

**Done when:** valid fixtures verify; the broken fixture reports the exact row; each check has its own test.

**Commit:** `feat(parsers): statement reconciliation`

#### 2.6 Bancolombia movements export parser

**Tasks**

- Implement Appendix A.2: header row, Excel serial dates converted from UTC to `America/Bogota`, numeric amounts.
- Keep `Referencia` raw (it is hashed at persistence) with a detected `referenceKind`: `phone` | `atm` | `code` | `none`.
- Rows come newest first; output them by ascending date, in a stable order.
- This format has no account number and no balance: `accountLast4` is undefined, the period comes from the rows, and reconciliation returns `NO_BALANCE_DATA`.

**Done when:** fixtures parse; there are tests for date conversion, ordering and reference kinds.

**Commit:** `feat(parsers): Bancolombia movements export parser`

#### 2.7 Format detection

**Tasks**

- `canParse` for both parsers using header signatures, ignoring accents, case and extra whitespace.
- Unknown content returns `UNKNOWN_FORMAT` (handled by the ingestion agent in Stage 11).

**Done when:** each fixture is detected by exactly one parser; unrelated spreadsheets are reported as unknown.

**Commit:** `feat(parsers): format detection`

#### 2.8 [HUMAN] Private verification with real files

**Human:** confirm that `packages/parsers/fixtures/private/` is git-ignored, then copy the real exports (quarterly XLSX and movements XLSX) into it.

**Tasks**

- `*.private.test.ts` files and a `test:private` script, excluded from `test` and from CI; tests skip themselves if the files are missing.
- Assert only counts and booleans, and print no descriptions or amounts:
  - The quarterly file parses and reconciles.
  - The movements file parses.
  - For the overlapping month, both files contain the same movements (same normalized descriptions and amounts), and the only date differences are `ABONO INTERESES AHORROS` rows shifted by one day.

**Done when:** private tests pass locally and `pnpm turbo test` doesn't run them.

**Commit:** `test(parsers): private verification against real exports`

---

### Stage 3 — Database (`packages/db`)

#### 3.1 [HUMAN] Database provider and local PostgreSQL

**Human:** choose the provider (gate) and create the project.

**Tasks**

- `docker-compose.yml` with PostgreSQL and pgvector, same major version as the hosted database.
- `.env.example`: `DATABASE_URL` (application role) and `DATABASE_MIGRATION_URL` (owner role).
- Local setup documented in the README.

**Done when:** `docker compose up` gives a database the app can connect to.

**Commit:** `chore(db): local PostgreSQL with Docker Compose`

#### 3.2 Package scaffold and migration tooling

**Tasks**

- `@xtrakto/db` with Drizzle ORM and drizzle-kit; a connection factory using a Node driver suited to serverless and the provider's pooled connection string.
- Scripts: `db:generate`, `db:migrate`, `db:studio`.
- Integration tests run against the local test database (`TEST_DATABASE_URL`, `TEST_DATABASE_MIGRATION_URL`). They are skipped when those aren't set and fail when they are but the database is down. CI always runs them, with the database from `docker compose up --wait`.

**Commit:** `feat(db): package scaffold and migration tooling`

#### 3.3 Schema v1

**Tasks:** tables (snake_case columns, `bigint` in number mode for amounts, `date` for transaction dates, `timestamptz` for instants):

- `users`: id, `clerk_user_id` (unique), created_at.
- `accounts`: id, user_id, bank_id, account_type, last4 (nullable), currency, display_name, holder_name_normalized (nullable), created_at. Unique on (user_id, bank_id, account_type, last4).
- `statements`: id, user_id, account_id, format_id, period_from, period_to, opening and closing balances (nullable), totals (nullable), balance_verified, created_at.
- `transactions`: id, user_id, account_id, statement_id, date, description_raw, description_normalized, amount_minor, balance_after_minor (nullable), reference_hash (nullable), reference_kind (nullable), category_id (nullable), category_source (nullable: `rule` | `model` | `llm` | `user`), kind (nullable), fingerprint, created_at. Unique on (account_id, fingerprint); indexes on (user_id, date) and (account_id, date).
- `ingestion_jobs`: id, user_id, account_id (nullable), status, step, format_id (nullable), error_code (nullable), extracted_content (jsonb, nullable, temporary), stats (jsonb, counts only), created_at, updated_at.

**Done when:** the first migration applies cleanly on an empty database.

**Commit:** `feat(db): schema v1`

#### 3.4 Row-Level Security and user context

**Tasks**

- Enable and **force** RLS on every table except `users`. Policies compare `user_id` with `current_setting('app.user_id', true)`.
- A dedicated application role without `BYPASSRLS` that doesn't own the tables; migrations run with the owner role.
- `withUserContext(db, userId, fn)` opens a transaction and runs `set_config('app.user_id', userId, true)` (transaction-local, required with a transaction-mode pool).

**Done when:** integration tests prove that user A cannot read or write user B's rows, and that queries without a user context return no rows.

**Commit:** `feat(db): row-level security and user context`

#### 3.5 Persistence functions and dev seed

**Tasks**

- `saveStatement(tx, input)`: inserts the statement and its transactions idempotently (`ON CONFLICT DO NOTHING` on the fingerprint) and returns inserted and skipped counts.
- Fingerprint v1: date, normalized description, amount, balance after (if any) and the occurrence index among identical rows. Cross-format deduplication comes in Stage 10.
- `listTransactions(tx, filter)` with period, account and pagination.
- `pnpm db:seed`: loads the synthetic fixtures for a development user, through the same functions.

**Done when:** saving the same statement twice inserts nothing the second time; tests cover filters and pagination.

**Commit:** `feat(db): persistence functions and dev seed`

---

### Stage 4 — Web app foundations (`apps/web`)

#### 4.1 Environment validation

**Tasks**

- `lib/env.ts` with a Zod schema for the server variables; the app fails to start if one is missing or invalid. Public variables that a library reads itself (Clerk's publishable key, Phase 4.4) are validated there too; a client schema comes when the app's own browser code reads one.
- The app reads the root `.env.local`, shared with drizzle-kit, Vitest and the seed.
- `.env.example` updated.

**Commit:** `feat(web): validated environment variables`

#### 4.2 UI base: shadcn/ui and root layout

**Tasks**

- Initialize shadcn/ui on Base UI (ADR 0015); root layout with `lang="es"`, metadata and the app name.
- The brand decided in `docs/brand.md` arrives now: Outfit and Manrope, the `Logo` component, the web manifest. The component tokens keep shadcn's neutral defaults until Phase 4.3.

**Commit:** `feat(web): shadcn/ui and root layout`

#### 4.3a [HUMAN] Design direction, tokens and base components

Phase 4.3 was split in two (about 650 changed lines), with the human's approval.

**Human:** choose the design version (gate) and share screenshots. Done: v7, with screenshots in `docs/ui/`.

**Tasks**

- Translate the design into Tailwind theme tokens (colors, radii, typography, spacing); `.claude/rules/design-system.md` stays their only documentation.
- Adapt the base components needed by the app (card, button, badge). The KPI tile is built with the summary page (6.7), its first consumer.

**Done when:** every text pair meets WCAG AA.

**Commit:** `feat(web): design tokens and base components`

#### 4.3b Design system development page

**Tasks**

- A development-only page shows the tokens and the base components.

**Done when:** the development page matches the reference in `docs/ui/`, at desktop and phone widths.

**Commit:** `feat(web): design system development page`

#### 4.4 [HUMAN] Authentication with Clerk

**Human:** create the Clerk application and add the development keys to `.env.local`.

**Tasks**

- `@clerk/nextjs` with Spanish localization; sign-in and sign-up pages.
- Protect every app route except the public ones. Clerk's middleware goes in `proxy.ts` (Next.js 16) and only redirects signed-out visitors early; every protected page and layout checks the session itself (`requireSignedIn()`), as Clerk Core 3 recommends.

**Done when:** an anonymous visitor is redirected to sign-in; a signed-in user reaches the app.

**Commit:** `feat(web): authentication with Clerk`

#### 4.5 User lifecycle and data deletion

**Tasks**

- `deleteAllUserData` in `@xtrakto/db`, with Row-Level Security on `users` so that a user can delete only their own row (ADR 0016). `getCurrentUserId()` moves to 5.4, its first consumer.
- Clerk webhook route for `user.deleted`, verifying the signature, that deletes all the user's data. The endpoint is registered in Clerk in Phase 7.2.
- "Delete my account and data" action in settings.

**Done when:** tests prove deletion removes every row belonging to the user and nothing else.

**Commit:** `feat(web): user lifecycle and data deletion`

#### 4.6 App shell and empty states

**Tasks**

- Layout following the chosen design: navigation with Resumen, Movimientos, Pagos fijos and Subir extracto (labeled "Subir" in the dock, as in the design); the settings in the avatar's menu.
- Empty states that invite the user to upload a statement.
- Server Components, except the two parts that need the browser: the active navigation item (`usePathname`) and Clerk's avatar menu.

**Done when:** every route renders its empty state; navigation works with the keyboard.

**Commit:** `feat(web): app shell and empty states`

---

### Stage 5 — First end-to-end slice: spreadsheet ingestion

Planned with the human on 2026-10-11 and split into 17 sub-phases (about 5,300 lines of code), with these decisions:

- **Only what works today.** Screens show the Excel files of a Bancolombia savings account and nothing a later stage brings (PDF, other banks, sample data, credit cards, the coverage timeline, "Año" in the period selector, categories, "Tu extracto, traducido", the chat). Copy is true today.
- **Minimized content.** The browser sends only what the parser reads, and the server minimizes again before storing: no address, city, branch or suggested credit line; only the account's last 4 digits; long numbers in descriptions masked. References travel raw only so the server can hash them, and are deleted when the job ends (24 hours at most). File names never leave the browser.
- **Two Inngest steps that carry ids only.** `claim` and `ingest` (one transaction) instead of one step per stage, because Inngest stores and shows step outputs, function results and errors; errors are sanitized. The event carries the job and user ids: forced Row-Level Security needs the user to load the job.
- **The verified quarterly statement wins.** On the days a verified quarterly statement covers, the other format's movements are stored hidden and never counted, whichever file arrives first; 10.1 later matches them and carries their references over. A quarterly statement that doesn't reconcile hides nothing, counts nowhere and shows only in "Ver dónde no cuadra". Another version of a period replaces an unverified statement; a verified one is never replaced.
- **"Encadenado"** is built in 5.6c; 10.2 keeps the coverage timeline and the missing periods. **The detail panel** of `v8-03` moves to 6.3, which edits kind and category from it.
- **Local Inngest** runs as a Docker Compose service next to PostgreSQL; CI starts only PostgreSQL and also builds the app.
- **Checks.** The agent checks screens only with synthetic files, in an account without real data. Real files go into a throwaway Clerk account that the human deletes afterwards; the agent prints counts only.

#### 5.1 Inngest setup

**Tasks**

- `inngest` in `apps/web`: a client, the route handler `/api/inngest` (public in the proxy: in Cloud mode the SDK verifies Inngest's signature) and a test function.
- Environment: `INNGEST_DEV` locally (version 4 of the SDK defaults to Cloud mode); the signing and event keys required without it; `INNGEST_DEV` refused on Vercel, because dev mode skips signature checks.
- The Inngest Dev Server as a pinned Docker Compose service. CI starts only PostgreSQL and builds the app (`next build`), so bundling errors fail the pull request.
- Document how to run it.

**Done when:** the test function runs from the local Dev Server; the environment rules are tested.

**Commit:** `feat(web): Inngest setup`

#### 5.2a Content minimization and synthetic XLSX files

Phase 5.2 was split in two, with the human's approval.

**Tasks**

- `BankParser.minimize(content)`: pure and idempotent, keeps row positions, and `parse(minimize(c))` equals `parse(c)`. It keeps only the cells the parser reads, in every block a page repeats: no address, city, branch, suggested credit line or sheet name; the account number becomes its last 4 digits; long numbers in descriptions are masked (ADR 0012); references stay raw.
- A writer that turns every fixture into a real XLSX, and a script that generates git-ignored files for manual checks, including invalid files and one of about 10 MB.
- An ADR for minimizing before sending.

**Done when:** parity, idempotency and the absence of personal data hold for every fixture and every private file (counts only).

**Commit:** `feat(parsers): minimize extracted content per format`

#### 5.2b Extraction in a Web Worker

**Tasks**

- One Web Worker per file (at most 3 at a time) runs extraction, detection, minimization and the preview parse, with progress by stage and cancellation, so the interface doesn't freeze. It posts only the minimized content and a preview (bank, format, period, number of movements), never the file name or the movements.
- A byte cap on the serialized content, under the request limit (Vercel Functions accept request bodies up to 4.5 MB).
- The file never leaves the browser.

**Done when:** a 10 MB spreadsheet is extracted without blocking the page; the worker's message handling is tested; a production build loads the worker from the same origin.

**Commit:** `feat(web): spreadsheet extraction in a Web Worker`

#### 5.3a Drop zone and pre-upload preview

Phase 5.3 was split in two, with the human's approval.

**Tasks**

- The upload screen of design v8 (`docs/ui/v8-07`), limited to what works today: a drop zone for one or several files, type and size validation (`.xlsx`, 10 MB per file), and a row per file with its local preview (bank, format, period, number of movements) or its problem in plain Spanish (`v8-13`).
- v8 doesn't draw the moment between choosing and sending: it is built from v8's pieces with a "Subir N archivos" button, disabled until 5.4b, and shown to the human before closing the phase.
- Design system: the drop zone and the pre-upload file row.

**Done when:** each synthetic XLSX shows the right preview; invalid files show a clear message.

**Commit:** `feat(web): upload drop zone with local preview`

#### 5.3b Accounts, formats and privacy panel

**Tasks**

- Where each movements export will be saved: the only account, or a selector when the user has more than one (the format doesn't identify the account).
- "Bancolombia: lo que ya leemos" with the Excel formats only, and "Cómo cuidamos tus datos" saying exactly what is sent.
- The empty summary gains the bank's download paths (`v8-12`); copy that promises later stages is fixed.
- The empty states' action reads "Ir a Subir": files are uploaded only on that screen, and "Subir extracto" in every section suggested otherwise (decided with the human).

**Done when:** an export shows its destination; the formats and privacy copy are true today.

**Commit:** `feat(web): accounts, formats and privacy panel for uploads`

#### 5.4a Submit action and ingestion job

Phase 5.4 was split in two, with the human's approval.

**Tasks**

- The user's row is created on their first statement, just before writing (`findOrCreateUser`, from 3.5). No separate `getCurrentUserId()`, which 4.5 had moved here: like the other services, the submit service takes the session's Clerk id.
- `submitStatement` server action: Zod input (no file name), a byte cap, the session, server-side detection and minimization, the account pinned when that is unambiguous or as chosen on the upload screen (an account id, or the last 4 digits of an account a quarterly statement of the same batch creates, 5.3b, kept in the job's new `account_last4`), and the monthly limit of 10 statements. Each parser says its account type and whether its format names the account, so the server pins without parsing; a user with several accounts who chose none gets `ACCOUNT_REQUIRED`. Pending and processing jobs hold a slot and finished ones count when they added at least one movement (decided with the human), in the calendar month in Bogotá, under a per-user lock. It creates the `ingestion_jobs` row and sends the Inngest event with the job and user ids only; if the send fails, the job is deleted and the error thrown.
- Errors sanitized before any log sees them; the server action body limit raised under the hosting limit.

**Done when:** tests cover validation, the byte cap, ownership, the limit (window, reservation, race) and a failed send; the event payload contains ids only.

**Commit:** `feat(web): submit statement action and ingestion job`

#### 5.4b Submit from the upload screen

**Tasks**

- "Subir N archivos" sends the files one at a time, one job per file, and shows each file's outcome; a rejected send offers "Reintentar". A movements export whose account the screen asks for waits for the choice: sent without one, it could land in the user's only account instead of the one a quarterly statement of the batch creates.
- How many statements are left this month ("7 de 10 disponibles"), moved here from 5.3, counted on the server and asked for again after each batch.
- An error boundary for the app's pages.

**Done when:** files are sent in order with per-file outcomes, and the count reflects pending jobs.

**Commit:** `feat(web): submit files from the upload screen`

#### 5.5a Persistence rules for ingestion

Phase 5.5 was split in three, with the human's approval.

**Tasks**

- A reference's last 4 digits next to its HMAC (phone and code references with at least 6 digits), as decided with the human for design v8; the raw reference is still discarded.
- Account resolution: the quarterly statement by its last 4 digits, adopting the account an earlier export created; the export's pinned account (or the one with its pinned `account_last4`, found or created), else the only account the user has when it's processed (a quarterly statement of the same batch may have just created it), or one created without a number. The holder's normalized name stored on the account.
- Statement versions: another version of a period replaces an unverified statement; a verified one keeps later versions out.
- Coverage (the verified quarterly statement wins, in both orders, on its days after its opening balance's day, ADR 0018) and the predicate every reader uses for what counts.
- The balance check stored at ingest: the closing difference and the rows where the chain breaks, as `reconcile` reports them.
- Drop the unused `ingestion_jobs.step`.

**Done when:** database tests prove coverage, versions, account resolution and the exact count of added movements; the migration applies to an empty database.

**Commit:** `feat(db): coverage, statement versions and account resolution`

#### 5.5b Ingestion function

**Tasks**

- An Inngest function with two steps, `claim` and `ingest`. `ingest` parses on the server (authoritative), resolves the account, reconciles, prepares the rows (fingerprints, HMAC), saves them and finishes the job, deleting its content, in one transaction. Steps return ids, codes and counts only; one job per user at a time.
- On final failure: status `failed` with an error code, and the content deleted as well.
- A statement whose movements are all saved already (the same file again, or a range already loaded) ends `done` like any other, with counts such as 0 new and 45 already saved; no separate status (decided with the human). The monthly limit (5.4a) reads the finished job's `stats.added`, so that count keeps its name.
- Database tests in `apps/web`, run after `@xtrakto/db`'s and never in parallel with its rebuild.

**Done when:** an integration test runs the pipeline with fixtures against the local database; re-running it inserts nothing new; a privacy test shows Inngest keeps ids, codes and counts only.

**Commit:** `feat(web): statement ingestion function`

#### 5.5c Daily cleanup of stale jobs

**Tasks**

- A daily cron (03:00 in Bogotá) fails jobs pending or processing for more than 24 hours and deletes their content, through a `SECURITY DEFINER` function without parameters that the catalog test allows by name (ADR 0014).

**Done when:** tests prove the cleanup across users and the 24-hour boundary.

**Commit:** `feat(web): daily cleanup of stale ingestion jobs`

#### 5.6a Status polling

Phase 5.6 was split in three, with the human's approval.

**Tasks**

- Poll the jobs every 2 seconds with one batched server action until they end; results survive a reload (job ids in the URL's fragment).
- A notice when a job takes longer than usual.

**Done when:** results appear without reloading and survive a reload.

**Commit:** `feat(web): ingestion status polling`

#### 5.6b Upload result

**Tasks**

- The upload result of design v8 (`docs/ui/v8-08`) within Stage 5: the counts (in the file, already had, new), the steps ("Leído en tu navegador", "Reconocido", "Revisando duplicados", the balance check) and the status pill ("Saldo verificado", "No cuadra por $12.400", "Sin saldo para verificar"). Later phases add theirs: "Clasificado" and new review groups (Stage 6), "Verificado por tu extracto trimestral" and "referencias agregadas" (10.1), the coverage timeline (10.2).
- A Spanish message for each error code, as in `v8-13`: notices on the normal surface, errors on the attention surface. With no new movements it says the period was already loaded ("Ya tenías todo este archivo").

**Done when:** every outcome and error code reads correctly.

**Commit:** `feat(web): upload result`

#### 5.6c Uploaded files and "Encadenado"

**Tasks**

- "Encadenado": a verified quarterly statement that opens with the closing balance of the account's previous quarterly statement, computed when read, so the upload order doesn't matter.
- The upload screen lists the uploaded files, newest first, each with its result ("Archivos subidos", `v8-07`), labeled from format and period.

**Done when:** "Encadenado" and the list work in both upload orders.

**Commit:** `feat(web): uploaded files and chained statements`

#### 5.7a Movements by day

Phase 5.7 was split in three, with the human's approval; its detail panel moved to 6.3.

**Tasks**

- A Server Component listing the account's movements that count, newest first, grouped by day with the day's balance (when the day has one), the bank's text exactly as printed, "Sin descripción del banco" for a text of `0`, signed amounts, and "Mostrar 30 más". Only display columns reach the browser.
- No category column: categories arrive in Stage 6, and stages are built in order (decided with the human).
- The summary's empty state changes once the user has movements.

**Done when:** the page shows the seeded data correctly.

**Commit:** `feat(web): movements by day`

#### 5.7b Period selector and account switch

**Tasks**

- The period selector of design v8 (`docs/ui/v8-03`): quarters with their status ("Verificado", "Sin verificar") and the quarter's months, in `searchParams`; the account switch when the user has more than one account.
- The upload result links to the period's movements.

**Done when:** filters survive a reload and can be shared as links.

**Commit:** `feat(web): period selector and account switch`

#### 5.7c Search

Phase 5.7c was split in two (about 500 changed lines), with the human's approval.

**Tasks**

- Search by description (ignoring case and accents) or by amount typed the Colombian way ("$90.000"), within the period.
- "No encontramos «…»" (`docs/ui/v8-13`) when nothing matches, with the way back to every movement.

**Done when:** search works and survives a reload.

**Commit:** `feat(web): search movements`

#### 5.7d "Ver dónde no cuadra"

**Tasks**

- The rows of a quarterly statement that doesn't reconcile, with the row that breaks marked; the list warns when its period has one, and the upload result links to it (`docs/ui/v8-13`).
- A user whose only statements don't reconcile gets a way to them, instead of "Aún no hay movimientos".
- Later phases add the kind tiles and filters, channel tags and "Por revisar" (6.1, 6.2), the detail panel (6.3), interest grouped per month (6.7), "También aparece como" and source files (10.1), and "Descargar CSV" (7.6).

**Done when:** the "No cuadra" view works and survives a reload.

**Commit:** `feat(web): where a statement doesn't reconcile`

#### 5.8 Onboarding _(added with design v8)_

**Tasks**

- The three steps of `docs/ui/v8-15` to `v8-17`, each with "Saltar", with copy true today: what Xtrakto does; what to upload first (the quarterly statement, recommended, or the month's movements) for a Bancolombia savings account, without asking for the name, which comes from the statement; then the download paths of both formats next to the drop zone. No credit cards, other banks or sample data yet.
- The drop zone takes the files chosen to the upload screen, still the only one that reads and sends them, in the browser's memory; the choice of the second step travels in the URL and puts its file's guide first.
- Shown once: Clerk sends the user there right after sign-up, and nothing is stored (decided with the human).

**Done when:** a new user goes through the steps or skips them and lands on the upload screen; the steps work at phone width and with the keyboard.

**Commit:** `feat(web): onboarding`

---

### Stage 6 — Deterministic insights

#### 6.1a Rules from Appendix B

Phase 6.1 was split in two (about 800 changed lines), with the human's approval. Decided with the human on 2026-10-16: the review marks for transfers to or from the holder's name move to 6.2, which compares the name; best guesses follow design v8 (`v8-02`, `v8-03`), so money in from Nequi, a deposit at a _corresponsal_ and a key payment to a savings platform count as moved until the user answers; and a short list of well-known merchants joins the rules in 6.1b.

**Tasks**

- `categorizeByRules(transaction)` in `@xtrakto/core`: an ordered table of rules (`CATEGORIZATION_RULES`) built from Appendix B. A rule matches the description's words, folded (`foldText`: no case, accents or extra spaces) and never inside a word, and says which way the money goes; the first match wins. Returns `null` when no rule applies (the LLM handles those in Stage 8). The holder's name joins as its `context` in 6.2.
- Categories as design v8 shows them (`docs/ui/v8-05`), changing `categories.json` and its generated constants: a new `payment_gateways` ("Pasarelas de pago": Bold, Ebanx, dLocal, where the bank doesn't say the store); `transfers_to_people` becomes "Pagos a personas" and takes in `digital_wallet` (a Nequi send is a payment to a person unless the number is the user's, then it moved); labels "Créditos", "Efectivo", "Restaurantes y domicilios", "Servicios del hogar", "Costos del banco" (4x1000, fees and adjustments) and "Otros".
- A rule gives its best guess and says whether the movement needs review: Bre-B _llave_ payments, PSE payments to banks, fintechs, lenders and investment platforms, deposits at a _corresponsal_, money in from Nequi and the bank's `0`.
- Each rule carries the reason the movement's detail shows (6.3) before "Regla del sistema, sin IA".
- Bank texts beyond Appendix B only when the private test finds them in real files.
- A private test reports, as whole percentages only, how many real movements get a category and how many need review, by format and by rule.

**Done when:** every pattern in Appendix B has a test.

**Commit:** `feat(core): rule-based categorizer`

#### 6.1b Categorized movements

**Tasks**

- A pure step after `prepareStatement` gives each movement its category, its source (`rule`), its rule and whether it needs review, and `saveStatement` requires it: in `ingest`'s transaction (ADR 0019) and in the seed. The schema keeps the rule's id and the review flag, so the quick review (6.3) can group them; an ADR records the decision.
- Rules for well-known merchants (public names and generic words) in purchases, QR and PSE payments.
- The channel tag comes from the description's prefix (design system §9), worked out when read.
- Movimientos shows each movement's channel and category, or "Por revisar" instead; kind colors, tiles and filters come with 6.2.

**Done when:** ingestion stores the category of every movement a rule knows, and the list shows it.

**Commit:** `feat(web): categories and channels on movements`

#### 6.2a Internal movement detection

Phase 6.2 was split in two (about 550 changed lines), with the human's approval. Decided with the human on 2026-10-16: a purchase or a payment at a merchant no rule knows counts as real spending, as "Otros"; a transfer with the holder's name in whole words, from the first name to a surname, counts as moved; one the bank cut, inside a word or before any surname, as it cuts most of them in real files, counts as moved and waits for review.

**Tasks**

- The transaction's `kind` comes from its category (`categoryKind`) and is never stored apart: the unused `kind` column goes (ADR 0024).
- `categorizeByRules(transaction, context)`: the account's holder name, which a quarterly statement prints and the account keeps for its exports, makes `TRANSF A`, `TRANSF DE` and `PAGO LLAVE` to or from it moved (`own_account_transfer`): whole words without asking, a name the bank cut to review. The first name must be the holder's, so a sibling with the same surnames is another person.
- Moved goes both ways (design v8): money back from the user's own name is moved (+), never income.
- A fallback rule gives "Otros" to the purchases, QR and PSE payments no merchant rule knows.
- The account keeps the holder's name and the movements the rule that matched it (`own_name_*`), for "Cómo te escribe el banco" (`docs/ui/v8-11`, 7.7). References the user marks as their own come with 6.3, which marks them.

**Done when:** tests cover truncated names and partial matches that must not count.

**Commit:** `feat(core): internal movement detection`

#### 6.2b Kinds in Movimientos

**Tasks**

- Movimientos as `docs/ui/v8-03` draws kinds: each row's icon chip and amount in its kind's colors (neutral and in ink while it waits for review or has no category), the color legend under the title, the period's kind tiles (Ingresos, Gasto real, and Movido out and back, with their counts), and the filters Todo / Ingresos / Gasto real / Movido / Por revisar with its count.
- Onboarding's first step gains "Separa lo que gastaste de lo que solo moviste", left out in 5.8.

**Done when:** the list shows each movement's kind and filters by it, at phone width and with the keyboard.

**Commit:** `feat(web): kinds in the movements list`

#### 6.3a User rules

Phase 6.3 was split in four (about 1,500 changed lines), with the human's approval, in five when 6.3b came out at about 750, in six when 6.3d was estimated at about 600, and in eight when 6.3f was estimated at about 1,000 (both on 2026-10-19). Decided with the human on 2026-10-16: the quick review asks about a period and an account, like Movimientos, and an answer becomes a rule for every statement; of the card payments, only the PSE ones are asked (`PAGO SUC VIRT TC` stays sure, though `v8-02` asks about it); answered groups stay on the review, closed and with "Cambiar", so a movement keeps the rule that guessed it after the user decides. "No sé" keeps the best guess and takes those movements out of the review without a rule, and the bank's `0` is answered by group but never makes a rule.

**Tasks**

- `user_category_rules`, with forced Row-Level Security: a bank text, folded, with the direction of its money, or a reference's HMAC with its last 4 digits; one per text and direction and one per reference, the latest answer replacing the earlier one; never the bank's `0`.
- `categorizeStatement` applies the user's rules before the table's (the reference's, then the text's), with `category_source = "user"`, never to review, and keeps the table's rule that matched; the CHECKs follow (ADR 0025).
- Saving a rule gives its category to the user's movements it holds for, in every statement; ingestion reads the user's rules.

**Done when:** tests prove the precedence, the folding and the direction, the movements already saved getting the rule's category, and that a user's rules never touch another user's.

**Commit:** `feat(db): user category rules`

#### 6.3b Quick review: ask and answer

The quick review was split in two (about 750 changed lines), with the human's approval: asking and answering here, closing in 6.3c. Decided with the human: the review shows the account's latest quarter, or the one the URL asks, without the quarter picker, as `v8-02` draws it. It came out at about 810 lines, and lands in two commits of one pull request (decided with the human): the answers, then the page.

**Tasks**

- The quick review of design v8 (`docs/ui/v8-02`) at `/review`, for the account and quarter in the URL or the latest: the movements that count and wait for review, asked by group (the holder's cut name going out, key payments to platforms and to people, money in from the user's name or Nequi, deposits at a _corresponsal_, PSE payments to banks and fintechs, to investment platforms and to lenders, and the bank's `0`), each with its question, the bank's texts with their counts, the amount at stake and the answers, the best guess first ("Sugerido: la primera").
- An answer saves a user rule for each text of the group (6.3a), and gives the bank's `0` its category movement by movement; "No sé" takes the movements out of the review, keeping the guess. An answered group leaves the page.

**Done when:** answering a group recategorizes its movements in every statement and in the next upload; the review works at phone width and with the keyboard.

**Commits:** `feat(web): quick review answers by group`, then `feat(web): quick review page`

#### 6.3c Quick review: answered groups and the banner

**Tasks**

- Answered groups stay on the review, closed, with what they now count as ("Son tuyas: 5 movimientos cuentan como movido.") and "Cambiar", which asks again; after an answer, the focus stays on its group.
- The status pill beside the title ("6 grupos · 38 movimientos").
- The summary shows the review banner while groups are pending ("Tienes 4 grupos por revisar (24 movimientos)", design system §9), for the review's account and quarter.

**Done when:** a group answered stays closed after a reload and can be answered again; the banner shows only while something waits for review.

**Commit:** `feat(web): answered groups and the review banner`

#### 6.3d Nequi numbers

Phase 6.3d was split in two (about 600 changed lines), with the human's approval: the Nequi numbers here, "Lo que está en juego" in 6.3e. Decided with the human on 2026-10-19: a Nequi send that carries the recipient's number (only movements exports do) is a best guess, a payment to a person waiting for review, so the review, the banner and Movimientos count the same, though `v8-03` draws it as sure; and a number the user says isn't theirs is remembered, as that number's rule for money going out.

**Tasks**

- A rule for Nequi sends with a phone number (`nequi_out_number`, before `nequi_out`): a payment to a person, to review. A rule can ask for a reference of a kind.
- A reference rule holds the ways its category allows: money that only moves, both; a payment to a person, money out; an income, money in. An ADR records it.
- The Nequi group of `v8-02`: the quarter's numbers with their count and total and an "Es mío" switch. "Guardar" saves a rule for each number, moved for those marked and a payment to a person for the rest, and "Ninguno es mío" a payment to a person for every one. Answered, the group closes like the others, and "Cambiar" can mark more numbers as the user's; taking one back comes with 6.3h.
- The switch joins the design system.

**Done when:** a number marked as the user's counts as moved in every statement and in the next upload, and one marked as someone else's isn't asked again for money going out.

**Commit:** `feat(web): Nequi numbers in the quick review`

#### 6.3e "Lo que está en juego"

**Tasks**

- "Lo que está en juego" beside the groups (`v8-02`): the progress ("2 de 6 respondidos", the movements waiting), and each open group with its amount, what it counts as today and what another answer would change in the period's totals ("Si son compras, tu gasto real sube a $30,4M"), with "Ver mi resumen" and "Responder después".

**Done when:** the panel's figures are tested, and it works at phone width and with the keyboard.

**Commit:** `feat(web): what's at stake in the review`

#### 6.3f Detail panel

Phase 6.3f was split in three (about 1,000 changed lines), with the human's approval on 2026-10-19: the panel here, the corrections in 6.3g, and the user's own accounts with their undo in 6.3h. Decided with the human: on phones, the detail opens as a full-screen sheet over the list, which its X, Escape or the browser's Back close, giving the focus back to the movement.

**Tasks**

- The detail panel of `v8-03`, moved here from 5.7: a movement of Movimientos opens it (`?movement=` in the URL, with the list's filters), beside the list from `lg` and as the sheet on phones. It shows the movement's real fields (date, amount, "Así lo escribe el banco", channel, the reference's last 4 digits, the statement it came from, balance after) and its kind and category with the reason: the rule's ("Regla del sistema, sin IA"), a best guess with the way to the quick review, or the user's answer.
- With no movement chosen, the side column says what the panel shows. Later phases add theirs: the corrections (6.3g), "Es mío" and its undo (6.3h), "Es un pago fijo" (6.5), the plain-language title (8.6), and "También aparece como" with the other files (10.1).

**Done when:** every field reads right from seeded data, a movement of another account or user never opens, and the panel works with the keyboard and at phone width.

It came out at about 580 lines and lands in two commits of one pull request (decided with the human): the query, then the panel.

**Commits:** `feat(db): movement detail query`, then `feat(web): movement detail panel`

#### 6.3g Corrections

**Tasks**

- In the panel, the kind and the category become choices (`v8-03`), the kinds the money's direction allows: "Guardar cambios" gives that movement the user's category, and "Aplicar a los N parecidos" saves a rule for its text and direction (6.3a), in every statement. The bank's `0` makes no rule.
- These corrections are the labeled data for Stage 14.

**Done when:** actions validate input and ownership; tests cover correcting one movement and its similar ones.

It came out at about 460 lines and lands in commits of one pull request (decided with the human): the queries, with a text's rule now leaving what a number's rule says, then the form.

**Commits:** `feat(db): count a rule's movements and keep number rules first`, then `feat(web): category corrections`

#### 6.3h Your own accounts and undo

Decided when it started (2026-10-19): "Es mío" is for Nequi numbers, as the quick review asks (6.3d); a transfer recipient, a bank text, becomes the user's with 6.3g's "Aplicar a los parecidos" as "Entre tus cuentas". An undo deletes the rule, and its movements take what the user's other rules say, else the table's rule each one kept (ADR 0025, amended).

**Tasks**

- In the panel, "Es mío" for a Nequi send or receipt with its number, which saves the number's rule as moved, and "Deshacer" for the rule of its number, also one marked in the quick review (6.3d), and for the rule of its text: its movements go back to what the user's other rules or the table of rules say.

**Done when:** actions validate input and ownership; tests cover marking, an undo, and a number marked in the quick review.

It came out at about 560 lines and lands in commits of one pull request (decided with the human): the undo's query, then the panel.

**Commits:** `feat(db): undo a user's category rule`, then `feat(web): your own accounts and undo`

#### 6.4 Summary computations

Decided with the human on 2026-10-19: the figures of each day instead of each month, since `v8-01` draws the summary day by day ("Tu saldo y tu gasto real, día a día") and each month is a period of its own in the selector.

**Tasks:** pure functions over a period's transactions:

- Income (without the money that came back from the user's own accounts), total outflows, real spending, money that moved (by type, out and back), spending and income by category, and each day's income, spending and money that moved, each with its count.
- Interest earned, 4x1000 paid, cash total.
- Credit card payments without an uploaded card statement.
- The bank's own figures for the account card: average balance and interest paid, from the quarterly statement.
- A quarterly statement that doesn't reconcile stays out of every figure until it does (decided with the human, Phase 5.5); on its days, the movements exports' rows count instead, if there are any. Every figure uses Stage 5's predicate for the movements that count.

**Done when:** tests compare against hand-computed results on the fixtures.

It came out at about 270 lines, with the reads of an account's figures that the summary page (6.7) calls.

**Commit:** `feat(core): summary computations`

#### 6.5 Recurring payments

**Tasks**

- Detect payments with the same normalized description (or reference hash), a similar amount and a similar day of the month in at least three consecutive months (design v8: "Necesitamos 3 meses para encontrarlos"; the roadmap said two months before v8, and the human confirmed the change), even when the bank writes it differently or it's paid through another channel.
- Exact amounts (loan installments) and variable amounts (utilities) must both work.
- Output: label, typical amount, typical day or range of days, channels, months seen, last date, and how the amount moves ("Estable", "Varía poco", "Monto variable", "Subió 12%").
- What repeats but isn't spending (card payments, savings) goes in a list of its own (`docs/ui/v8-04`).

**Done when:** tests cover fixed and variable payments and false positives.

It came out at about 330 lines. The label is who was paid as the bank writes it, after its channel's words ("Financiera Andes S"); plain-language titles such as `v8-04`'s "Energía" come with 8.6.

**Commit:** `feat(core): recurring payment detection`

#### 6.5b Recurring payments page _(added with design v8)_

Added by the human on 2026-10-19: no phase built the screen of `docs/ui/v8-04`, and `/recurring` kept its empty state from 4.6. Split in two when it started (about 900 changed lines estimated), with the human's approval: the list here, and what depends on today's date in 6.5c.

**Tasks**

- "Pagos fijos" (`docs/ui/v8-04`) for the account and period in the URL, with the period controls of Movimientos, which both pages now share: the payments 6.5 finds that were paid in the period's last month with movements, ordered by amount, each with its months as bars, its days, channels, installments and how its amount moves, and that month's total; "También se repiten, pero no son gasto"; and "Cómo los encontramos". Marking a payment as fixed by hand ("¿Falta alguno?") is in no phase.
- The seed's January to March 2027 statement gains invented fixed payments, so the page shows them.

**Done when:** the page renders from seeded data, works at phone width and is navigable with the keyboard.

It came out at about 600 lines, besides moving about 390 to share the period controls, the category's icon and the URL's account and period with Movimientos and the review. It lands in commits of one pull request (decided with the human): the design rules, the shared pieces, the payments of a period, and the page.

**Commits:** `docs(rules): recurring payments page`, `refactor(web): share the period controls and the category icon`, `feat(web): recurring payments of an account's period`, then `feat(web): recurring payments page`

#### 6.5c Recurring payments: what to expect _(added with design v8)_

Decided with the human when it started (2026-10-20): the calendar shows today's month, as v8 draws it, while the page's month is this one or the one before (this section said the next month's); and "Pendiente" waits for this month's movements, so the page never says that a payment didn't come in a month the user hasn't uploaded. A month whose movements don't reach its last day still expects the payments of the month before, so one due later in it doesn't look stopped.

**Tasks**

- The tiles of `docs/ui/v8-04`: "Pagas al mes", "Al año" and the payment that rose most.
- "Ya no aparecen": the payments that stopped before the period's last month.
- This month's calendar, with each payment's day or range of days, today, and "Pendiente" for a payment of this month that hasn't appeared yet.

**Done when:** the figures and the pending payments are tested against a fixed today, and the page works at phone width and with the keyboard.

Estimated at about 480 lines, it came out at about 700 and lands in commits of one pull request (decided with the human): the tiles and the payments that stopped, then the calendar; besides the design rules, the filter chips that Movimientos and Pagos fijos now share, and the months of a quarter that didn't fit at 360px.

**Commits:** `docs(rules): what to expect from recurring payments`, `refactor(web): share the filter chips`, `fix(web): fit a quarter's months at 360px`, `feat(web): recurring payments' tiles and those that stopped`, then `feat(web): what to expect from recurring payments`

#### 6.6 Insights ("Para revisar")

Decided with the human when it started (2026-10-20): the card payments' insight, which invites the user to upload the card's statement, waits for Stage 12 (12.5), when Xtrakto can read one, so the copy stays true today.

**Tasks:** typed generators with Spanish templates, numbers computed in code:

- 4x1000 charged (amount and dates), with the suggestion to check whether the account is marked as exempt.
- Savings yield: interest earned vs average balance, from the bank's own figures, as an effective annual rate.
- Money without detail: cash withdrawals, and payments through gateways that hide the store ("6 pagos sin tienda identificada", `docs/ui/v8-05`).
- New recurring payments or increased amounts (needs at least two periods): a payment is new when its third month in a row falls in the period and the account has movements in the month before its first.

**Done when:** each generator is tested and returns nothing when data is insufficient.

**Commit:** `feat(core): insight generators`

#### 6.7 Summary page

Following design v8 (`docs/ui/v8-01`), with Server Components and client components only for interactive charts. Split in five when it started (about 1,500 changed lines estimated), with the human's approval (2026-10-20). v8 shows the share of real spending and of what moved as the KPI tiles' rings, so they take the place of the "real vs moved bar" this phase named; "Tu extracto, traducido" and "Pregúntale a tu extracto" wait for 8.6 and 13.

#### 6.7a Summary at a glance

**Tasks**

- The summary page for the account and period in the URL, with the period controls of Movimientos and Pagos fijos and "Subir extracto": the title row with the color legend, the review banner, and "Tu trimestre de un vistazo": the headline (what went out, and that not all of it was spending) and the three KPI tiles, Ingresos, Gasto real and Movido, each with its ring, what it means, and the way to its movements.
- The KPI tile (stat card with its progress ring, design system §9), moved here from 4.3.
- Onboarding's welcome example gets its kind rings back, left out in 5.8.

**Done when:** the page renders from seeded data, works at phone width and is navigable with the keyboard.

**Commit:** `feat(web): summary at a glance`

#### 6.7b Your account card

**Tasks**

- "Tu cuenta" (`v8-01`): the balance at the period's end, the account, the bank's own figures (average balance, interest paid) and the status pill (verified, chained, without balance, doesn't reconcile), with the statement illustration.

**Done when:** each status reads right from seeded data, at phone width too.

**Commit:** `feat(web): your account card`

#### 6.7c Balance and real spending, day by day

Decided with the human when it started (2026-10-20): the day pointed out is the one the most income came in, as `v8-01` draws it, when it stands out on the scale; and a period whose files print no balances (movements exports only) gets the real spending's line alone, saying so.

**Tasks**

- The chart card of `v8-01` from 6.4's days: the balance as a line with its area, the cumulative real spending dashed, their legend, the reading guide, axes with printed values, and one highlighted event explained in plain language; a text alternative that states the conclusion.

**Done when:** the chart's figures are tested, and it reads at phone width and without a mouse.

Estimated at about 450 to 550 lines, it came out at about 490 and lands in commits of one pull request (decided with the human): the design rules, the balance day by day in core, and the chart.

**Commits:** `docs(rules): balance and real spending day by day`, `feat(core): balance day by day`, then `feat(web): balance and real spending day by day`

#### 6.7d Where it went and what to review

Decided with the human when it started (2026-10-20): the tiles are the three categories that weigh most and "Costos del banco · revisar" when the bank charged the 4x1000, small as it may be, as `v8-01` draws them; without the 4x1000, the four that weigh most.

**Tasks**

- "Dónde se fue más" (`v8-01`): the categories that weigh most in real spending, each with what it means, notes from 6.6's insights and the recurring payments ("Dos cuotas, a inicios de mes."), and the attention tile for what needs a look ("Costos del banco · revisar").
- Pagos fijos's tile that rose and its titles take core's words (6.6).

**Done when:** the tiles' figures and notes are tested, at phone width and with the keyboard.

Estimated at about 400 to 500 lines, it came out at about 300 added and 90 deleted, and lands in commits of one pull request (decided with the human): the design rules, the pieces Pagos fijos now shares with the summary (core's words, the channels in running text, the year of history), and the tiles.

**Commits:** `docs(rules): where it went and what to review`, `refactor(web): share Pagos fijos's words and pieces with the summary`, then `feat(web): where it went and what to review`

#### 6.7e Interest by month in Movimientos

Decided with the human when it started (2026-10-20): the footer counts the movements its lines hold ("Mostrando 59 de 312"), so it reaches the subtitle's count, while "Mostrar 30 más" adds lines.

**Tasks**

- In the transactions list, group the daily interest rows into one line per month ("Intereses de septiembre", "30 abonos diarios, agrupados en una línea").

**Done when:** the list, its counts and its pages read right with the grouped rows.

It came out at about 150 lines, in two commits of one pull request: the design rules, and the list.

**Commits:** `docs(rules): interest by month in the movements list`, then `feat(web): interest by month in the movements list`

#### 6.8 Categories page _(added with design v8)_

Split in three when it started (about 1,300 to 1,500 changed lines estimated), with the human's approval (2026-10-20): the page here, a category's detail in 6.8b, and its weeks and places in 6.8c. Decided with the human: v8's "Ver y editar tus reglas", "Ver reglas" and "Mover movimientos a otra categoría" wait for a phase that edits rules or moves movements, so the copy stays true today; a rule is still undone from a movement's detail in Movimientos.

#### 6.8a Categories page

**Tasks**

- `docs/ui/v8-05`: real spending by category, largest first, each with its share and count; "Movido no es gasto", with money out (to the investment, the accounts, the cards) and money back; payments through gateways without a store, with a prompt to name them; the user's rules from the quick review.
- Categorías joins the dock.

**Done when:** the page renders from seeded data, works at phone width and is navigable with the keyboard.

It came out at about 540 lines, in commits of one pull request: the design rules, the pieces the summary now shares (the insight tile, the channels a category took, a share in percent, a category's name), and the page.

**Commits:** `docs(rules): categories page`, `refactor(web): share the insight tile and a category's words`, then `feat(web): categories page`

#### 6.8b A category's detail

Decided when it started (2026-10-21): only categories of real spending have a detail, as `v8-05` draws a chevron on their rows alone; "Por mes" is for a quarter, as this section says; and its newest movements open their detail in Movimientos, among the category's (decided with the human).

**Tasks**

- `docs/ui/v8-06`'s top half: the way back to Categorías, the category's name and kind, and its tiles (the period's total with its count and share, the average movement and the largest, and each month of a quarter); its latest movements, with "Ver los N movimientos" in Movimientos filtered by the category (`?category=`, a new filter); and "Ajustes de esta categoría": what it counts as and the user's rules for it.
- The page's rows open their category's detail.

**Done when:** the detail renders from seeded data, the filter keeps the list's counts right, and both work at phone width and with the keyboard.

Estimated at about 750 to 850 lines, it came out at about 765 and lands in commits of one pull request (decided with the human): the design rules, the movements of a category in Movimientos, the pieces the detail shares (a period in words, how a row of movements reads), the detail's figures, and the page.

**Commits:** `docs(rules): a category's detail`, `feat(web): movements of a category`, `refactor(web): share a period's words and how a movement's row reads`, `feat(web): a category's figures`, then `feat(web): a category's detail`

#### 6.8c A category's weeks and places

Decided when it started (2026-10-21): the weeks are seven days from the period's first, as v8 draws them ("Semana del 5 de agosto" in a quarter that starts on 1 July), drawn through the account's last day with movements; the week that stands out says what a normal week took ("Una semana normal es de $210 mil.", decided with the human); and a place joins the names the bank cut, as Pagos fijos joins payees, so names that start differently stay apart.

**Tasks**

- `docs/ui/v8-06`'s "Semana a semana": what the category took each week of the period, with the week that stands out explained in plain language.
- "Dónde más": the category's places, grouping the different ways the bank writes the same one ("COMPRA EN APP DOMICILIOS" and "PAGO QR APP DOMICIL").

**Done when:** the chart's figures and the grouping are tested, and both read at phone width and without a mouse.

Estimated at about 500 to 600 new lines and 150 moved, it came out at about 560 net (784 added and 222 deleted, about 190 of them moved to share the chart with the summary), in commits of one pull request (decided with the human): the design rules, the shared line chart, payees grouped for any movements, places in core, the weeks and places as figures, and the page.

**Commits:** `docs(rules): a category's weeks and places`, `refactor(web): share the line chart`, `refactor(core): group any movements by payee`, `feat(core): where a category's money went`, `feat(web): a category's weeks and places, as figures`, then `feat(web): a category's weeks and places`

---

### Stage 7 — First deployment (private beta)

#### 7.1 [HUMAN] Domain xtrakto.site on Vercel

Its work came with 16.0d (ADR 0022): the Vercel project, the domain with its DNS, and `docs/deployment.md`. Checked when it closed (2026-10-21): until 7.2, the app xtrakto.site serves is the waitlist-only deployment, built from `main`; the whole app goes on with 7.2.

**Human:** create the Vercel project with `apps/web` as the root directory, add `xtrakto.site` and create the DNS records at Hostinger as Vercel indicates.

**Tasks:** `docs/deployment.md` with the steps followed.

**Done when:** `https://xtrakto.site` serves the app.

**Commit:** `docs: deployment guide`

#### 7.2 [HUMAN] Production services

Decided with the human when it started (2026-10-21): sign-up by invitation only, a visitor without a session at `/` goes to sign-in while the waitlist stays at `/waitlist`, and Google sign-in through the app's own OAuth client (ADR 0027). Its consent screen stays in "Testing" until 7.5's privacy page lets Google publish it.

**Human:** production database, Clerk production instance (it needs the domain) with "Allow users to delete their account" off (User & authentication → User model; `/settings` deletes the data first), Inngest connected to Vercel, environment variables in Vercel, Clerk webhook endpoint registered, and the owner's password reset in Neon (pending since 16.0d) before its connection string becomes the job's secret.

**Tasks**

- Run migrations against production from a CI job on `main`, with the owner connection string stored as a GitHub secret. Its first run applies those after `0010`, which wait for it (7.1).
- An environment checklist in `docs/deployment.md`.

**Done when:** a test account can upload a synthetic XLSX in production and see its summary.

**Commit:** `ci: production migrations`

#### 7.2b End-to-end tests with Playwright (pending)

Pending from Phase 4.5: a browser test of the account deletion flow, with a dedicated Clerk test account and the CI browser installed. The happy-dom regression test of the hook runs in every CI job meanwhile.

**Commit:** `test(web): end-to-end tests with Playwright`

#### 7.3 Error monitoring with Sentry

Decided with the human when it started (2026-10-22): the browser too, not only the server; one request in ten traced; and the forced error from a temporary route, deleted before the commit. Sentry 11 collects everything by default, so the scrubber is an allowlist (ADR 0028).

**Tasks**

- `@sentry/nextjs` without default PII, without session replay, and with a scrubber that removes request bodies, server action arguments, query strings (Movimientos keeps search terms in `q`) and any description or amount.

**Done when:** the scrubber is tested; a forced error reaches Sentry without sensitive data.

**Commit:** `feat(web): Sentry with PII scrubbing`

#### 7.4 Product analytics with PostHog

Split in two when it started (about 550 changed lines estimated), with the human's approval (2026-10-27). Decided with the human: PostHog Cloud US; the consent is asked in a notice above the dock, both answers of the same weight, and kept in the browser; and `category_corrected` counts only the corrections of a movement's detail.

#### 7.4a Consent and PostHog, through an allowlist

**Tasks**

- PostHog in the browser, downloaded only after the person's consent, with autocapture, session recording and everything else automatic off, nobody identified, and an allowlist in `before_send` (ADR 0029).
- The consent notice above the dock (v8 doesn't draw it), and "Medición de uso" in `/settings` to change the answer at any time; withdrawing deletes PostHog's id.
- `summary_viewed`, the first event, to prove the way to PostHog.

**Done when:** nothing loads or goes without consent, events carry no financial or personal data and no URLs with search terms (tested), and a check reaches PostHog with only what the allowlist keeps.

**Commit:** `feat(web): analytics after consent, through an allowlist`

#### 7.4b Upload and correction events

**Tasks**

- Explicit events only (`statement_uploaded`, `ingestion_failed`, `category_corrected`) with format ids, row count buckets and error codes, once each, for the files the page sent.

**Done when:** events carry no financial or personal data, and no URLs with search terms (tested).

**Commit:** `feat(web): privacy-preserving product analytics`

#### 7.5 Data flow document and privacy page

Decided with the human when it started (2026-10-27): the controller the page names is Carlos Tello, a natural person in Bogotá, with hola@xtrakto.site, which forwards to the owner's mailbox (the domain had no mail records, so the waitlist's address bounced); the page is `/privacy`, public, linked from the waitlist's footer, the analytics notice and "Medición de uso".

**Tasks**

- `docs/data-flow.md` with a Mermaid diagram: what happens in the browser, what reaches the server, what is stored and for how long, and what each third party receives (Clerk, Inngest, Sentry, PostHog; LLM providers from Stage 8).
- A privacy page in Spanish summarizing it, with deletion instructions. Note: a legal review under Colombian data protection law (Ley 1581 de 2012) is required before the public launch.
- Its link in Google's OAuth consent screen (Google Cloud project `xtrakto`), which then can be published, so any invited person signs in with Google, not only its test users (7.2).

**Commit:** `docs: data flow and privacy page`

#### 7.6 Export my data

Decided with the human when it started (2026-10-27): the CSV is for Excel in Spanish (semicolons, a decimal comma, a byte order mark), and "Descargar mis datos" holds every movement saved, also those that count nowhere, saying which count, as the right to know one's data asks; Movimientos's CSV holds what its list shows.

**Tasks:** CSV export of all the user's transactions from settings, next to the "delete my data" action ("Descargar mis datos (CSV)", `docs/ui/v8-11`), and of the selected period from Movimientos ("Descargar CSV", `v8-03`).

**Done when:** the export contains only the user's data (tested).

**Commit:** `feat(web): export my data`

#### 7.7 Profile _(added with design v8)_

`/settings` becomes "Tu perfil" (`docs/ui/v8-11`): the Xtrakto account ("Administrar inicio de sesión"), how the bank writes the holder's name (6.2), the accounts and references marked as the user's (6.3), plan usage, the privacy facts, "Descargar mis datos (CSV)" (7.6), "Borrar todos mis datos" (4.5, with the white destructive button of design system §9) and the session. Perfil joins the dock, as v8 shows, and the avatar menu's "Configuración" link (Phase 4.6) goes away (decided with the human).

Split in three when it started (about 1,000 changed lines estimated), with the human's approval (2026-10-27): the page and its place in the dock here, the account, the plan and the session in 7.7b, and how the bank writes the holder's name and what is the user's in 7.7c. Decided with the human: on phones the bar keeps Resumen, Movimientos and Subir and puts the rest under "Más" (Pagos fijos, Categorías, Perfil), as v8 draws it without Pregúntale, which joins before "Más" in Stage 13 without moving the others; and the page moves to `/profile`. What v8 draws that a later phase brings stays out, so the copy is true today: "Tus datos" with the coverage timeline (10.2), the email notices (10.4), "Preguntas hoy" (13), and the pages and IP of PDFs (9). No phase brings "Agregar otra forma en que aparece tu nombre" or "Agregar una referencia" (a movement's detail makes a text or a number the user's, 6.3g and 6.3h), nor the "Principal" badge; and the session shows the last sign-in without the browser and system, which Clerk's session would bring along with its IP and city.

#### 7.7a Profile in the dock

**Tasks**

- Perfil (`user`) joins the dock; on phones "Más" opens what the bar can't fit, and it looks active while one of its pages is open. The avatar menu keeps only Clerk's own items.
- The page at `/profile`, with v8-11's two columns: "Privacidad y datos" (three facts true today, "Descargar mis datos (CSV)" and "Borrar todos mis datos" with the white destructive button) and "Medición de uso" (7.4a) in the side column, where v8 draws the email notices. The copy that named "Configuración" names the profile.

**Done when:** the dock fits at 360px and from `sm`, "Más" works with the keyboard, and the page works at phone width.

**Commit:** `feat(web): profile in the dock`

#### 7.7b Your account, plan and session

**Tasks**

- "Tu cuenta en Xtrakto" from Clerk: the initial, the name, the email, how the user signs in ("Entras con Google") and "Administrar inicio de sesión", which opens Clerk's profile.
- "Tu plan": the statements of the month with their meter and when they renew (5.4b), and the 10 MB limit.
- "Sesión": the last sign-in, and "Cerrar sesión".

**Done when:** each section reads right for a test account, at phone width and with the keyboard.

**Commit:** `feat(web): your account, plan and session`

#### 7.7c How the bank writes you and what's yours

**Tasks**

- "Cómo te escribe el banco": the holder's name as the statements print it, and the texts that the rules of the holder's name recognized (6.2), whole or cut.
- "Tus cuentas y lo que es tuyo": the accounts, and the user's rules that make something theirs (Nequi numbers, cards, investments, transfers between their accounts; 6.3), each with an "×" that undoes it as a movement's detail does (6.3h), through an action that takes the rule's id and checks that it's the user's.
- The page's subtitle becomes v8's.

**Done when:** every section shows the user's data or its empty state, another user's rule can't be undone (tested), and it works at phone width and with the keyboard.

**Commit:** `feat(web): how the bank writes you and what's yours`

#### 7.8 Sample data to explore _(added with design v8)_

Decided with the human when it started (2026-10-28): the example is a user of its own, with invented data, which the data pages read while a cookie says so, and which no action can change (ADR 0030); its data is a quarter written for the demo, July to September 2026, since the seed's fixtures reach into 2027; and it stays one phase, at about 500 changed lines estimated.

**Tasks:** "Explorar con datos de ejemplo" (`docs/ui/v8-17`): a read-only demo loaded with the synthetic fixtures, so someone without statements can see every screen. It also brings back "Ver con datos de ejemplo" in the empty summary (`v8-12`) and in onboarding's last step, left out in Stage 5.

**Commit:** `feat(web): explore with sample data`

---

### Stage 8 — LLM layer

**Goal:** one observable, cost-bounded way to call LLMs, and the first LLM features: a category for what no rule knows, and "Tu extracto, traducido".

Planned with the human on 2026-10-29 and 2026-10-30: ten sub-phases (about 3,100 lines of code), with these decisions.

- **The LLM sees only what no rule names.** Deterministic first (ADR 0009): it categorizes the payments at a merchant no rule knows (`unknown_merchant`, "Otros", 6.2a) and the movements no rule knows at all; never a best guess the quick review asks about, nor a movement the user decided. It chooses among real spending's categories for money going out and income's for money coming in, never "moved": that needs the user's own accounts, which only the rules, the holder's name and the user know. A payment at a merchant stays real spending whatever it answers.
- **DeepSeek's own API (gate 8.1).** Xtrakto is a personal, non-commercial project to learn with, free for whoever wants to try it: the human chose DeepSeek, where they have credits, knowing that its API keeps data in China, may train on it and states no retention period. Whoever uses the app accepts it, as the privacy page says from 8.5b; the legal review before a public launch (16.4) stands.
- **What DeepSeek receives:** each distinct text once, redacted (`redactPii` with the holder's name), with the direction of its money; never an amount, a date, a reference or the account. A cache shared by every user keeps the answers by redacted text and prompt version, without a link to any person (decided with the human). Evals use invented texts only: no real text, redacted or not, goes to a provider from a development machine, and the human checks real files in production with their own account.
- **In the background, never in the way:** the calls run in a step after the statement's transaction (ADR 0019, amended) and return counts only. A provider failure or a reached limit never fails an upload: those movements keep the rules' category and wait for the next run (system design §1).
- **Titles from the rules first** (decided with the human). "Tu extracto, traducido" (`v8-01`, `v8-03`) titles a movement from its rule, which knows what interest, the 4x1000, a Nequi send or a card payment are, and asks the LLM only for the payments no rule names. The line under a title is the code's (what it counts as, the days it repeats, a sum), so numbers never come from the model. The outline's "explanation per pattern" narrows to that, since the rules already know what each bank operation means.
- **Limits for the calls the app makes on its own:** a cost per user and month and a platform budget (8.3). The chat's questions per day and requests per minute move to 13.4, where a person first triggers a call.
- **Telemetry through an allowlist,** as Sentry's and PostHog's: Langfuse gets the model, tokens, cost, latency, and the prompt's name and version, never a prompt's or an answer's content.

#### 8.1 [HUMAN] AI module with primary and fallback providers

Decided with the human on 2026-10-30 (gate): DeepSeek's own API, where the human has prepaid credits, with a key only for this project. `deepseek-flash` answers and `deepseek-v4-pro` is the fallback, on the same account: a second model covers an answer the schema rejects; when the whole API is down, the movements wait for the next run. Claude Haiku 5.5 and GPT-6 Luna, direct or through Vercel's AI Gateway, were weighed.

**Human:** create the project's DeepSeek key and put it in `.env.local` and in Vercel's production environment; the prepaid balance is its spend limit.

**Tasks**

- `lib/ai`, server-only and the only module that imports the Vercel AI SDK and its provider (rules §14), with DeepSeek's own package (`@ai-sdk/deepseek`; a bare model id would go through Vercel's AI Gateway): a structured call validated with Zod, with a timeout per attempt. When the primary model fails, times out or answers what the schema rejects, one attempt on the fallback model, by hand, since the SDK has none; then an expected error. The SDK's errors carry the model's answer, so `lib/ai` turns them into codes (the model and what failed) before a log, Inngest or Sentry sees them (ADR 0019).
- The key in `lib/env.ts`: required on Vercel's production, optional elsewhere, where the module says it's off.
- An ADR: DeepSeek and its models, its data policy (China, possible training, no stated retention) and why it fits this project, and the fallback.

**Done when:** tests cover the fallback (an error, a timeout, an answer the schema rejects) and errors without content; a call with an invented text reaches each model.

It came out at about 95 lines of code; `CLAUDE.md` gains its rule in a commit of its own.

**Commits:** `feat(web): AI module with primary and fallback providers`, then `docs: LLM calls only through lib/ai`

#### 8.2 Versioned prompts and Langfuse tracing

Decided when it started (2026-10-30): Langfuse's older REST ingestion closes on 16 November 2026 and its SDK needs OpenTelemetry beside Sentry's, so each call goes to Langfuse's OpenTelemetry endpoint as OTLP's JSON written by hand, with no SDK and no tracer provider (ADR 0032). The price table moves here from 8.3, since Langfuse needs each call's cost.

**Human:** create the Langfuse Cloud project and put its keys in Vercel's production environment.

**Tasks**

- Prompts as versioned files (`prompts/<name>.v<n>.ts`): name, version, instructions and the answer's schema. `lib/ai` takes a prompt, never a loose string.
- Every call records a trace in Langfuse by hand, with a generation for each attempt: its model, tokens, cost, times, prompt name and version and outcome, never an input or an output; off without its keys, as Sentry. Each call's cost comes from a price table per model in code, since providers report tokens. An ADR, as 0028 and 0029.
- The AI SDK's own telemetry stays off on every call, so no span with a prompt reaches Langfuse or Sentry; Sentry's AI integration is also told to record no inputs or outputs, which a call could otherwise turn on (`dataCollection.genAI` is already off).
- Langfuse Cloud in the US region, as the other services but DeepSeek. `docs/data-flow.md` and system design §4 gain it, with what it keeps: the free plan shows 30 days and deletes nothing.

**Done when:** tests show that only the allowlist reaches Langfuse; a check call shows there with its model, tokens, cost and latency and nothing else.

It came out at about 250 lines of code; `CLAUDE.md` gains its rule in a commit of its own.

**Commits:** `feat(web): versioned prompts and LLM tracing`, then `docs: LLM telemetry only through its allowlist`

#### 8.3 Usage tracking and limits

Decided when it started (2026-10-30): the platform's budget is a constant in code, USD 3 a month under the prepaid balance at DeepSeek, instead of an environment variable that Vercel would need anyway; `llm_usage` keeps a row per attempt, since each one has its model and cost, and the prompt's name says the feature; and every call takes a ledger (`AiLedger`) that checks its limits and saves what it used, a user's in `features/llm-usage`, so `lib/ai` depends on no feature and no call skips the limits.

**Tasks**

- `llm_usage`: one row per call, with its user, feature, prompt and version, model, tokens, cost in millionths of a dollar (integers, as money) and outcome; forced Row-Level Security on `user_id`.
- Each call's cost from 8.2's price table.
- Before every call: the user's month under USD 1, and the platform's under its budget (an environment variable), by calendar month in Bogotá as the statements' limit; the platform's total through a `SECURITY DEFINER` function without parameters, as the daily cleanup's (ADR 0014). Over a limit the call doesn't happen, and the caller gets an expected error.
- At 80% of the platform's budget, one Sentry message a month, which alerts the owner; at 100%, every call stops.
- "Tu plan" (7.7b) says, only when the user's month ran out, that the movements no rule knows wait for the next month.

**Done when:** tests cover the user's limit and the platform's budget, the 80% alert, the month's boundary in Bogotá, and that a user's usage neither counts for nor shows to another user.

It came out at about 245 lines of code; the design rules gain the plan's note in a commit of their own.

**Commits:** `feat(db): LLM usage and the platform's month`, `feat(web): LLM usage and cost limits`, then `docs(rules): your plan when the AI's month ran out`

#### 8.4 Evaluation harness and the categorization prompt

Decided when it started (2026-10-30): the runner is a script of `apps/web`, since it asks the prompt through `lib/ai` and a package can't import an app, while `@xtrakto/evals` keeps the sets, the metrics, the thresholds and the report; `lib/ai` reads only its own variables, so the eval runs where the app's others aren't set, as in CI, and a call can ask one model alone; and an answer counts from a confidence of 0.7, in the eval and when saved (8.5b).

**Tasks**

- `@xtrakto/evals`, pure TypeScript as `@xtrakto/core`: labeled sets as JSON, the metrics (accuracy, macro-F1, coverage above the confidence threshold) and a report of figures only.
- The categorization prompt v1 and its service: distinct redacted texts with their direction, in batches; each answer a category of the kinds allowed and a confidence, validated with Zod.
- A set of at least 200 invented texts in Bancolombia's style that no rule knows (purchases, QR and PSE payments at merchants of every category, money coming in), each with its category; some ambiguous on purpose, which should come back below the threshold.
- `pnpm --filter web eval` runs the set against both models, caps its own spend and fails under the thresholds, set with the human from the first run. CI runs it only when the prompts, `lib/ai` or the sets change, with the DeepSeek key as a GitHub secret.

**Done when:** the first run's figures and cost per model are in the phase log, and both models meet the thresholds.

It came out at about 550 lines of code, past the 400 a phase should hold, and lands in commits of one pull request (decided with the human): the AI module's changes, the harness with its set, the prompt with its service, and the runner with its workflow; `CLAUDE.md` gains the command in a commit of its own.

**Commits:** `feat(web): LLM calls an eval can make`, `feat(evals): evaluation harness and the categorization set`, `feat(web): categorization prompt and its service`, `feat(web): categorization eval for both models`, then `docs: run the LLM evals`

#### 8.5 LLM categorization fallback

Split in two when planned (about 650 lines).

#### 8.5a LLM categories in the database

Decided when it started (2026-10-30): a movement keeps the LLM's answer for its text in a column of its own (`llm_category_id`), as it keeps the table's rule, so undoing a user's rule gives it back without asking again; the cache keeps the answers under the confidence threshold too, so their texts aren't asked again, and the threshold applies when an answer is written to movements (8.5b); and a movement waits when it has no category or only the table's "Otros" for a merchant it doesn't know (`unknown_merchant`), in any statement, unless a verified quarterly statement hides it.

**Tasks**

- The answers' cache, without anyone's data: the prompt's name and version, the redacted text and its direction, the answer and the model; forced Row-Level Security that lets the application read and add only.
- A movement the LLM categorized has `category_source = "llm"` and keeps the table's rule that matched (`unknown_merchant`), or none; the CHECKs and ADR 0025 follow. The user's rules still come first, and undoing one gives back the LLM's answer.
- The user's movements waiting for the LLM, in every statement, and an answer written to every movement with its text.

**Done when:** database tests prove what waits (never a guess, the user's, a moved one or a hidden one), an answer reaching every movement with its text, the user's rules first and their undo, and a cache without anyone's data.

It came out at about 285 lines of code.

**Commit:** `feat(db): LLM categories and their cache`

#### 8.5b Categorize after ingestion

Decided when it started (2026-10-30): up to 8 rounds of one batch each, as steps of the ingestion function, which lets Inngest's checkpointing chain steps in one request for 15 seconds only, so a round's two attempts of 20 seconds end within the route's 60 (ADR 0033); every text is redacted with all the user's holder names; and the privacy page also names Langfuse, which 8.2 left out.

**Tasks**

- A step after `ingest` (ADR 0019, amended): it reads the user's movements waiting, takes the cache's answers, sends the rest within 8.3's limits, saves the answers above the threshold and returns counts only. A provider failure or a limit ends it without failing the job.
- The detail panel's reason for the LLM's category, saying it was AI and from what (design system §9); it is corrected as any other.
- `docs/data-flow.md`, the privacy page (DeepSeek, what it receives, the transfer to China, and that it may train on it) and system design §4, §6 and §10; an ADR.

**Done when:** an upload of a synthetic file gets its unknown merchants' categories from the LLM, uploading it again sends nothing, and with the providers down the upload ends as before; checked in a local browser.

It came out at about 180 lines of code; the design rules gain the AI's reason in a commit of their own.

**Commits:** `feat(web): LLM categorization after ingestion`, then `docs(rules): the AI's reason in a movement's detail`

#### 8.6 "Tu extracto, traducido"

Split in four when planned (about 1,350 lines): the rules' titles, the LLM's, the summary's card, and the pages that wait for plain words (6.5, 6.5c, 6.8b, 6.8c).

#### 8.6a Titles from the rules

Decided when it started (2026-10-30): a movement's title is its rule's while its category is the rule's, and its category's once the user or the LLM gave another, so the title needs no category source; the utility rules name what was paid by their words (energía, gas, agua, celular o internet, televisión), and a withdrawal at a _corresponsal_ says so; a payment no rule names is "Compra en un comercio" until 8.6b, and money in nothing names keeps its bank text as the title.

**Tasks**

- Each rule of the table says what its movements are in plain words ("Intereses de tus ahorros", "Retiro en cajero", "Envío por Nequi", "Pagaste tu tarjeta"), with what was paid where the rule's words name it ("Pago de energía"). The title follows the category when the user decided it.
- Movimientos's rows and the detail panel's title show it, with the bank's text under it as printed (design system §9); the bank's `0` keeps "Sin descripción del banco".

**Done when:** every rule has a title (tested), and Movimientos reads right at phone width and with the keyboard.

It came out at about 230 lines of code; the design rules gain the titles in a commit of their own.

**Commits:** `feat(core): movement titles in plain words`, `feat(web): titles in Movimientos`, then `docs(rules): titles in plain words in Movimientos`

#### 8.6b Titles from the LLM

Decided when it started (2026-10-30): the title is saved with the answer, in the cache and on the movement, only from a confidence of 0.7, as the category; a title that doesn't read in plain words is dropped and the category stays; a payment no rule names without the LLM's title keeps 8.6a's "Compra en un comercio" rather than its bank text; and the movements prompt v1 categorized wait no more, so they aren't asked again and keep their category's title.

**Tasks**

- The categorization prompt v2 also names the payment in plain words for the texts no rule names ("Compra en una tienda en línea"), cached as v1's answers; the eval gains the titles' checks (length, no placeholders or digits, sentence case).
- Wherever 8.6a shows a title, a payment no rule names shows the LLM's, else its bank text.

**Done when:** an upload of a synthetic file titles its unknown merchants, and the titles pass the checks.

It came out at about 100 lines of code, in commits of one pull request: the titles from the database to Movimientos, the eval's titles' share, and the design rules.

**Commits:** `feat(web): LLM titles for what no rule names`, `feat(evals): the titles' share`, then `docs(rules): the LLM's titles in Movimientos`

#### 8.6c Your statement, translated

Decided with the human when it started (2026-10-30): a line is a bank text, its money's way and its category, showing its largest movement in the period; "Todo" first takes the largest line of each kind that has one (income, real spending, money that moved out, money that came back, a guess to review), as v8 explains several things at once, then fills to five by amount, and every other filter shows its five largest; the explanation is the first that holds of the guess to confirm, a fixed payment's days, what money that moved is, what its text adds up to in the period, and what it counts as; the filter lives in the URL (`?lines=`), each line opens its detail in Movimientos, and "Pregúntale a tu extracto" beside it waits for Stage 13. Estimated at 550 to 650 lines, it lands in commits of one pull request.

**Tasks**

- The summary's card of `v8-01`: the period's main lines (which ones, decided when it starts), each with its title, the bank's text, a line of the code's (what it counts as, the days it repeats, what it adds up to), its channel and amount; the filters Todo / Gasto / Movido / Ingresos / Por revisar, and "Ver los N movimientos".
- Onboarding's first step gains "Traduce cada movimiento", left out in 5.8.

**Done when:** the card renders from seeded data, works at phone width and with the keyboard.

It came out at about 580 lines of code, in the commits planned: the design rules, the summary's movements with what a list shows of them, the lines and their explanations in core, and the card with the welcome's feature.

**Commits:** `docs(rules): your statement, translated`, `feat(db): what a list shows of the summary's movements`, `feat(core): a period's main lines and what they mean`, then `feat(web): your statement, translated`

#### 8.6d Plain words in Pagos fijos and Categorías

Decided when it started (2026-11-03): a fixed payment is named for what it pays where the rules say it, a home service by the utility rules' words ("Energía", "Gas", "Agua") and a loan, a card, savings or the user's own account by its category ("Cuotas de tu crédito"), else by the LLM's title (8.6b), else by who was paid, as before; a category's places stay as the bank writes them but a home service's, since neither the rules nor the LLM give a business's name (decided with the human); and a week counts its category's payments in its own word ("pedidos"), "pagos" in the rest.

**Tasks**

- Pagos fijos's titles and icons ("Energía", "Cuotas de tu crédito", `v8-04`), "Pendiente: gas" in the calendar, and words of their own instead of "Revisa tu consumo o la tarifa." (6.5c).
- A category's detail names its places and movements in plain words ("App de domicilios", "pedidos", `v8-06`).

**Done when:** both pages read right from seeded data, at phone width and with the keyboard.

It came out at about 235 lines of code added and 50 deleted, besides about 35 moved to share how a movement's title reads, in commits of one pull request (decided with the human): the design rules, the shared title, the fixed payments' names with the core they need, and a category's detail. The core and Pagos fijos land together because each half fails the other's tests alone.

**Commits:** `docs(rules): plain words in recurring payments and categories`, `refactor(web): share how a movement's title reads`, `feat: name fixed payments for what they pay`, then `feat(web): plain words in a category's detail`

### Stage 9 — PDF statements

**Goal:** read Bancolombia's PDF statements, the quarterly statement and the movements export, exactly as their Excel versions, in the browser, without the file or its password leaving it.

Planned with the human on 2026-11-03: six sub-phases (about 1,800 lines of code), with these decisions.

- **Parsers first, the screen last** (decided with the human). 9.1 to 9.3b live in `@xtrakto/parsers` and are tested in Node; 9.4a and 9.4b open PDFs in the app once both formats read, so production's copy stays true in every phase. The outline put the worker and the password in 9.1 and the edge cases in a 9.4 of their own: extraction now detects them (9.1) and the upload screen explains them (9.4a).
- **A password when the file has one** (decided with the human). Any encrypted PDF asks for its password and opens. The copy never says that every quarterly statement has one, since the human's three open without it, so v8's tag "PDF con contraseña" reads "PDF". The password that opened one PDF is tried on the other encrypted PDFs of the same choice (decided with the human): it lives in the page's memory only, until none waits, its file is removed or the screen closes, and never reaches a request, a log, Sentry or PostHog.
- **The movements PDF names its account and its holder** (decided with the human). Unlike its Excel, it prints the whole account number and the holder's name: it identifies the account by its last 4 digits, as the quarterly statement does, so the upload screen doesn't ask where it goes, and the account keeps the name for the rules of the holder's name (6.2a). Account resolution, coverage, versions and "Encadenado" already depend on the digits and the balances, never on the format: no schema change.
- **Each PDF is a format of its own** (`bancolombia-savings-quarterly-pdf`, `bancolombia-movements-export-pdf`), so its content hash differs from its Excel twin's: the PDF and the Excel of one quarter are two versions of its period, and the second adds nothing; a movements PDF and an Excel of the same range deduplicate through their fingerprints.
- **Parity with the Excel twin is the ground truth.** The committed PDF fixtures are the invented statements of the Excel fixtures, laid out as the bank prints them, and give the same movements; the private tests compare the human's three quarterly and five movements pairs, counts only.
- **pdf.js in the extraction worker** (an ADR in 9.1): `pdfjs-dist`'s legacy build, imported only when a PDF is read, so neither the server nor an Excel upload loads it; its worker module runs in the same thread; no `eval`, and no fonts or CMaps fetched.
- **Positioned text travels.** The browser sends the `pdf` variant of the extracted content (1.5a), minimized per format: no address, city, branch, download time or IP. The parsers rebuild rows from positions on both sides: the browser for the preview, the server as the authoritative parse.
- **Left for later:** what v8 draws for other phases: "Verificado por tu extracto trimestral", "referencias agregadas" and interest a day apart (10.1), the coverage timeline (10.2) and "¿Otro banco?" (11.3). An encrypted PDF's page count shows once it opens, not before, as `v8-09` draws it.

#### 9.1 PDF text extraction

**Tasks**

- `extractPdf(bytes, { password })` in `@xtrakto/parsers` gives the `pdf` content: each page's horizontal text items, their text in NFC (the follow-up of 2.1), `x` and `y` from the page's top left, and their width and height, rounded. Empty items and rotated text are dropped.
- Expected errors as codes with a reason, as `extractSpreadsheet`'s: a password needed, a wrong password, no text layer (a scanned PDF), more than 30 pages (checked before reading them; core exports `MAX_PDF_PAGES`), and a damaged file.
- `fixtures/pdf-writer.mjs` (pdfkit, a development dependency) writes text at given positions, and the edge cases: encrypted with an invented password, an image only, 31 pages and damaged bytes, each with its test.
- The private loader reads PDFs too, as bytes and never names; a private test extracts every real PDF and reports counts only: pages, the most items on a page, decomposed letters and ligatures.
- An ADR, with its row in system design §12: pdf.js in the extraction worker, its pinned version (after the fix of CVE-2024-4367), its options, and the alternatives (pdf.js's own worker, extraction on the server, which ADR 0008 rules out).

**Done when:** each case has its test and every real PDF extracts; a local check, not committed, runs `extractPdf` in the extraction worker of a production build, and pdf.js stays out of the server's bundle and the page's.

It came out at about 190 lines of code, besides the 50-line writer.

**Commit:** `feat(parsers): PDF text extraction`

#### 9.2 Rows from text positions

Found while building it (2026-11-03), on the real files: the quarterly statement centers its titles over columns whose text starts at their left, so a cell alone on its line, such as the end marker, sits nearer the date's title than its own; and the movements export lifts a reference over two lines half a line above its row's date. Columns are placed by their titles, then by the edge their cells line up on, and a wrapped cell can start above its row.

**Tasks**

- Text items become lines by their `y`, with a tolerance relative to their height; each line's items in `x` order, joined into segments with the spaces their gaps hold.
- A table is found by its header's names in order, ignoring accents and case. Each line's segments go, in order, to the columns they sit nearest: by their titles first, then by the edge most of a column's cells share (the left of text, the right of amounts), learned from the lines with several cells. The result is rows of text cells (`SheetRows`, `null` when empty), page after page, with each page's repeated header.
- Where a format wraps a cell (the movements PDF), a line without the anchor cell, its date, joins its row: the one above it, also across a page break, or the one right below, whose date it sits just above; a page's footer stays a row of its own. Never in the quarterly statement, whose end marker stands on a line of its own.
- Synthetic fixtures of text items: in column order, as the quarterly statement writes them from page 2, with small offsets, right-aligned amounts, cells over two lines, empty cells and several pages.

**Done when:** each fixture gives its expected rows.

It came out at about 310 lines of code, past the 210 estimated, in one commit.

**Commit:** `feat(parsers): rebuild PDF rows from text positions`

#### 9.3 Quarterly statement PDF parser

Found while building it (2026-11-03), on the real files: where the spreadsheet's description has two spaces in a row, the PDF prints one, so the two formats' raw texts differ there while their normalized texts and fingerprints don't. `minimize` keeps the very text items `parse` reads, so 9.2's segments keep their items and its tables say which column each segment went to; the pages' footers are dropped before the rows are read, so a movement's row doesn't depend on whether they were sent.

**Tasks**

- `bancolombiaQuarterlyPdfParser` (`bancolombia-savings-quarterly-pdf`) reads Appendix A.3:
  - Page 1's header by its labels: `DESDE` and `HASTA`, `CUENTA DE AHORROS`, `NÚMERO` and its last 4 digits, and the holder, the first line of the block without labels at its left, above the summary.
  - The summary by label, each amount the first one to its right. `VALOR INTERESES PAGADOS` is the Excel's `INTERESES`; `CUENTAS X COBRAR` isn't read.
  - The movements with 9.2 and the Excel parser's readers of a row, shared in a refactor: `d/mm` dates, amounts, `|¡` restored as `ñí`, long numbers masked (ADR 0012) and `FIN ESTADO DE CUENTA`.
  - Each page's header and footer, skipped by what they say, never by fixed positions.
- `minimize` keeps only what `parse` reads, at its position: no address, city, branch, promotions, footer or repeated page headers, and the account number as its last 4 digits; idempotent.
- `canParse`, the default registry, `FormatId` and the web's maps keyed by it.
- `generate:fixtures` writes `quarterly-basic` and `quarterly-large` as text items, laid out as the bank prints them in PDF.

**Done when:**

- Every PDF fixture gives the same statement as its Excel twin, every field but `sourceRow` and the raw description's repeated spaces.
- The three private pairs do too, reconcile, parse the same once minimized and keep no personal data.
- An ingestion test saves an Excel fixture and then its PDF, and the other way around, and the second adds nothing.

It came out at about 490 lines of code, past the 400 a phase should hold, and lands in two commits of one pull request: the readers it shares, then the parser.

**Commits:** `refactor(parsers): share the quarterly statement's readers and each PDF table's columns`, then `feat(parsers): Bancolombia quarterly statement PDF parser`

#### 9.3b Movements export PDF parser _(added with design v8)_

Found while building it (2026-11-03), on the real files: the bank writes `null` itself for some movements without a reference, in the spreadsheet too, whose parser read it as a code: both formats now read it as none. Where the spreadsheet's description has two spaces in a row, the PDF prints one, as the quarterly statement's does (9.3). One of the five pairs isn't one download, since its spreadsheet ends a day earlier: the private test compares each PDF with the spreadsheet that shares the most of its movements, on the days both cover.

**Tasks**

- `bancolombiaMovementsPdfParser` (`bancolombia-movements-export-pdf`), the fourth format ("Movimientos de la Sucursal Virtual (PDF)"), reads Appendix A.2b:
  - The holder, the account type and the whole account number, kept as its last 4 digits: the format identifies its account (`identifiesAccount`).
  - Dates such as `3 sep 2026` (with or without a dot, `sep` and `sept` alike) and amounts such as `-$ 1.234,56`, through new helpers in core.
  - Descriptions and references wrapped over two lines, joined (`docs/ui/v8-08`); each joined description reported with a warning code of its own, for the upload result (9.4b).
  - A `null` reference read as none; reference kinds and the ascending, stable order as the Excel export's; the period from the rows, and no balances.
- `minimize` drops the download's date and time and each page's IP address, keeps the account number as its last 4 digits, masks descriptions and keeps references whole, since the server hashes them.
- PDF fixtures from `movements-basic` and `movements-overlap`, with wrapped lines, `null` references and an IP address for documentation (`203.0.113.0/24`).
- System design §3: the movements PDF names its account.

**Done when:**

- The fixtures and the five private pairs give the same movements as their Excel twins; the private test counts the fields that differ.
- In ingestion, a movements PDF goes to the account its digits name, also when the user has several; it adds nothing after its Excel twin, and it's hidden on a verified quarterly statement's days.

It came out at about 400 lines of code, besides a 120-line layout script, and lands in two commits of one pull request: core's readers of the PDF's dates and amounts, then the parser.

**Commits:** `feat(core): dates and amounts as the movements export's PDF prints them`, then `feat(parsers): Bancolombia movements export PDF parser`

#### 9.4 PDFs in the app

Split in two when planned (about 650 lines): the upload screen, then the rest of the app.

#### 9.4a PDFs on the upload screen

Found while building it (2026-11-03): v8-09 draws the password for one file, and several can wait, so the form sits under its file's row, the row's whole width on phones, and stays while the password typed is tried, keeping its focus. A PDF that asks for its password is a state of its own, never a failure, so it's no event. The password that opened a PDF is remembered while any file waits, so a PDF still being read when it opened is tried too, and forgotten once none waits or its file is removed. `generate:xlsx` had failed since 9.3 on the PDF fixtures: it writes the spreadsheet ones only.

**Tasks**

- The picker and the drop zone take `.pdf` too. The extraction worker turns asynchronous, knows a PDF by its first bytes (`%PDF-`) and reads it with `extractPdf`, which downloads pdf.js only then; its messages carry the password.
- The password, in the file's row on the attention surface, as `docs/ui/v8-09` draws it:
  - "Este PDF tiene contraseña", the field with show and hide, and the hint "En Bancolombia suele ser tu número de documento, sin puntos ni espacios. No la guardamos.".
  - "Abrir PDF" and "Elegir otro archivo".
  - A wrong one says so and asks again; the one that opened a PDF is tried on the others waiting (above).
  - With the keyboard, the focus goes to the field and Enter opens the file.
- Each problem in plain Spanish (`v8-13`): a scanned PDF, more than 30 pages, a damaged PDF, "no es un Excel ni un PDF", and "el Excel o PDF que descargaste de tu banco". The final ones join `FILE_PROBLEM`, so `ingestion_failed` counts them; a password asked for or mistyped is no event.
- The file type each format comes in (Excel or PDF), in the tags, the file's icon (`file-text` for a PDF) and "Archivos subidos".
- `generate:pdf` writes git-ignored PDFs for manual uploads: both formats, encrypted with an invented password, scanned, 31 pages and damaged.
- `docs/data-flow.md` and the privacy page (what a PDF sends, its address and IP discarded, and the page's date), system design §1, and the design rules.

**Done when:**

- In a local browser, every synthetic PDF reads or explains itself, at desktop, 390px and 360px and with the keyboard.
- One password opens several PDFs, and it shows in no request, log or event.
- **Human:** uploads a real PDF in a throwaway account.

It came out at about 570 lines of code (about 450 estimated), besides an 87-line `generate:pdf`, and lands in commits of one pull request: the design rules, `generate:xlsx`'s fix, telling a PDF by its bytes with the PDFs for manual checks, and the screen; `CLAUDE.md` gains `generate:pdf` in a commit of its own.

**Commits:** `docs(rules): PDFs on the upload screen`, `fix(parsers): generate:xlsx writes the spreadsheet fixtures only`, `feat(parsers): tell a PDF by its bytes, and PDFs for manual checks`, then `feat(web): read PDF statements on the upload screen`

#### 9.4b PDFs across the app

Found while building it (2026-11-04): v8-08's rows are the movements the file has, so its first step counts them as rows beside the PDF's pages, from what the page read: the pages as the file has them, and the descriptions the movements PDF joined (9.3b's warnings). After a reload the page holds none of that, and the step counts the movements as before. The movements PDF prints the holder's name (9.3b), so the welcome and the profile, which said the name comes from the quarterly statement, name that PDF too. A quarterly PDF that doesn't reconcile shows a PDF's chip in its result.

**Tasks**

- The upload screen's copy (`v8-07`): "en Excel o PDF" in its subtitle, "Hasta 10 MB y 30 páginas por archivo." under the drop zone, Excel and PDF in "Bancolombia: lo que ya leemos", and the password and the IP in "Cómo cuidamos tus datos".
- The upload result's first step for a PDF, while the page holds what it read (`v8-08`): "2 páginas · 48 filas. Unimos 3 descripciones partidas en dos líneas."
- The welcome (`v8-15` to `v8-17`) and the empty summary's download paths (`v8-12`) in Excel or PDF.
- The profile's "Y hasta 30 páginas por PDF." and "Ni tu dirección ni la IP que traen algunos PDF." (`v8-11`), left out in 7.7.

**Done when:** every screen reads right, at 390px and 360px and with the keyboard.

It came out at about 160 changed lines of code, besides the upload result's copy, about 40 lines moved to a file of its own so the upload's constants stay under 300 lines, in two commits of one pull request: the design rules, then the app.

**Commits:** `docs(rules): PDFs across the app`, then `feat(web): PDF statements across the app`

### Stage 10 — Monthly use and retention

**Goal:** make each month's upload worth it: a movements file and its quarterly statement join movement by movement, each account shows the months it has and those it misses, the balance the bank shows today checks the days only movements files cover, and email says when the files are ready and, once a month, which file to download.

Planned with the human on 2026-11-04: eleven sub-phases (about 3,500 lines of code), with these decisions.

- **A movements file joins its quarterly statement movement by movement.** Its movements on a verified quarterly statement's days stay hidden, as Stage 5 left them, and each gains a link to the movement it repeats (`matched_transaction_id`), which takes its reference and keeps how the file wrote it. Coverage stays the only way a movement is hidden, so the predicate of what counts and its readers don't change: ADR 0018 had 10.1 clear the coverage of what it matched, and 10.1a amends it.
- **Two movements files need no matching, once checked across a month's end.** The outline asked to match them too: 2.3 saw overlapping exports date the same interest differently, which 2.8 explained by the export dating each interest on the day it was paid, whatever the range. The human's five exports bear it out for ranges that end mid-month, whose last day holds one interest row, not two (counts only); none crosses a month's end, so 10.1a checks two that do. Two movements files that overlap then give the same fingerprints and already deduplicate, as a range's Excel and PDF do.
- **"Fuente" names the files that saved a movement.** A movement that five movements files bring is saved once, by its fingerprint, so only the first of them is known: "Fuente" names the quarterly statement and that file, and v8's "×2" and five sources stay out.
- **Today's balance is a check, never a source** (decided with the human). The days only movements files cover show their balance when the latest verified closing balance, plus the movements that count since, gives the balance the person typed; when it doesn't, they show none, and say by how much it's off and that a file may be missing. v8 doesn't draw it: 10.3 builds it from v8's pieces.
- **"Año" on every page with a period** (decided with the human): Resumen, Movimientos, Pagos fijos, Categorías and a category's detail read a year, which adds up the quarters the person has; the quick review, its banner and its links stay by quarter.
- **Email as v8's "Avisos" draws it** (decided with the human): "Cuando tu archivo esté listo", "Si hay algo por revisar" and "Si un pago fijo sube" on, in one email per batch of files, and "Resumen del mes" off. The outline's monthly reminder goes inside "Resumen del mes", the only monthly switch v8 draws: the month's summary is ready, or which file to download. No email carries an amount, a bank's text, a name, an account's digits or a file's name.
- **Notices are the first preference the database keeps.** Analytics consent lives in the browser (ADR 0029), where a background function can't read it. The address comes from Clerk when an email goes and is never stored; it's asked outside `withUserContext`, which allows no network calls.
- **One-click unsubscribe, without a session** (decided with the human): a link the server signs (HMAC), with `List-Unsubscribe` and `List-Unsubscribe-Post`, which only turns its notice off for its person and answers the same whatever it gets. It is the second exception to checking the session (rules §7), with an ADR; the profile turns the notice back on.
- **Left out:** the bell v8 draws in the header belongs to no phase ("Avisos: Solo por correo"), and a day missing inside a month isn't a gap: the timeline reads months.

#### 10.1 Cross-format deduplication

Split in three when planned (about 850 lines), the last two with the human's approval: the matching, the upload result, then Movimientos.

#### 10.1a Match movements across formats

**Human:** add to `packages/parsers/fixtures/private/` two movements exports around a month's end: one that ends on its last day and one that crosses it.

**Tasks**

- `transactions.matched_transaction_id`: on a hidden movement, the movement that counts and that it repeats, which its keys keep in the statement that hides it, one hidden movement each. A migration, and ADR 0018 amended.
- `matchMovements` in `@xtrakto/parsers`, since it's the bank's knowledge, pairs a movements file's movements with a verified quarterly statement's, on the days it covers, by:
  - the date, as the export dates interest on the day it was paid (Appendix A.2);
  - the normalized description, or the one the quarterly statement cut before an accented letter;
  - the amount;
  - and their order among equal ones.

  The private comparison of the real files moves to it.

- In `ingest`'s transaction, once the statement is saved, whichever came first: the account's hidden movements without a match meet the movements of the verified quarterly statement that hides them, so what was saved before 10.1 matches with the account's next upload. A match links them, and the movement that counts takes the file's reference (its HMAC, last 4 digits and kind) when it has none.
- The reference changes a category only where it decides one: the user's rule for it, or the table's rule that asks for one, so a Nequi send with its number waits for the review and keeps that rule's id, which the review groups by. A guess the user answered "No sé" stays answered, and a category the user chose for that movement alone stays.
- Uploaded the other way, a movements file before its quarterly statement, the answers given its movements one by one (a category for the bank's `0`, a "No sé") go to their twins, which had none.

**Done when:**

- Database tests prove both upload orders; interest a day apart and at a month's end; a cut description; identical movements in their order; a movement without a twin staying hidden; a quarterly statement that doesn't reconcile matching nothing; a "No sé" and a category chosen for one movement kept, in either order; a Nequi number marked as the user's reaching its twin; what was saved before matching with the next upload; and another user's movements never matching.
- The private test matches the human's pairs one to one through `matchMovements`, against each quarterly statement's Excel and PDF; and the two exports around a month's end give the same fingerprints on the days they share, else 10.1a matches two movements files too (counts only).

It came out at about 550 lines of code (350 to 400 estimated), past the 400 a phase should hold, in four commits of one pull request: what a matched movement takes (core), the matching (parsers), the link (database), and ingestion. The comparison of two exports around a month's end waits for the human's files.

**Commits:** `feat(core): what a matched movement takes from its twin`, `feat(parsers): match movements across formats`, `feat(db): link matched movements and carry their references`, then `feat(web): match movements across formats when saving a statement`

#### 10.1b Matches in the upload result

**Tasks**

- What a file matched, counted when read for each statement, as "Encadenado" is, so it holds in either upload order and for files saved before 10.1: its movements the quarterly statement had, those a day apart, and the references they brought (a phone's or a code's).
- The upload result (`docs/ui/v8-08`):
  - the tile "12 referencias agregadas";
  - "Verificado por tu extracto trimestral" ("Este tipo de archivo no trae saldos; lo comparamos con jul–sep y coincide.") when verified quarterly statements cover every day of a movements file and every movement on those days has its twin, also for a file uploaded twice; a file only partly covered says how many of its movements its quarterly statement had;
  - "Revisando duplicados" with how many the quarterly statement had, and that interest comes a day apart;
  - "Clasificado" with the references added, and "Lo que sigue" with the review's groups waiting and "Revisar ahora".
- "Este archivo no trae saldos" (`v8-13`): "Los verificamos cuando subas el extracto trimestral de ese periodo." and "Subir el trimestral".
- "Archivos subidos" (`v8-07`): "12 referencias agregadas", and "Completado" for a file that added references and nothing new.
- The design rules.

**Done when:** every state reads right from synthetic files uploaded in both orders and twice, at 390px and 360px and with the keyboard.

Found while building it (2026-11-04): counted when read, a reference would show in both files' rows, so each one is the later file's, the upload that carried it over, and a file uploaded again, which points at the statement saved before, shows none. A file that brought only references reads "Listo: leímos tu archivo", as v8-08 does, and a movements export its quarterly statement verified after it reads "Verificado" in "Archivos subidos". "Lo que sigue" counts the movements of the last file's quarter that wait for the review, since what's new isn't known once read, and sits under the upload card, where the results are; v8-13's "Subir el trimestral" stays out, since the drop zone is right above and this quarter's movements have no quarterly statement yet.

It came out at about 450 lines of code (about 300 estimated), besides about 85 moved: the reads of the screen's jobs went to a service of their own, which kept the upload's under the 300 lines the lint allows.

**Commits:** `docs(rules): matches in the upload result`, `feat(db): what a file matched, counted when read`, then `feat(web): matches in the upload result`

#### 10.1c Matches in Movimientos

**Tasks**

- A movement's detail (`v8-03`): "También aparece como", with the texts its files wrote unlike its own, and "Fuente", with each file that saved it.
- Movimientos's subtitle names the files it joined ("Juntamos tu extracto trimestral y 2 archivos de movimientos, sin duplicar.").
- The design rules.

**Done when:** the detail and the subtitle read right from synthetic files, and no text or file of another account's shows, at 390px and 360px and with the keyboard.

Found while building it (2026-11-04): a text that differs only in its spaces (a PDF prints one where the Excel prints two) or in how a letter is encoded isn't another way the bank wrote it, so "También aparece como" shows only a text that reads otherwise, as one the quarterly statement cut before an accented letter. The files the list joined are those that saved the period's movements, counted or hidden: a file whose movements another saved before saved none and isn't named. The sentence ends the list's line, where v8 draws it, and stays over a search or a filter.

It came out at about 210 lines of code (180 net), in two commits of one pull request: the design rules, then the database and the app together, since the database's commit alone fails the type check of the app's tests that build a movement's detail.

**Commits:** `docs(rules): matches in Movimientos`, then `feat: matches in Movimientos`

#### 10.2 Coverage and gaps

Split in four when planned (about 1,300 lines), the year in two with the human's approval: the timeline, a year as a period, then what's missing.

#### 10.2a Coverage timeline

**Tasks**

- An account's months, worked out when read, each as the timeline shows it: a verified quarterly statement, also in movements files, without balance to verify, or missing.
- The coverage timeline (design system §9): the account's months through this one, twelve at most, with its legend and a text alternative that says what it shows ("Enero a septiembre completo y verificado; octubre sin saldo").
- Where v8 draws it:
  - "Lo que tienes" on the upload screen (`v8-07`), with its sentence, "Encadenado" and the note on a month several overlapping movements files brought;
  - "Lo que tienes ahora" in the upload result (`v8-08`);
  - "Tus datos" in the profile (`v8-11`), with the files ("9 archivos: 3 trimestrales y 6 de movimientos.").

**Done when:** each status reads right from synthetic files uploaded in both orders, at 390px, 360px and on desktop.

Decided with the human when it started (2026-11-05): one phase, though estimated at about 530 lines; a month whose only file is a quarterly statement that doesn't reconcile reads as missing, since its movements count nowhere; one timeline per account, each under its label when there are several; and "Lo que tienes" goes under the upload card and "Lo que sigue", where the results are, reading "Lo que tienes ahora" once a file's result shows. Found while building it: a month a verified quarterly statement covers is verified by the statement's days, with movements or not, while the movements files of a month are those that saved its movements, as in Movimientos (10.1c), so the note on overlapping files names those.

It came out at about 730 lines of code, past the 530 estimated and the 400 a phase should hold, in the commits planned.

**Commits:** `docs(rules): coverage timeline`, `feat(db): an account's months and what covers them`, then `feat(web): coverage timeline`

#### 10.2b A year in Movimientos and Categorías

**Tasks**

- A year joins the URL's periods (`2026`), and the period selector lists it after the quarters with its coverage ("Año 2026" · "9 de 12 meses", `v8-18`), from 10.2a's months.
- Movimientos, Categorías and a category's detail read a year.
- The quick review stays by quarter: from a year, its links go to the year's latest quarter.
- Decided when it starts: what the month row shows under a year, since v8 draws a quarter's months only.
- The design rules.

**Done when:** the three pages read a year from seeded data, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-05): under a year, the row shows the year's quarters with movements, then "Año" ("Abr–jun · Jul–sep · Oct–dic · Año"), as a quarter shows its months; and a category's detail shows a year's months with movements in "Por mes", at the row's whole width when more than three, and "Semana a semana" keeps its weeks, marked at each quarter's start. Found while building it: the year is a period of its own in the code (`PagePeriod`), which only the pages that offer it read, so Resumen and Pagos fijos, until 10.2c, and the quick review keep quarters and months; a year in their URL opens the latest quarter. No link of Movimientos or Categorías to the quick review depends on the page's period: a movement's detail opens its own quarter's review.

It came out at about 305 lines of code added and 108 deleted, in the commits planned.

**Commits:** `docs(rules): a year as a period`, then `feat(web): a year in Movimientos and Categorías`

#### 10.2c A year in Resumen and Pagos fijos

**Tasks**

- The summary reads a year: "Tu año de un vistazo", the bank's figures added up from its quarterly statements, the chart, "Dónde se fue más" and "Tu extracto, traducido"; the review's banner points to the year's latest quarter.
- Pagos fijos reads a year.
- Decided when it starts: the account card's figures for a year, since the bank prints no yearly average balance.

**Done when:** both pages read a year from seeded data, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-05): a year's account card has one box, its quarterly statements' interest added up ("Intereses del año" with the four, "Intereses de 2 trimestres" without them), since the bank prints an average balance for a quarter only, and its pill counts their movements, without the chain; and Pagos fijos's bars are the year's months from January through the page's, thinner and from `xl`, each quarter's first one named. Found while building it: a year's chart starts at the opening of its first quarter with movements, on the axis that starts at 31 December, since a balance isn't known before its quarterly statement opens. A year finds its fixed payments, on Pagos fijos and in the summary, in the year that ends with its last month with movements, as that month's page does: its calendar year alone found none in February that its quarter found. And the summary's banner keeps the review's own quarter (6.3c), whatever the page's period, as it always did on a quarter, rather than the year's latest quarter.

It came out at about 310 lines of code added and 110 deleted, in two commits of one pull request: the design rules, then the pages.

**Commits:** `docs(rules): a year in Resumen and Pagos fijos`, then `feat(web): a year in Resumen and Pagos fijos`

#### 10.2d Gaps and which file to download

**Tasks**

- "Te falta abril a junio" in the summary (`v8-13`): the months that ended without movements since the account's first, with "Subir abr–jun".
- Which file brings them: for a quarter that ended, its quarterly statement; for the dates the bank still gives as movements (this month and the previous three), those movements.
- "Ver lo que tienes" beside "Ya tenías todo este archivo" (`v8-13`).

**Done when:** tests cover which months are missing and which file each one gets (a quarter that ended, the bank's window, a new year), and the notice reads right at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-05): the notice is a strip under the review banner, as wide as the page, in every period of the account; one notice names every run of months missing with each file, and its button names the one file ("Subir abr–jun") or reads "Ir a Subir" for several; and the summary's chart breaks its lines over the months the account doesn't have, left open in 10.2c. Found while building it: the months are those of the account's coverage timeline (10.2a), the last twelve at most; the months of the quarter that goes on always fall in the bank's window, so the movements it gives always bring them. After a gap the balance picks up where the next statement opens, so `dailyBalances` keeps each day's opening balance too. "Ver lo que tienes" takes the place of "Ver movimientos", as v8-13 draws one action, and moves the focus to "Lo que tienes ahora" rather than linking to it, since the URL's fragment holds the jobs. The example never shows the notice.

It came out at about 590 lines of code added and 134 deleted, past the 400 a phase should hold (about 100 of them the chart's breaks, decided with the human), in three commits of one pull request: the design rules, the coverage timeline's month helpers shared, and the feature.

**Commits:** `docs(rules): gaps and which file to download`, `refactor(web): share the coverage timeline's month helpers`, then `feat: gaps and which file to download`

#### 10.3 Today's balance as a check

**Tasks**

- In the upload result of a movements file that reaches today and that no verified quarterly statement covers, when one comes before it, an optional field for the total balance ("saldo total", not "disponible") the person's bank shows today, built from v8's pieces and shown to the human before the phase closes.
- The account keeps the latest balance typed and its day; the export of the person's data holds it, and deleting their data deletes it.
- The check, worked out when read: when the latest verified closing balance plus the movements that count since gives it, Movimientos shows each day's balance, the summary's chart its balance line, and "Tu cuenta" the period's closing balance, each saying it adds up with the person's bank; when it doesn't, no balance shows, and the account says by how much and that a file may be missing.
- `docs/data-flow.md`, the privacy page, and system design §4 and §5.

**Done when:** tests cover a balance that adds up, one that doesn't, no quarterly statement before, a day missing, and a quarterly statement that arrives afterwards; the field works at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-09): one phase, though estimated at about 800 lines; a file reaches today when its last movement is of today or yesterday, since the bank doesn't say up to which day it was asked for; and the field sits under "Este archivo no trae saldos", approved by the human before the phase closed. Found while building it: the check runs against the account's latest verified closing, and once a quarterly statement closes on or after the day typed it says nothing, since that statement's balances speak for the day. A balance typed today answers at once, another day asks again, and a later upload can make it add up, since it's worked out when read. The export holds it as a row of its own, in "Saldo después", that counts nowhere. The days it works out have a balance per day, as Movimientos, the chart and "Tu cuenta" read them, and none per movement in a movement's detail or the CSV.

It came out at about 950 lines of code added and 34 deleted, past the 400 a phase should hold (the human chose one phase), in four commits of one pull request: the design rules, the check in core, the database, and the app.

**Commits:** `docs(rules): today's balance`, `feat(core): check a typed balance against the movements that count`, `feat(db): today's balance`, then `feat(web): today's balance as a check`

#### 10.4 Email with Resend

Split in two when planned (about 700 lines): Resend with the first notice, then the other two of each batch.

#### 10.4a [HUMAN] Email with Resend and the upload notice

**Human:** create the Resend account and its sending domain, `mail.xtrakto.site`, with its records at Hostinger (SPF, DKIM, DMARC and the bounce MX), and put its key in Vercel's production environment.

**Tasks**

- `lib/email.ts`, server-only and the only module that imports Resend's SDK, as `lib/ai` is for the LLM's: off without its key, as the other services, and its errors turned into codes before a log sees them.
- The person's notices: one row per user with v8's defaults, under forced Row-Level Security; "Avisos" in the profile (`v8-11`) with "Cuando tu archivo esté listo" alone, so its copy is true today.
- One email per batch of files, once the person's files are done (Inngest's debounce by user): counts and a link, nothing else.
- One-click unsubscribe (above), with its public route and its ADR.
- An ADR for Resend: what it receives (the address and the email's words), why Resend, and the template with the brand's logo (`docs/brand.md`).
- `docs/deployment.md`, `docs/data-flow.md`, the privacy page and its date, and system design §1, §2, §4, §9 and §10.

**Done when:**

- Tests cover one email for several files, the switch, an unsubscribe link that turns off only its notice for only its person while a forged one changes nothing, and that no amount, text or name reaches an email or a log. Tests never call Resend, as they never call DeepSeek.
- An email with synthetic data reaches the human's inbox from `mail.xtrakto.site`, with SPF, DKIM and DMARC passing and outside spam, since some filters distrust `.site`.

Decided with the human when it started (2026-11-09): one phase, though estimated at about 750 lines; and when it closed, that the email landing in Gmail's spam doesn't hold it back, since the human is in no hurry to fix that (its authentication passes; see the phase log). Found while building it: only a POST turns a notice off, because mail scanners open every link, so the email's link opens a page that asks.

It came out at about 880 lines of code added and 11 deleted, past the 400 a phase should hold, in commits of one pull request: the design rules, the database, the email and its way out, the profile, the system's documents, and `CLAUDE.md`.

**Commits:** `docs(rules): email notices and the unsubscribe page`, `feat(db): notice preferences and files waiting for their notice`, `feat(web): email with Resend and the upload notice`, `feat(web): notices in the profile`, `docs: email with Resend and one-click unsubscribe`, then `docs: email only through lib/email`

#### 10.4b Review and fixed-payment notices

**Tasks**

- "Si hay algo por revisar" (`v8-11`): when the batch leaves groups waiting, the email says so and links the review.
- "Si un pago fijo sube": when the batch makes a fixed payment rise (6.6's insight), the email says so, without its amount or the bank's text.
- Both switches join "Avisos".

**Done when:** tests cover each notice on and off, and their emails carry no amount, text or name.

Found while building it (2026-11-09): an email now carries several notices, and a provider's unsubscribe button means "stop this email", so a link turns off every notice its email carried, which amends ADR 0036; the links already sent name one and keep working. What waits for review is the upload's latest quarter where something does, as "Lo que sigue" counts it. A fixed payment's "rose" means its last month is its highest, so the upload made it rise when it brought that last payment, among the year through today.

It came out at about 450 lines of code added and 97 deleted, in commits of one pull request: the design rules, the code, since the database's change alone fails the type check of the app's tests, and the documents.

**Commits:** `docs(rules): notices of reviews and fixed payments`, `feat: notices of reviews and fixed payments`, then `docs: notices of reviews and fixed payments`

#### 10.5 Monthly email

**Tasks**

- An Inngest cron on the first day of each month in Bogotá, for each person with "Resumen del mes" on: when the month that ended has its movements, the email links its summary; when it doesn't, it says which file to download (10.2d).
- Addresses asked from Clerk in batches; a failure for one person doesn't stop the others; steps return counts only; the example's user never gets one.
- "Resumen del mes" joins "Avisos", off.

**Done when:** tests cover who gets it (on, with and without the month's movements, never the example), the month's boundary in Bogotá, and a failure that doesn't stop the others.

Decided with the human when it started (2026-11-09): a month that no file reaches the last day of counts as incomplete, so the email asks for what's left. A deviation, said when it started: instead of asking Clerk for addresses in batches, a run of its own for each person, one at a time, which keeps one failure from stopping the others without code to isolate errors inside a batch; going one at a time keeps it under Clerk's and Resend's limits. Sent at 08:00 in Bogotá.

It lands in commits of one pull request: the design rules, the email's layout shared, the code, since the database's change alone fails the type check of the app's "Avisos", and the documents.

**Commits:** `docs(rules): monthly email`, `refactor(web): share the notices' email layout`, `feat: monthly email`, then `docs: monthly email`

### Stage 11 — Unknown formats: ingestion agent

**Goal:** read a spreadsheet from a bank Xtrakto doesn't know: an LLM names its columns from their names and shapes, the code proves the reading by reconciling it, the person confirms it once (`docs/ui/v8-14`), and the format is saved, so the next file like it reads without the LLM.

Planned with the human on 2026-11-10: nine sub-phases (about 3,300 lines of code), with these decisions.

- **Spreadsheets only.** Excel (`.xlsx`, and Excel 97–2003's `.xls`) and CSV, with one table of movements under a header row. Another bank's PDF stays unknown: 9.2 rebuilds a PDF's rows from its header's known names, which a new format doesn't have. v8-07's "¿Otro banco?" lists Excel and CSV only, so its copy stays true.
- **The LLM names the columns and sees no value.** It receives the header's names and the shape of up to 10 rows, each letter an `A` or an `a` and each digit a `9` ("99/99/9999", "99.999,99"), and answers each column's role: date, description, amount, money out, money in, balance, reference, direction or none. The outline's "redacted sample rows" become shapes, so DeepSeek receives no date, amount or description of anyone's file (system design §4). The code reads the dates' and numbers' format from the cells, where it can prove it.
- **The balances are the proof, the person the last word.** A reading whose balances chain to the cent is verified; one of a file without balances can't be, as a movements export can't. A new format is always confirmed once, as v8-14 draws it, even when it adds up: the bank isn't in its columns, and the balances don't prove which column is the description.
- **Proven where the file is.** The file never leaves the browser (ADR 0008), so the browser reads it with each proposal and, once it's confirmed, sends only the mapped columns under the header (ADR 0017), with the mapping. The server reads that again with it and reconciles before saving anything.
- **A mapping its balances proved is shared; any other is its person's.** `format_mappings` keeps, by the header's normalized names, each column's role, the formats and the bank, never a value. Proven by balances, a mapping serves everyone, so the next person with that file isn't asked; confirmed without that proof, it serves its person only and goes with their data. The outline had every mapping global: one person's wrong confirmation would misread everyone's files.
- **A saved format reads without the LLM,** as Bancolombia's do: in the browser for the preview, on the server for real. A saved mapping that doesn't read a file sends it to a new proposal. Two banks with the same header share a format, read as the first one's bank; their numbers stay right.
- **The agent is a loop in plain TypeScript, not LangGraph.js.** Look up, propose, read, repair, propose again and ask run in the browser, which holds the file, around two server calls. LangGraph.js would load on the upload page for a loop of two calls and one question; Stage 13's chat, with tools and turns on the server, is where it pays. The outline's 11.4 changes.
- **Repair before asking again.** When a proposal doesn't add up, the code first tries what the balances can prove (money in and out swapped, the amount's sign turned), then `deepseek-v4-pro` alone gets what failed, in codes; only then does the person see the screen.
- **The rules hold for every bank.** They read Colombia's banking words (PSE, compra, retiro, 4x1000), not a bank's layout, so another bank's movements get them, and the LLM's categories for the rest (8.5); ADR 0023's note that Stage 11 would key them by bank changes. Another bank's file prints no holder's name, so a transfer to the person's own name there reads as a payment to someone until they correct it.
- **A savings account in pesos.** v8-14's "Moneda" offers pesos only; cards are Stage 12's.
- **Left out:** another bank's PDF; a file without a header row, or with several tables or accounts; foreign currencies; the holder's name from another bank's file; telling a checking account from a savings one.

#### 11.1 Fingerprints and saved mappings

Split in two when planned (about 850 lines): reading a file with a mapping, then saving the mapping.

#### 11.1a Read a spreadsheet with a mapping

**Tasks**

- `FormatMapping` in `@xtrakto/core`, a Zod schema:
  - the header's names, and each column's role, in a combination that reads money one way: a signed amount, money out and money in, or an amount with its direction;
  - the dates' format (day, month and year in any order, with or without a month's name, or Excel's date cells) and the numbers' (a decimal comma or point);
  - the words a direction column writes for money in and out (`D`, `C`, "Débito");
  - the bank, from a list of Colombia's banks and wallets with "Otro".
- `findTable` in `@xtrakto/parsers`: the header, the last row of names above the first rows that hold a date and an amount, and the rows under it through the last one with a date. The rows above it, where a bank prints the holder's name and the account, and those below it are never read.
- A format's fingerprint: its header's names, compared as `hasText` compares them, with any digit as any other, so "Saldo al 30/09" doesn't make each file a new format.
- `mappingParser(mapping)`, a `BankParser` whose format is `mapped-spreadsheet`:
  - `canParse`: the content's header is the mapping's.
  - `parse`: each movement's date, description (normalized, long numbers masked, ADR 0012), amount, balance and reference. A row with a balance and no amount before the first movement is the opening balance ("SALDO ANTERIOR", v8-14), and after the last one, the closing balance; a row without a date is skipped with a warning, and a date whose amount doesn't read fails with its row and column. Newest or oldest first, by the dates and, within a day, by the balances. With balances, the period opens on the opening balance's day, so the file covers its days as a quarterly statement does (ADR 0018); without them, it spans the movements, as a movements export's does.
  - `minimize`: the header and the mapped columns of the table's rows, nothing else.
- The extraction reads Excel 97–2003 files (`.xls`), which other banks give, besides XLSX and CSV.
- Invented banks' fixtures, as XLSX and CSV: v8-14's "Banco Horizonte" (money out and in, an opening row, a branch column to ignore), a signed amount newest first, an amount with its direction, one without balances, and one with title rows, totals and a second date.

**Done when:** each fixture gives its expected statement with a mapping written by hand, those with balances reconcile, and `parse(minimize(content))` equals `parse(content)`, with nothing left of the rows above or below the table.

Found while building it (2026-11-10): a row is blank by the columns the mapping reads, so one with only ignored cells is skipped without a warning, as its minimized row is; a date that reads in another order fails, rather than dropping a movement, while a row without a date gets a warning; an amount of zero holds no movement, since many banks print `0,00` on the empty side of money out and in; another bank's date cell reads as the day it shows; and a period opens on an opening row's day when it comes before the first movement, else the day before it, and closes on a closing row's day when it comes after the last. The parse failures left Bancolombia's folder, since every format shares them, and ADR 0011 now accepts XLS.

It came out at about 940 lines of code added and 14 deleted, besides 23 moved and a 230-line fixture script, twice the 450 estimated and past the 400 a phase should hold, in four commits of one pull request: the shared parse failures, core's mapping and readers, the parser, and the documents.

**Commits:** `refactor(parsers): share the parse failures with every format`, `feat(core): format mappings and Colombia's banks`, `feat(parsers): read a spreadsheet with a format mapping`, then `docs: read a spreadsheet with a format mapping`

#### 11.1b Saved mappings

**Tasks**

- `format_mappings`: the fingerprint, the mapping (read through core's schema), its bank, and its person (`user_id`) when only they confirmed it. Forced Row-Level Security: a user's context reads the shared mappings and its own, and adds one; none changes or deletes one, and a person's go with their data (ADR 0016). One shared mapping per fingerprint, and one of each person's.
- An ingestion job keeps its mapping's id.
- `submitStatement` takes content no parser knows, read with the person's mapping for its fingerprint, else the shared one, else the one the person confirmed, which comes with the content (11.3a). The server reads the minimized content with it again and reconciles: a mapping whose balances add up is saved shared, any other as the person's; one that doesn't read the content, or is another header's, is `PARSE_FAILED`. The mapping's bank pins the account, as a format's does (5.4a).
- `ingest` reads a job with its mapping; the rest of the pipeline stays.
- An ADR: unknown formats proven in the browser and again on the server, and mappings shared once their balances prove them. ADR 0023 amended (the rules hold for every bank), and system design §3, §5, §6 and §12.

**Done when:**

- Database tests prove that a person's mapping never reaches another person, a shared one reaches everyone, none changes, and deleting a person deletes theirs.
- The action's tests cover a saved mapping, the person's before the shared one, a confirmed one that adds up and one that doesn't, one that doesn't read the content, and one of another header.
- An ingestion test saves a mapped fixture twice, and the second time adds nothing.

Found while building it (2026-11-10): the catalog's test allows a user's id on every row of a table with a user's data and on none of a shared table, so mappings take two tables: `format_mappings`, everyone's and linked to no one, and `user_format_mappings`, each person's (ADR 0037). A confirmed mapping is always its person's, and everyone's too once its balances add up, so the person's latest confirmation reads their files first; no job keeps its mapping's id, since ingestion finds the mapping again by the content's header; and the server proves a saved mapping again when a file is submitted. A mapped table now ends at its last row with a date in any order, so a mapping whose dates are in another order says so, rather than finding no movements.

It came out at about 240 lines of code added and 20 deleted, besides the generated migration, in five commits of one pull request: the parsers' fix, core's fingerprint, the database, the app, and the documents.

**Commits:** `fix(parsers): end a mapped table at its last date in any order`, `feat(core): a format's fingerprint`, `feat(db): saved format mappings`, `feat(web): submit and ingest statements read with a mapping`, then `docs: saved format mappings`

#### 11.2 LLM column-mapping proposal

Split in two when planned (about 720 lines): the invented formats that measure it, then the proposal.

#### 11.2a Invented formats to evaluate with

**Tasks**

- In `@xtrakto/evals`, at least 40 invented banks' spreadsheets, written by a seeded generator from layouts so every run gets the same ones, each with its expected mapping:
  - header names in several wordings ("FECHA TRANS", "Fecha de la transacción", "DETALLE", "Concepto") and orders;
  - the three ways of writing money, and dates and numbers in each format;
  - title rows, totals and footers, an opening row, newest or oldest first, with and without balances, and a second date to ignore;
  - some hard on purpose: two columns that could be the amount, names in English.
- The metrics: the files whose every column's role is right, each role's accuracy, and the files whose proposal reads the whole file and adds up. A report of figures only.

**Done when:** every case's expected mapping reads its file and reconciles where it has balances, and the metrics match hand-computed ones (tested).

Found while building it (2026-11-11): a file that lists its movements newest first prints its "SALDO ANTERIOR" at its foot, which 11.1a's parser read as the closing balance, so a newest-first file's balance rows are now read from the bottom up. The set is 40 generated layouts, each feature cycling at a pace of its own, and 8 written by hand (names in English, cut short or mixed, an amount beside a fee, two balances, a direction spelled out, nine columns), each with a month of invented movements. The metrics read each proposal with the mapping parser and reconcile it, as the server would, so `@xtrakto/evals` depends on `@xtrakto/parsers`. A file without balances reads whole with its money in and out swapped, since nothing proves its signs, so "roles right" is the figure that catches it; a file without an answer counts in every share and is right in none.

It came out at about 760 lines of code, past the 400 a phase should hold: about 620 are the generator that writes the invented files, as 11.1a's fixture script writes its fixtures, and 140 the metrics and their types; besides 20 added and 13 deleted in the parser's fix. It lands in three commits of one pull request: the parser's fix, the set with its metrics, and the documents.

**Commits:** `fix(parsers): read a newest-first file's balance rows bottom-up`, `feat(evals): invented bank formats and the mapping metrics`, then `docs: invented bank formats to evaluate with`

#### 11.2b The mapping proposal

**Tasks**

- What the LLM sees, in `@xtrakto/parsers`: the header's names, redacted (`redactPii`), and the shape of up to 10 of the table's rows, never a value.
- The dates' and numbers' format, read from the column's cells: the only format that reads every date, day first when two do (Colombia's order), and a decimal comma or point by the amounts' last separator.
- The proposal prompt v1 (`features/format-mappings/prompts/propose-mapping.v1.ts`) and its service: each column's role, validated with Zod, also that the roles read money one way. The person's ledger pays for it (8.3).
- `proposeFormatMapping`, a server action: the session, a sample validated with Zod (shapes only, bounded), and the proposal or the AI's expected error.
- The eval runs the mapping set too, against both models, within the run's cap: role accuracy, files right, files that read and add up, and cost per file. Thresholds set with the human from the first run; CI runs it when the prompt, its service or the set change.
- An ADR: the LLM sees a format's shapes, never its values.

**Done when:** the first run's figures and cost per model are in the phase log, both models meet the thresholds, and tests prove that a sample holds no value of its file.

Found while building it (2026-11-11): a shape can't say which of a direction column's words is money in, so the code reads them from the cells, by the words banks use ("D" and "C", "Débito" and "Crédito", "+" and "-"), and leaves any other to the person (11.3b); a mapping from the LLM's roles (`mappingFromRoles`) takes, with them, the dates' and numbers' formats and those words. The sample's names are the fingerprint's (uppercase, without accents, each digit a 9), and a shape keeps 40 ASCII characters. The prompt's schema checks the roles with core's `columnRolesProblem` and their count, so an answer that reads no table makes the fallback model answer. The eval scores the roles a model gave apart from the mapping the code made with them, which 11.2a's scorer joined. The first run found the prompt calling a "saldo disponible" none even as the only balance, and `deepseek-v4-pro` missing direction columns named "TIPO": v1 was corrected before the thresholds, set with the human from the corrected run (0.85 of the files with every role right, 0.90 read whole and added up). A user's first proposal creates their row, since their ledger keeps what it used.

It came out at about 600 lines of code added and 22 deleted (600 to 800 estimated), past the 400 a phase should hold, in commits of one pull request: core's sample and roles' check, the parsers' tests sharing 11.1a's mappings, the parsers' sample and formats, the proposal, its eval, and the documents; `CLAUDE.md` gains the eval's cost in a commit of its own.

**Commits:** `feat(core): a format's sample and the check of its roles`, `test(parsers): share the invented banks' mappings among tests`, `feat(parsers): an unknown format's sample, dates and numbers`, `feat(web): the mapping proposal`, `feat: the mapping proposal's eval`, `docs: the mapping proposal`, then `docs: the evals' cost per run`

#### 11.3 Mapping confirmation screen

Split in three when planned (about 1,350 lines): confirming, correcting, then other banks across the app.

#### 11.3a Confirm how to read it

**Tasks**

- On the upload screen, a file no parser knows:
  - with a saved mapping for its fingerprint, is read with it and goes on as any file;
  - without one, or when the saved one doesn't read it, shows "Formato nuevo" while the LLM proposes, then opens "Confirma cómo leer tu extracto" (`docs/ui/v8-14`). Its content waits in the page's memory, as a PDF's password does.
- The screen, a view of the upload screen, which holds the file:
  - "Lo que entendimos de cada columna": each column's role over the file's first rows as it writes them, the opening row struck through, "Y 74 filas más.", and "Formato del archivo": numbers, dates, pesos, and where the table starts and ends.
  - "Prueba con tu archivo": the opening balance, money in and out with their counts and the closing balance worked out, then "Cuadra con tu extracto", "No cuadra por $12.400" or "Este archivo no trae saldos".
  - "¿De qué banco es?"; "Confirmar y leer" sends the file read with the mapping, and the mapping; "Algo está mal" leaves the file out, unread, saving nothing.
  - "Solo lo confirmas una vez".
- The AI off or failing, and its month spent (8.3), in plain Spanish; a file without a table to read stays "No pudimos leer este archivo" (`v8-13`).
- `docs/data-flow.md`, the privacy page and its date (of another bank's file, its columns' names and the shapes of 10 rows reach DeepSeek), system design §1, §4 and §10, and the design rules.

**Done when:**

- In a local browser, a synthetic file of each fixture's layout is read, confirmed and saved, and a second one of the same format reads without the screen, at desktop, 390px and 360px and with the keyboard.
- **Human:** reads a real export from another bank in production.

Decided with the human when it started (2026-11-11): one phase, though estimated at 1,100 to 1,350 lines (about 650 planned), in commits of one pull request.

Found while building it (2026-11-11): the file stays in its worker, not the page's memory, while its format is settled: the page gets its sample, then what each mapping makes of it (`reviewMapping`, `@xtrakto/parsers`: the header and first rows as the file writes them, where the table starts and ends, and what its movements add up to against its balances), so nothing large crosses to the page. The view takes the place of the upload screen's content, which a client `UploadScreen` now holds, with the page's server parts passed in. "Confirmar y leer" reads the file with the mapping and leaves it ready, to go up with "Subir N archivos" as any file, since an export may still need its account and the month's limit stops the rest; the mapping goes up with it, and a saved one doesn't, since the server finds it again. A file's tags name its bank as its mapping says, and every bank of core's list has its label now ("Otro banco" for "Otro"). Checked in a local browser with the five invented banks: each format was proposed, confirmed, read and sent, and read alone the next time; `deepseek-flash` once called a single "SALDO DISPONIBLE" none, which the test showed as a file without balances (11.3b corrects a column). Where another bank's file with balances verifies one without them, the upload result says "tu extracto trimestral": 11.3c gains it.

It came out at about 1,450 lines of code added and 190 deleted, about 110 of them moved (the send's transitions, the worker's reading), in six commits of one pull request: the design rules, core's header schema and bank check shared, the parsers' review of a mapping, the upload screen's saved and proposed formats, the confirmation, and the documents.

**Commits:** `docs(rules): confirm how to read a new format`, `refactor(core): share a format's header schema and the bank id check`, `feat(parsers): how a file reads with a mapping, for the person to check`, `feat(web): saved and proposed formats on the upload screen`, `feat(web): confirm how to read a new format`, then `docs: confirm how to read a new format`

#### 11.3b Correct the columns

**Tasks**

- Each column's role becomes a choice (v8-14's chips), among those the others leave: one date, one description, money read one way, and "Ignorar" for the rest.
- "Formato del archivo" becomes choices: the numbers' and dates' format, and the rows where the table starts and ends.
- Each change reads the file again in the browser and redoes "Prueba con tu archivo"; "Confirmar y leer" waits for a reading of the whole file.
- Without a proposal (the AI off, failing or its month spent), the screen opens with the dates' column the code found, for the person to choose the rest.

**Done when:** each correction reads right from synthetic files, the test's figures are tested, and the chips work with the keyboard and at 390px and 360px, scrolling with the table.

Decided with the human when it started (2026-11-11): one phase, though estimated at 900 to 1,100 lines; "Empieza en" and "Termina en" stay facts without a chevron, since a saved format finds its table by its header's names and ends it at its last date, so a row number wouldn't hold for the next file of the format; and a direction column reads only the words banks use, the code's 34, so a file with others can't be read that way and the view says so, rather than the person teaching new ones, as 11.2b's log had left for this phase.

Found while building it (2026-11-11): the review parts in two (`reviewChoices`, `@xtrakto/parsers`): the table as the file writes it, which needs no mapping, and what the person's choices read, the mapping with what the file adds up to or why it doesn't read, by row and column, so the view shows the file while the choices are incomplete. A format left unchosen is the one the cells write, so it follows the roles; before any column is the amount, every column but the date's says how the numbers are written, which the browser check found showing "1.234,56" for a file that writes "85,400.00". Each correction carries a number and only the review of the latest counts, since a native select can change several times in a row. With every proposal opening the view, the AI's failures stop failing a file: only an ended session does, and their rows' words went. Checked in a local browser twice: with the AI, corrections of a balance, the money and the dates, each with its verdict and nothing sent meanwhile, the keyboard through the chips, formats and bank, and 390px and 360px; and with the server started without DeepSeek's key, the date alone, the rest chosen, and the format read alone the next time.

It came out at about 860 lines of code added and 330 deleted, in four commits of one pull request: the design rules, core's reasons named, the parsers and the app together, since the parsers' new review alone fails the app's type check, and the documents.

**Commits:** `docs(rules): correct a new format's columns`, `refactor(core): name why a table's roles read no table`, `feat: correct a new format's columns`, then `docs: correct a new format's columns`

#### 11.3c Other banks across the app

**Tasks**

- The upload screen (`v8-07`): "¿Otro banco?" ("Súbelo igual. Te mostramos qué entendimos de cada columna y lo confirmas una vez.") with Excel and CSV; the picker and the drop zone take `.xls` and `.csv`; the subtitle, "Cómo cuidamos tus datos" and the empty summary's download paths (`v8-12`) true for another bank.
- The welcome's second step (`v8-16`): "Banco", Bancolombia or "Otro" ("¿No está tu banco? Elige "Otro": lo leemos y te pedimos confirmar las columnas."), and the third step's guide for another bank.
- Another bank's account: its name in the account's label, "Archivos subidos" (its file by its period and type, Excel or CSV), "Lo que tienes" and the profile; the coverage timeline's legend for months a file other than a quarterly statement verified; and the upload result's words where such a file verifies one without balances, which say "Verificado por tu extracto trimestral" and "ya estaban en tu extracto trimestral" today (found in 11.3a).
- The design rules.

**Done when:** every screen reads right with an account of another bank beside a Bancolombia one, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-11): one phase, though estimated at 600 to 800 lines; "Archivos subidos" names another bank's file by its account's bank instead of its type, since the server only gets what was read and can't tell an Excel from a CSV; and the words a Bancolombia account's files gave beyond the tasks go too: Movimientos's "Juntamos tu extracto trimestral…", the summary's missing months and the monthly email, which name Bancolombia's files, and "Ver dónde no cuadra", which titles its statement "Extracto trimestral".

Found while building it (2026-11-11): what verifies another bank's file without balances is one of its files with balances, so each "tu extracto trimestral" reads "tu archivo con saldos" for its account, and the coverage legend's first words follow the accounts shown ("Archivo con saldos, verificado", or "Extracto trimestral o archivo con saldos, verificado" beside a Bancolombia one). The profile counts another bank's files apart ("y 2 de otros bancos"), since their kinds aren't Bancolombia's. The summary asks another bank's account for its movements of the months missing, by its bank's name, while the monthly email, which never carries a bank's name, asks for "tus movimientos de octubre". The welcome's bank travels in the URL with the file. A CSV's tag read "Excel" while the page held it, found in the browser: a spreadsheet's tag now follows its name.

It came out at about 460 lines of code added and 135 deleted, without tests, comments or blank lines (600 to 800 estimated), in commits of one pull request: the design rules, the upload screen and the welcome, another bank's account across the app, where the database's change alone fails the app's type check, and the documents.

**Commits:** `docs(rules): other banks across the app`, `feat(web): other banks on the upload screen and in the welcome`, `feat: another bank's account across the app`, then `docs: other banks across the app`

#### 11.4 The agent: repair and retry before asking

**Tasks**

- The loop as explicit state: a pure transition function in `features/format-mappings`, with the proposal and the reading injected, so tests and the eval run it without a browser: look up, propose, read, repair, propose again, ask.
- What the code repairs where the balances prove it: money in and out swapped, the amount's sign turned.
- A second proposal from `deepseek-v4-pro` alone, told what failed in codes (a column whose dates or amounts don't read, the share of rows whose balance breaks), never a value. The person sees the reading that verifies, else the one that reads most.
- "Formato nuevo" says what's going on while it tries again.
- An ADR: the agent's loop in the browser, without LangGraph.js; system design §7 rewritten, with its flowchart.

**Done when:** tests cover each transition and repair, a second proposal that verifies, and a loop that ends with the person after two proposals; no transition sends a value.

Decided with the human when it started (2026-11-11): one phase, though estimated at 650 to 800 lines; and the amount's sign turned waits for a file that shows it, since the saved mapping can't say it without a field of its own, while a direction column the proposal left out joins the repairs, as `deepseek-v4-pro` left out the "TIPO" columns of 11.2b's eval.

Found while building it (2026-11-11): the loop starts at the saved mapping, so every step of a new format goes through the transition function, which the upload screen's file readers drive. The worker answers a repair with the first one whose balances chain, else the reading as it was, so the agent keeps no reading between its steps. A second proposal has a prompt of its own, `propose-mapping-retry` v1, v1's instructions with the roles before and what failed, so v1's eval figures hold. The person sees the first reading whose balances chain, else the latest that reads the whole file, else the one that reads furthest down it. A repair shows nothing; the row says "lo intentamos otra vez" while the second proposal runs. Checked in a local browser with DeepSeek: a file whose credits and debits are labeled the other way round added up after one proposal and the code's repair, and one whose "SALDO" never changes added up after the second proposal.

It came out at about 545 lines of code added and 60 deleted, without tests, comments or blank lines (650 to 800 estimated), in commits of one pull request: the design rules, the parsers' repairs, the agent with the app, and the documents.

**Commits:** `docs(rules): the format agent before asking the person`, `feat(parsers): repair a reading where its balances prove it`, `feat: the format agent repairs and retries before asking`, then `docs: the format agent repairs and retries before asking`

#### 11.5 Agent evals

**Tasks**

- The eval runs the whole loop over 11.2a's set: the files read right after the first proposal, after the repairs and after the second proposal, those left to the person, and the calls and cost per file.
- Thresholds set with the human from the first run; CI runs it when the loop, the prompts or the set change.

**Done when:** the first run's figures are in the phase log, ready for the final README (16.2), and the loop meets the thresholds.

Decided with the human when it started (2026-11-23): 11.2a's 48 files read right with the first proposal almost always, so 5 invented files whose names mislead, which only their balances settle, join them in a set of the agent's own, and the mapping eval's set and thresholds stay; the loop runs as the upload screen runs it, the first proposal through lib/ai's models and the second through `deepseek-v4-pro` alone; and a file is right when it reads the movements the person's mapping reads, each one's date, amount and description, with balances that reconcile where it prints them. Found while building it: the first run left to the person two of 11.2a's files whose only balance, "Saldo disponible", the first proposal left out, since a reading without balances told the agent nothing failed and the confirmation said the file prints none. A reading without a balance now gets the repairs too, which try each column left out as the balance (decided with the human), and ADR 0039 is amended. The thresholds, set with the human from the run with that repair: 0.94 of the whole set, and 3 of the 5 misleading files.

It came out at about 460 lines of code, without tests, comments or blank lines (350 to 500 estimated, besides the repair), in commits of one pull request: the repair in the parsers, the agent trying it, the set with its metrics, the eval, and the documents; `CLAUDE.md` gains the eval in a commit of its own.

**Commits:** `feat(parsers): repair a balance the roles left out`, `feat(web): repair a reading without balances before asking`, `feat(evals): files whose names mislead, and the format agent's metrics`, `feat(web): the format agent's eval`, `docs: the format agent's eval`, then `docs: run the format agent's eval`

### Stage 12 — Credit cards

**Goal:** read a credit card's statement as Xtrakto reads a savings account's: its purchases are the real spending the savings account sees only as a payment to the card, its installments say what's left to pay, and its interest and fees say what the card costs.

Planned with the human on 2026-11-23 from real statements (12.1): thirteen sub-phases after it (about 4,500 lines of code), with these decisions.

- **Two cards, Bancolombia first** (decided with the human): Bancolombia's Mastercard statement in Excel, then in PDF, then Nu's in PDF. The human's Bancolombia card shows interest, payments and a balance transfer in installments, but no purchase; their Nu card shows purchases in one and 24 installments, in pesos and abroad, with interest and late interest. Appendix A.4 and A.5 describe both.
- **A purchase counts in full on the day it was made** (decided with the human): one in 24 installments is real spending of its whole value in its month, as the bank's "Compras del mes" counts it; each installment after only pays the debt, and its interest is spending. A purchase each later statement lists again ("2 de 24", "Movimientos antes del periodo") is saved once, by its fingerprint.
- **A card's payments only move money:** a payment to the card ("ABONO SUCURSAL VIRTUAL", "Gracias por tu pago") is the person's money coming back to it, moved and never income, as the savings account's payment to the card already is (`credit_card_payment`). A balance transfer ("COMPRA DE CARTERA") moves a debt from another bank: moved, never spending. Interest, late interest, the card's fees and conversion charges are what the card costs: real spending.
- **Xtrakto's signs:** the bank prints a purchase positive and a payment negative; Xtrakto stores money that leaves through the card as negative, so a purchase is −, a payment +, as in a savings account.
- **Each bank's own sums reconcile a statement,** since a card prints no balance after each movement: Bancolombia's previous balance, charges and payments give the debt, which the installments left and this month's also give, with the minimum and the total rounded up to the peso; Nu's minimum and total follow from this month's due, its interest, fees and payments, and its conversion charges from their sub-rows. A statement that doesn't reconcile counts nowhere, as a savings one.
- **Pesos only** (decided with the human): a card's section in dollars is read only to count its movements; when it has some, the result says they aren't counted yet. Several currencies stay out of scope.
- **What never leaves the browser:** the address, Nu's ID number ("CC …") and the card's whole number, of which only the last 4 digits travel. Nu's PDF opens with its password as any PDF does (9.4a); the private tests read the human's from the environment when they run, never from a file.
- **One account per credit limit:** Nu's physical and virtual cards share one limit, so they are one account, by the physical card's last 4 digits.
- **Screens from v8's pieces** (decided with the human): v8 draws only "Tarjeta de crédito · Pronto" in the welcome, so each card screen is built from v8's components and shown to the human before its phase closes.
- **The outline changes:** its parser becomes four (12.2a to 12.2d); saving a card and showing it, which it didn't name, take 12.3a to 12.3d; its 12.3, the payments between accounts, becomes 12.3e; and paying only the minimum is explained in the code's words, as "Tu extracto, traducido" is (8.6c), rather than the LLM's.
- **Left out:** movements in dollars; another bank's card (Stage 11's agent reads savings spreadsheets only); a card in the monthly email (10.5); the chat (13).

#### 12.1 [HUMAN] Card statement sample and phase refinement

**Human:** the human's Bancolombia Mastercard statement of one month, in Excel and PDF, and three consecutive Nu statements in PDF, in the git-ignored `packages/parsers/fixtures/private/tarjeta/` and `tarjeta-nu/` (2026-11-23).

**Tasks**

- Read them locally to learn both formats, reporting counts only: Appendix A.4 and A.5, with invented values.
- Expand this stage's phases from them. The welcome's credit card option, which the outline gave this phase, goes to 12.3b, once a card can be read.

**Done when:** the human approves the plan.

**Commit:** `docs: plan Stage 12 from real card statements`

#### 12.2a Card statements in core

**Tasks**

- `ParsedStatement` for a card (`accountType: "credit_card"`): a card block, validated with Zod: the credit limit and what's available, the debt at the cut, the minimum and the total to pay, the due date (none when nothing is due) and the cut date. A movement may carry its installment: its number and count ("3 de 24"), the month's installment, the monthly rate as printed, and what remains to pay.
- Readers for what card statements print: dates such as `31 ago` with `30 sep. 2026`, `oct. 15, 2026`, `11 SEP 2026` and `12 AGO - 10 SEP 2026`; amounts such as `$ -150.000,00`, `- $1.234,56`, `+ $333,04`, `1.234.567,8` and `123,456.00`; rates such as `1.9000 %` and `1,2000 %`.
- `reconcileCard` in `@xtrakto/parsers`: each bank's sums (Appendix A.4, A.5), exact in minor units, with the minimum and the total rounded up to the peso where the bank does; a failure names its sum, never a value.

**Done when:** table-driven tests cover each reader's forms and failures, and each sum holds and fails on hand-made statements.

Found while building it (2026-11-24): amounts needed no reader of their own, since `parseAmountWithSeparator` (11.1a) already reads every form both cards print; rates are kept as whole parts per million (`1.9000 %` is 19,000), as amounts are minor units; and the debt at the cut is no field of its own: Bancolombia's is worked out from its summary, and what clears either card is its total to pay. `reconcile` hands a card's statement to `reconcileCard`, so ingestion won't change, and a card's difference is the movements' for Bancolombia and the total's for Nu. Two of Nu's sums wait for its parser (12.2d), which knows its rows: that the conversion charges add up to their sub-rows, and whether the month's due is the month's installments, which held in two of the human's three months and not in the other, by exactly that month's conversion charges.

It came out at about 335 lines of code, without tests, comments or blank lines (about 300 estimated), in three commits of one pull request: core, the parsers' sums, and the documents.

**Commits:** `feat(core): card statements and how they write dates and rates`, `feat(parsers): reconcile a card statement`, then `docs: card statements in core`

#### 12.2b Bancolombia's card statement in Excel

**Tasks**

- `bancolombiaCardParser` (`bancolombia-credit-card`) reads Appendix A.4: the `PESOS` sheet's blocks by their labels, its summaries and both tables of movements, each field in the number format it writes; the `DOLARES` sheet only to count its movements, as a warning of its own.
- `minimize` keeps only what `parse` reads: the holder's name, the card's last 4 digits, the summaries and the movements; never the address, the city or the department.
- Synthetic fixtures in its layout, written as XLSX by a script: purchases in one and several installments, a balance transfer, the card's fee, an advance, late interest, a payment, a month with movements in dollars, and one that doesn't reconcile.
- `canParse`, the default registry, `FormatId` and the web's maps keyed by it (the registry and the maps moved to 12.3a, below).
- A private test: the human's file parses, reconciles and keeps no personal data once minimized (counts only).

**Done when:** each fixture gives its expected statement and reconciles where it should, `parse(minimize(content))` equals `parse(content)`, and the private test passes.

Found while building it (2026-11-24): the parser isn't in the default registry yet, nor its id in `FormatId` and the web's maps: registered now, a card's Excel uploaded before 12.3a would be read and saved as any account's, without its card block, so the three card parsers join the registry when the app saves a card (12.3a), and until then the file goes to the format agent as it did. Each sheet is found by its "Moneda:", whatever its name or order, and each amount is read by the separator its cents say (`decimalSeparatorOf`, 11.2b), so the minimum's `123,456.00` and the rest's `1.234,56` read alike. The holder's name comes from the quarterly statement's own reader, since the card prints the same block. The private tests now leave the card statements' folders out of the savings account's files, which had made them fail since 12.1, and the card's Excel has a reader of its own.

It came out at about 690 lines of code, without tests, comments or blank lines (about 400 estimated), as the quarterly statement's parser did in Stage 2: blocks by their labels, two summaries side by side, two tables and a sheet per currency; besides a fixtures' script of about 330. It lands in commits of one pull request: the private tests' folders, the invented card statements, the parser, and the documents; `CLAUDE.md` gains the card folders in a commit of its own.

**Commits:** `test(parsers): keep the card statements apart in the private tests`, `test(parsers): invented Bancolombia card statements`, `feat: Bancolombia credit card statement in Excel`, `docs: Bancolombia credit card statement in Excel`, then `docs: the card statements' private folders`

#### 12.2c Bancolombia's card statement in PDF

**Tasks**

- `bancolombiaCardPdfParser` (`bancolombia-credit-card-pdf`) reads Appendix A.4b: the pages in pesos, the summaries' labels paired with their values by position, and the movements' tables through 9.2's rows; the pages in dollars only to count their movements.
- `minimize` keeps only what `parse` reads, at its position: never the address, the city or the department, and the card as its last 4 digits.
- PDF fixtures from 12.2b's, laid out as the bank prints them.

**Done when:** every PDF fixture and the human's file give the same statement as their Excel twins, every field but `sourceRow`.

Decided with the human when it started (2026-11-24): one phase, though estimated at 500 to 600 lines of code besides a fixtures' layout script of about 200.

Found while building it (2026-11-24), on the human's file:

- The PDF draws its bold text three times, each a fraction of a point further right, so `pdfLines` now reads a text drawn over itself once, for every PDF; the savings account's draw none, and read as before.
- A value sits under its label in "Información de pago", and the charges' total under "Cargos"; everywhere else it sits beside its label, after a lone `$` in the summaries. The summaries repeat labels ("+ Intereses de mora"), so each is read in its half of the page, by its title.
- The minimum's detail prints "+ Cuota transacciones" twice, told apart by the words under each ("entre 31 ago - 30 sep. 2026", "anteriores"), which a label's text joins.
- The holder's name has no label: it's the line under the bank's NIT.
- The movements' header takes two lines, joined to name its columns, and every cell is centered under its title.
- Nothing due prints `---`, which now reads as the sheet's `-`.

The human's PDF gives the same statement as its Excel, and the parser stays out of the registry until 12.3a, as the Excel's does.

It came out at about 780 lines of code, without tests, comments or blank lines (500 to 600 estimated), besides a fixtures' layout script of about 300. It lands in commits of one pull request: reading a PDF's overprinted text once, the card's row reader and a PDF table's cells shared, the invented statements in PDF, the parser, and the documents.

**Commits:** `feat(parsers): read text a PDF draws over itself once`, `refactor(parsers): share the card's row reader and a PDF table's cells`, `test(parsers): invented Bancolombia card statements in PDF`, `feat(parsers): Bancolombia credit card statement PDF`, then `docs: Bancolombia credit card statement in PDF`

#### 12.2d Nu's card statement in PDF

**Tasks**

- `nuCardPdfParser` (`nu-credit-card-pdf`) reads Appendix A.5: page 1's dates, limit and summary by their labels, the physical card's last 4 digits, and the movements' rows rebuilt from their positions: dates over one or two lines, descriptions over two, a conversion charge's sub-row as a movement of its own, a payment's parts as no movement, and the month's interest and late interest as movements (decided when it starts: one per statement or one per purchase).
- `minimize` never keeps the ID number, the address or the greeting.
- Encrypted PDF fixtures in Nu's layout, with an invented password in `fixtures/README.md`: purchases in one and 24 installments, abroad, one prepaid, a payment, interest and late interest.
- A private test of the human's three statements, its password from an environment variable the human sets when running it; counts only.

**Done when:** each fixture gives its expected statement and reconciles, and the three private statements parse and reconcile.

Decided with the human when it started (2026-11-24):

- One phase, though estimated at 800 to 900 lines of code besides a fixtures' layout script of about 300.
- The month's interest and late interest are one movement each per statement, as Bancolombia prints its own.
- Nu's password lives in the macOS keychain (`xtrakto-nu-pdf`), which the human filled in their own terminal: commands read it into `NU_PDF_PASSWORD` when they run, so it reaches no chat, command or file.

Found while building it (2026-11-24), on the human's three statements:

- The cut date is the day after the period's last, so the month's interest and late interest are dated on the period's last day, within their statement's period, rather than on the cut.
- "Resumen de tu extracto" is read line by line: the last two segments of each line, since the page's left column comes first; each label whole, since "Intereses" begins "Intereses de mora"; and its two "Abonos" by where they sit, over or under "PAGO MÍNIMO".
- The holder's name is the text left of "Tus tarjetas", which has no label.
- The movements:
  - A row starts at a date; its year, its description's end, a conversion charge and late interest go on under it.
  - A rate and what it charges, a little apart in one column, read as one cell, so each segment finds its own column.
  - A payment's parts are left out before the table is read, as the quarterly statement's footers are, so a movement's line doesn't depend on whether they were sent.
  - The table ends at "Pago mínimo", on its page or the next, and each page at its footer, "Nu Financiera".
- The sums 12.2a left for this phase:
  - The conversion charges add up to their sub-rows (`CARD_CONVERSION`), and the interest and late interest to their summary lines (`CARD_INTEREST`), in all three months.
  - "Deuda a pagar este mes" isn't the month's installments in every month, so it stays checked through the minimum alone.
  - A payment's value isn't "Abonaste" in any of the three: the summary's "Abonos" are the parts its row prints.
- The PDF field finder, the amount reader and the card's header type move to `src/cards/`, which both banks share.

It came out at about 910 lines of code, without tests, comments or blank lines (800 to 900 estimated), besides about 175 moved to `src/cards/` and a layout script and its data of about 390 (about 300 estimated). It lands in commits of one pull request: what the cards share, the invented statements, the parser with its sums, and the documents; `CLAUDE.md` gains the keychain in a commit of its own.

**Commits:** `refactor(parsers): share the card statements' PDF fields and readers`, `test(parsers): invented Nu card statements in PDF`, `feat(parsers): Nu credit card statement PDF`, `docs: Nu credit card statement in PDF`, then `docs: Nu's password from the keychain`

#### 12.3a Card accounts saved

**Tasks**

- The card parsers of 12.2b to 12.2d in the default registry, with their ids in `FormatId` and the web's maps keyed by it, moved from 12.2b so no card reaches the app before it saves one.
- A card's account: its bank, `credit_card` and the card's last 4 digits, found or created as a quarterly statement's account is, with the holder's name.
- A card's statement keeps its card block (decided when it starts: columns or JSON its schema reads back) and its reconciliation; its Excel and its PDF are versions of one period, and the second adds nothing.
- A card's movements in Xtrakto's signs, each with its installment when it has one; a purchase a later statement lists again adds nothing.
- The table's rules for a card's texts: interest, late interest, the card's fee, conversion charges, payments, a balance transfer and refunds, each only for a card's account; a purchase no rule names is real spending ("Otros") the LLM may name (8.5).
- An ADR: a card's purchases count in full when made, and its payments only move money.

**Done when:** database tests save a statement of each card, and prove the versions, the purchase listed again, the signs, the categories, and that a card's rules never touch a savings account's movements.

Decided with the human when it started (2026-11-25):

- A card's statement keeps its figures as JSON that core's schema reads back, with the installments it charges, each by its purchase's fingerprint. So a later statement's installment isn't lost, as it would be in the movement's own columns.
- One phase, though estimated at 350 to 450 lines.

Found while building it (2026-11-25):

- **A card's movement belongs to the statement of its own period.** Whether a purchase counts doesn't depend on the upload order: the first statement that lists it saves it, and the statement of the purchase's month takes it back when it arrives.
- **On a card, the rules for purchases read the whole text,** since a card writes the merchant's name without "COMPRA EN", and any money out no other rule names is "Otros".
- **An advance has a rule of its own** (cash), which the plan didn't list.
- **The content hash:** a card's figures and installments enter it, and a statement without a card keeps the hash it had.
- **The human's real card statements** get a category in every movement: the card's own rules about half of them, the merchant rules about a quarter, and "Otros" the rest, which the LLM may name (private test, percentages only).

It came out at about 300 lines of code added and 45 deleted, without tests, comments or blank lines (350 to 450 estimated), besides a 56-line test helper, in commits of one pull request: core, the database, the parsers with the app, and the documents.

**Commits:** `feat(core): a card's rules and its prepared statement`, `feat(db): card statements and their installments`, `feat: card accounts saved`, then `docs: card accounts saved`

#### 12.3b Cards on the upload screen and in the welcome

**Tasks**

- The upload screen (`v8-07`): "Bancolombia: lo que ya leemos" gains its card's statement (Excel and PDF), and Nu's card (PDF, which asks for its password) gets a block of its own; the subtitle and "Cómo cuidamos tus datos" are true for a card.
- A card statement's result: its counts, "Cuadra con tu extracto" or "No cuadra por $12.400", and "Tu tarjeta tiene 3 movimientos en dólares que aún no contamos." when it has some; "Archivos subidos" names it ("Extracto de tu tarjeta sep 2026").
- "Lo que tienes" and the profile's "Tus datos" draw a card's months, verified where a statement that reconciles covers them.
- The welcome's second step (`v8-16`): "Tarjeta de crédito" ("Compras, cuotas e intereses."), no longer "Pronto", with Nu among the banks, and its guide in the third step.
- The design rules.

**Done when:** every screen reads right with a card beside a savings account, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-25):

- **A card's statement is named by the month it closes in,** as its bank titles it: Nu's from 12 August to 10 September is "Extracto de tu tarjeta sep 2026". "Lo que tienes" draws a card's months the same way: verified when a statement that reconciles closes in it, missing otherwise.
- **The welcome's "Banco" lists Bancolombia, Nu and Otro for any file,** and its last step shows what the file and the bank need, without code in the browser.
- **One phase,** though estimated at 400 to 550 lines.

Found while building it (2026-11-25):

- **The result needs a card's own words:** a card's statement read as one without balances ("Sin saldo para verificar") until the job's result counted a card's sums. Its pill and step say "Cuadra con tu extracto". One that doesn't reconcile reads "Tu extracto no cuadra" and links nowhere, since where a card's statement breaks isn't shown yet.
- **The movements in dollars:** the job keeps how many it left out, a count, so the result still says so after a reload.
- **The purchases a statement lists from earlier months don't reach a card's timeline back:** its months come from its statements, not its movements.
- **A Nu savings account reads as another bank's,** and another bank's card says that only Bancolombia's and Nu's are read.
- **The profile counts a card's files apart** ("y 3 de tarjetas"), and its privacy fact names the ID number and the card.
- **12.3a's negative `added`** never shows: a statement that doesn't reconcile shows no new movements, and the upload notice adds nothing below zero.

It came out at about 420 lines of code added and 127 deleted, without tests, comments or blank lines (400 to 550 estimated), in commits of one pull request: the design rules, the database and the app together, since the database's change alone fails the app's type check, and the documents.

**Commits:** `docs(rules): cards on the upload screen and in the welcome`, `feat: cards on the upload screen and in the welcome`, then `docs: cards on the upload screen and in the welcome`

#### 12.3c Your card

**Tasks**

- A card in the account switch ("Tarjeta Mastercard ••••1234", "Tarjeta Nu ••••5678"), its periods by its statements' months.
- A card's summary, "Resumen de tu tarjeta": the glance's kinds (purchases, interest and fees as real spending, payments as moved, refunds as income); "Tu tarjeta" instead of "Tu cuenta": the debt at the cut, the minimum and the total to pay by their date, the limit and what's available, and the pill that says whether it reconciles; the chart with the real spending's line alone, as files without balances draw it.
- The design rules; shown to the human before the phase closes.

**Done when:** a card's summary reads right for each bank from seeded data, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-26):

- **A card's month is its statement's cycle,** named by the month it closes in: Nu's "Septiembre" runs from 12 August to 10 September, its quarter through its three cycles, its year through those that close in it, on every page with period controls (ADR 0041).
- **A card goes by its bank in the switch** ("Tarjeta Nu ••••5678"), since nothing the parsers read names its brand.
- **One phase,** though estimated at 450 to 600 lines.

Found while building it (2026-11-26):

- **A card's quarters** are those its statements close in, verified when each one there reconciles, whatever days its movements fall on.
- **A month without its statement** runs between its neighbors' cycles, or to its nearest cycle's cut day, so a purchase a later statement lists from it still has a month.
- **Movimientos, Pagos fijos and Categorías read a card's cycles too:** the controls are shared, and the summary's tiles link to Movimientos.
- **The coverage's months leave a card's statements out:** its months are those its statements close in (12.3b), so a year's "N de 12 meses" and the summary's missing months count them, and a card's missing month asks for its statement.
- **The monthly email reads savings accounts only:** since 12.3a, a card's month asked for movements in a savings account's words, and a Nu card counted as another bank. A card stays out of it in Stage 12, as planned.
- **"Tu extracto, traducido"** says a card's payment and balance transfer in their own words; on the card, its payment read as "en el extracto de la tarjeta".
- **The dev seed** adds Bancolombia's card and Nu's September and October, categorized as a card's, which it didn't tell the rules.

It came out at about 690 lines of code added and 125 deleted, without tests, comments or blank lines (450 to 600 estimated), in commits of one pull request: the design rules, the database, the app, and the documents with an ADR.

**Commits:** `docs(rules): your card`, `feat(db): a card's periods and figures`, `feat(web): your card`, then `docs: your card`

#### 12.3d A card's movements and installments

**Tasks**

- Movimientos for a card: each purchase with its installments ("3 de 24 · $41.667 al mes"), its interest and its payments, with the period's tiles.
- "Cuotas que te faltan": the purchases the card's latest statement still charges, each with what's left and its last month, and their total.
- Pagos fijos and Categorías read a card's movements as any account's.
- The design rules.

**Done when:** a card's movements and installments read right from seeded data, at 390px and 360px and with the keyboard.

Decided with the human when it started (2026-11-26):

- **"Cuotas que te faltan" goes on the card's summary,** beside "Tu extracto, traducido" and last on phones: what the card's latest statement still charges, whatever the period.
- **A purchase's row shows its latest statement's installment** ("Cuota 3 de 24 · $41.667 al mes"), whatever period the list shows; its detail says which statement and what's left.
- **One phase,** though estimated at 550 to 700 lines.

Found while building it (2026-11-26):

- **A purchase paid in one is charged "1 de 1"** by both banks' statements: it isn't in installments, so neither its row nor its detail says so.
- **The installments come from statements that reconcile only,** as "Tu tarjeta"'s figures do. Each purchase's latest is read in TypeScript by its fingerprint (ADR 0040), from all of the card's statements (`listCardFigures` without a period) and their purchases (`listCardPurchases`).
- **A row of "Cuotas que te faltan"** opens its purchase's detail in Movimientos, in its own cycle, in its kind's colors: a balance transfer only moved a debt.
- **When a statement prints no amount left,** the row counts the installments left and the card how many purchases, never a total it doesn't know; both banks print it.
- **Pagos fijos and Categorías needed nothing more:** they read a card's cycles since 12.3c. Pagos fijos finds a card's fixed payments from three months of statements, as an account's.
- **Movimientos' Movido tile names a card's payments** ("1 pago"), and its line joins a card's statements ("Juntamos 3 extractos de tu tarjeta, sin duplicar.").

It came out at about 475 lines of code added and 25 deleted, without tests, comments or blank lines (550 to 700 estimated), in commits of one pull request: the design rules, the database, the app, and the documents.

**Commits:** `docs(rules): a card's movements and installments`, `feat(db): a card's statements and purchases by fingerprint`, `feat(web): a card's movements and installments`, then `docs: a card's movements and installments`

#### 12.3e Card payments across accounts

**Tasks**

- A savings account's payment to a card (`PAGO SUC VIRT TC`, a PSE payment to Nu) meets the card's payment of the same amount, the same day or one apart (decided when it starts: worked out when read, or kept).
- A matched payment is the person's own: it waits for no review, and each detail names the other side ("Llegó a tu tarjeta Nu ••••5678", "Salió de tu cuenta de ahorros ••••8901"); Categorías's "Pago de tarjetas" leads to the card.

**Done when:** tests cover a match, one a day apart, two payments of the same amount, one without its card's statement, and another user's that never matches.

Decided with the human when it started (2026-11-26): **the pair is kept,** found when either statement is saved, in either order, and stored on the payment (`paid_card_movement_id`), so the review, its banner, Movimientos and the email keep reading what waits for review as they did; worked out when read, each of them would pair on its own, and two payments of the same amount on one day can't pair one to one in a query. ADR 0040 is amended.

Found while building it (2026-11-26):

- **The pairing** (`pairCardPayments`, `@xtrakto/core`): a payment out of any other account and a card's payment in of the same amount, the same day or one apart; the oldest payment first, with the closest day, each side once. Any card of the user's may receive it: the savings side's text doesn't reliably name the card.
- **The link only empties** when the card's movement goes, as another version of its statement replaces it (migration 0034, a key that sets one of its columns to null, which Drizzle can't declare); the next save pairs it again. Its key carries the user, so it needed a unique key on a movement's id and user (migration 0032).
- **Each detail's fact links the other side's detail** in its own month, a card's by its cycle ("Llegó a tu tarjeta Nu ••••5678", "Salió de tu cuenta de ahorros ••••8901").
- **Categorías' "Pago de tarjetas"** adds a link to each card the period's payments reached, to its summary in the same period.
- **Statements saved before 12.3e pair with the user's next upload,** as 10.1a's matches did.

It came out at about 430 lines of code added and 25 deleted, without tests, comments or blank lines, besides three migrations, in commits of one pull request: the design rules, core, the database, the app, and the documents.

**Commits:** `docs(rules): card payments across accounts`, `feat(core): pair payments to a card with the card's`, `feat(db): link a payment to the card's movement that received it`, `feat(web): card payments across accounts`, then `docs: card payments across accounts`

#### 12.4a [HUMAN] Usury rates by month

**Human:** confirm the official publication (gate 12.4).

**Tasks**

- `usury_rates`: a month, its usury rate for consumer credit as an effective annual rate, and its source; any user's context reads it, and only the cron adds to it, through a `SECURITY DEFINER` function as the daily cleanup's (ADR 0014).
- A monthly Inngest cron in Bogotá reads the publication, saves the month's rate and alerts Sentry when it can't; the months already published, seeded once.

**Done when:** tests cover a month saved, one already there, and a publication that can't be read.

Decided with the human when it started (2026-11-26, gate 12.4): the Superintendencia Financiera's "Histórico Tasa de Usura", an Excel 97–2003 file its site links at one address, with every modality's certified rates since 2007.

Found while building it (2026-11-26):

- **A daily run, not a monthly one:** a month's rate is certified in the last days of the month before, on no fixed day. So the cron reads the history every day at 06:00 in Bogotá and adds the months the table doesn't have, the coming one as soon as it's published. Its first run adds every month since April 2007, so there's no seed of its own. A history that can't be read after 3 retries sends Sentry an error; a month that started without its rate, a warning (ADR 0042).
- **The history's layout:**
  - blocks under each modality's name, consumer and ordinary credit's usury rate in the column right of its name's;
  - the first years by quarter, read as each of their months;
  - a row with dates and no rates marks another modality's quarter and is skipped;
  - a month two blocks give takes the later one's rate.
  - The rates are fractions, kept in parts per million, as a card's rates are. The reader also takes numbers written as text, as a CSV writes them.
- **A SECURITY DEFINER function with a parameter,** `save_usury_rates(rates)`: the cron has no user, and the application can only read the table. So the function adds the months, as JSON, those the table doesn't have, and never changes one. ADR 0014 had only functions without parameters; ADR 0042 records the exception.
- **Checked against the real file:** its 236 months read, April 2007 to November 2026. The cron, run from the local Inngest Dev Server, added them and returned only counts, and a second run added none. Six months match the press's reports of the certified rates.

It came out at about 250 lines of code, without tests, comments or blank lines, besides a 23-line migration written by hand, in commits of one pull request: the parsers' reader, the database, the cron, and the documents; `CLAUDE.md` gains how to load the rates locally in a commit of its own.

**Commits:** `feat(parsers): read the Superintendencia Financiera's usury history`, `feat(db): usury rates by month`, `feat(web): read the usury rates every day`, `docs: usury rates by month`, then `docs: load the usury rates locally`

#### 12.4b The card's rate against usury

**Tasks**

- Each card's purchase rate as an effective annual rate (Bancolombia prints it; Nu prints a monthly one, converted), against its month's usury rate: under it, as the law requires, or on the attention surface when not; in "Tu tarjeta" and a purchase's detail.

**Done when:** the conversion and the comparison are tested.

Decided with the human when it started (2026-11-27):

- **The rate** is the one each bank prints for purchases: Bancolombia's in its rates' table, which its parsers now read in Excel and PDF, and the highest Nu prints on its purchases.
- **Three states:** past the usury only when the rate surely passes it, "en el tope" within its bank's rounding, and below.
- **One phase,** estimated at 350 to 450 lines.

Found while building it (2026-11-27):

- **The month:** the human's real statements, read locally with yes/no answers only, print every rate under the usury of the month the statement closes in. Bancolombia's, and one of Nu's three statements, are above the usury of the month the cycle starts in. So a rate is weighed against its statement's closing month, the card's month (ADR 0041).
- **Rounding by bank:** Bancolombia prints four decimals and Nu two, and an annual rate reads with two. A rate is past the usury only when it reads past it however its bank rounded it, and below only when it reads below; one tolerance for every bank would have hidden a real excess of Bancolombia's of up to 0.07 points (ADR 0043).
- **Nu prints a rate on every purchase,** one paid in one included, and a statement can print two: "Tu tarjeta" takes the highest. The 2.85% its October fixture prints is late interest's, no purchase's.
- **Bancolombia's annual rates are its monthly ones compounded,** within a millionth, so only the monthly one is kept.
- **Bancolombia's statements saved before 12.4b keep no purchase rate:** the same file again stays out as another version of its period, so "Tu tarjeta" shows one from the next statement.
- **A balance transfer's detail** shows its rate too, as any purchase in installments does.
- **The privacy page** names the card's rate among what a card's statement sends, with its date.

It came out at about 410 lines of code added and 30 deleted, without tests, comments or blank lines (350 to 450 estimated), in commits of one pull request: the design rules, core, the parsers, the database, the app, and the documents.

**Commits:** `docs(rules): a card's rate against usury`, `feat(core): a card's rate against its month's usury`, `feat(parsers): Bancolombia's purchase rate from its rates' table`, `feat(db): the usury rates of some months`, `feat(web): the card's rate against usury`, then `docs: the card's rate against usury`

#### 12.5a What a card costs and what's due

**Tasks**

- Insights for a card, as 6.6's: the interest and late interest paid, the card's fee, conversion charges and insurance where a statement charges it, and what's due by when.
- Moved from 6.6: a savings account's card payments without that card's statement, with the way to upload it, now that a card reads.

**Done when:** each insight is tested and says nothing when its data is missing.

Decided with the human when it started (2026-11-27):

- **What a card costs** reads in "Dónde se fue más": its "Costos del banco" tile names each cost. With interest or late interest it's "Costos del banco · revisar", on the attention surface and among the tiles however small, as the 4x1000's, with what avoids the interest.
- **What's due** stays in "Tu tarjeta" (12.3c), which now says how long is left while it's due, by today in Bogotá: "Te quedan 12 días.", "Vence hoy.".
- **A savings account's payments to a card without its statement** ask for it in Categorías, under "Pago de tarjetas", with "Ir a Subir".

Found while building it (2026-11-27):

- **Insurance stays out:** none of the human's four card statements prints one (counts only), and the rules name only texts seen in real files.
- **The costs come from the movements,** by the card rules that named them (12.3a) while they're still "Costos del banco". So a quarter adds up its statements' costs, and a cost the user moved to another category leaves the tile with its amount.
- **Late interest reads "mora",** after the interest, so "y" never comes before "intereses".
- **A payment without its card** is one of the savings account's card payments that met no card's movement (12.3e) and waits for no review. A PSE payment the review still asks about isn't counted, since it may not be a card's.
- **The local seed** saves without ingestion, so its savings account's card payments ask for their cards' statements.

It came out at about 250 lines of code added and 34 deleted, without tests, comments or blank lines, in commits of one pull request: the design rules, core, the database, the app, and the documents.

**Commits:** `docs(rules): what a card costs and what's due`, `feat(core): a card's costs and its payments without a statement`, `feat(db): payments to a card without its statement`, `feat(web): what a card costs and what's due`, then `docs: what a card costs and what's due`

#### 12.5b Paying only the minimum

**Tasks**

- From the installments and their rates, what paying only the minimum costs: the months until the card is paid and the interest in all, computed and worded in code, as 8.6c's explanations are.

**Done when:** the simulation is tested against schedules computed by hand.

**Commit:** `feat: paying only the minimum`

### Stage 13 — "Pregúntale a tu extracto": chat agent _(outline)_

- **13.1 Typed tools:** `getTransactions`, `getSpendingByCategory`, `getRecurring`, `getSummary`, `findTransactions`; the user id always comes from the session, never from the model.
- **13.2 Agent:** LangGraph.js: understand the question → choose tools → compute → answer. No model-generated SQL.
- **13.3 UI:** streaming answers, the transactions used, and "how it was calculated". Onboarding's first step gains "Responde con tus propios datos", left out in 5.8.
- **13.4 Hardening:** descriptions are untrusted data (prompt injection); output validation; limits of 30 questions per day and 60 requests per minute (moved from 8.3, since a person triggers no call before the chat).
- **13.5 Evals:** question and answer pairs with deterministic answers over the fixtures.
- **13.6 (Optional) Sandbox:** Pyodide in a Web Worker for questions the tools can't answer; the data never leaves the browser.

### Stage 14 — Machine learning (`ml/`) _(outline)_

Follows the `ml/` rules.

- **14.1 Scaffold:** uv, ruff, pyright, pytest and the folder structure from the rules; a CI job for `ml/`.
- **14.2 Dataset:** a TypeScript script exports anonymized labeled descriptions (user corrections, high-confidence LLM labels, synthetic data) to `ml/data/raw`. Only data from consenting users, starting with the developer's own.
- **14.3 Baseline and split:** the rule-based categorizer's results as the baseline; split by statement with a fixed seed.
- **14.4 Training:** a TF-IDF and logistic regression pipeline, tracked in MLflow.
- **14.5 Evaluation:** per-category metrics, coverage above the confidence threshold, `docs/models/categorizer.md`.
- **14.6 Export:** ONNX, manifest and golden file in `packages/models`.
- **14.7 Inference in Node:** onnxruntime-node in the ingestion function (verify the bundle size on Vercel), parity test, chain rules → model → LLM; measure the reduction in LLM calls.
- **14.8 Anomaly detection:** Isolation Forest for unusual charges (duplicates, atypical amounts), with the same export and parity process.

### Stage 15 — RAG and vector search _(outline)_

- **15.1 Corpus:** public sources (4x1000 exemption rules, usury rate definitions, published bank fees) with URLs and retrieval dates.
- **15.2 Index:** chunking, embeddings and pgvector behind a `VectorStore` interface.
- **15.3 Retrieval evals:** questions with known source chunks; recall@k and MRR.
- **15.4 Pinecone:** a second `VectorStore` implementation, the same evals, and an ADR comparing quality, latency, cost and operations.
- **15.5 Cited answers:** the chat answers with citations and says it doesn't know when retrieval is weak.

### Stage 16 — Portfolio polish _(outline)_

Phases 16.0a to 16.0d were pulled forward by the human on 2026-10-15 and come before 5.7a: a promo video and a waitlist page, published on its own, to gather the first people who will try the private beta and give feedback. The other stages keep their order.

#### 16.0a Promo video

**Goal:** a video of under a minute that shows what the first version will do, for the waitlist page and social networks.

**Tasks**

- `apps/video`, a Remotion app (ADR 0020) that renders locally and is never deployed: Remotion Studio and a render script; CI only checks its types and lint.
- Seven scenes built from design v8 with invented data: the bank's cryptic lines, uploading the Excel (read in the browser, balance verified), the three colors (income, real spending, moved), categories, recurring payments, movements with the bank's text, category and channel, and a closing with the tagline and the waitlist. Only what stages 0 to 7 bring, "Ejemplo con datos ficticios" on screen, and no logo of another bank or company.
- Two compositions, 16:9 (1920×1080) for the page and 9:16 (1080×1920) for social networks, with a calm track from Pixabay (git-ignored: its license forbids sharing it on its own) and effects a script synthesizes. A voice-over can come later.
- The 16:9 render and its poster go to `apps/web/public/video/`; the vertical one stays out of the repository.

**Done when:** both formats render under 60 seconds, the 16:9 file weighs under about 6 MB and plays in Chrome and Safari, and the human approved it in Remotion Studio.

**Commit:** `feat(video): promo video for the waitlist`

#### 16.0b Waitlist entries and join form

**Tasks**

- `waitlist_entries` in `@xtrakto/db`: name, normalized and unique email, and the consent's time and version, set by the server. Forced RLS and only `INSERT` for the application, which can't read, change or delete the list (ADR 0021); the insert names no conflict target, since one needs `SELECT`.
- A public `joinWaitlist` action, the first without a session (an exception in the rules, decided by the human): Zod with a required consent, the same answer for a repeated email, and nothing logged.
- `/waitlist` with the form of the human's design (PDF "Xtrakto — Landing lista de espera": name, email, the consent and its text, the button disabled until it is checked) and `/waitlist/joined`, both public. Text input and checkbox join the design system.

**Done when:** database tests prove the application can only add entries and a repeated email changes nothing; the action rejects a missing consent; the form works with the keyboard and at phone width.

**Commit:** `feat(web): join the waitlist`

#### 16.0c Waitlist landing page

**Tasks**

- The rest of the human's design: the header with "Unirme a la lista", the hero with the colored headline and "Tu trimestre, de un vistazo", the video ("Míralo en un minuto") with its poster and no autoplay, "Lo que vas a poder hacer" and the footer.
- The proxy lets the video through without a session.

**Done when:** the page matches the design at desktop and phone widths, the video plays without a session, and the page's metadata carries Open Graph.

**Commit:** `feat(web): waitlist landing page`

#### 16.0d Waitlist-only deployment

Pulled forward by the human on 2026-10-15: only the waitlist goes public on xtrakto.site, before Stage 7 (ADR 0022). It takes from 7.1 the Vercel project, the domain and `docs/deployment.md`, and from 7.2 the production database; Clerk, Inngest, the webhook and the CI migrations job stay in 7.2.

**Tasks**

- `WAITLIST_ONLY=1`: the proxy sends every path but the waitlist's to it, without Clerk, and the server validates only `DATABASE_URL`.
- Clerk out of the root layout, into the app's and sign-in's; `robots.txt` and a sitemap.
- **Human-assisted:** the production database on Neon's `main` (application role, migrations), the Vercel project from `main` with `apps/web` as its root, xtrakto.site and www in Hostinger's DNS.

**Done when:** `https://xtrakto.site` shows the waitlist without a session, any other path leads to it, someone can join, and the application role still can't read the list.

**Commit:** `feat(web): waitlist-only deployment`

#### Later phases

- **16.1 Landing page:** in Spanish, with a clear privacy message. It grows from the waitlist page (16.0c).
- **16.2 Final README:** architecture diagram, ADR index, eval results, cost per statement, p50 and p95 latency.
- **16.3 [HUMAN] Write-up and video:** a technical post and a short demo, which can start from the promo video (16.0a).
- **16.4 Public launch checklist:** scan the git history for secrets and real data (for example with gitleaks), rotate keys, legal review of the privacy page, make the repository public.

---

## Appendix A — Bank formats

Observed on real files. Values below are illustrative; no real data.

### A.1 Bancolombia savings account — quarterly statement (spreadsheet)

- A single sheet. Every cell is **text**, amounts, dates and the account number included. Some exports start with an empty row and others don't.
- Blocks are found by the label in the first column (row positions may vary). Each block is a label row, a header row and a values row, with an empty row between blocks:
  1. `Información Cliente:` → header `CLIENTE | DIRECCIÓN | CIUDAD` → one value row. Use only the holder's name; never output the address or city.
  2. `Información General:` → header `DESDE | HASTA | TIPO CUENTA | NRO CUENTA | SUCURSAL` → values such as `2026/06/30 | 2026/09/30 | CUENTA DE AHORROS | <11 digits> | SUCURSAL <CITY>`. Keep only the last 4 digits of the account.
  3. `Resumen:` → header `SALDO ANTERIOR | TOTAL ABONOS | TOTAL CARGOS | SALDO ACTUAL | SALDO PROMEDIO | CUPO SUGERIDO | INTERESES | RETEFUENTE` → text amounts with `,` as the thousands separator and `.` as the decimal separator (`1,234,567.89`, `.00`). `SALDO PROMEDIO` has no decimals (`9,876,543`), and `TOTAL CARGOS` is printed as a positive amount.
  4. `Movimientos:` → header `FECHA | DESCRIPCIÓN | SUCURSAL | DCTO. | VALOR | SALDO`, then one row per movement:
     - `FECHA`: `d/mm` without a year (`1/07`, `29/09`). The year comes from the period.
     - `DESCRIPCIÓN`: mostly uppercase, but names and PSE entities can come in mixed case (`TRANSF A Ana Prueba`, `PAGO PSE Banco Ejemplo S`); truncated to about 30 characters, sometimes with double spaces (`COMPRA EN  MERCADO XYZ`). Older statements split a description into two cells where the text has `ñí`, as in `Compañía`: `PAGO PSE Ejemplo Compa` and then `¡a de Finan` in the next cell, which shifts the rest of the row one column to the right. The parser joins the cells and restores `ñí`; newer statements write `Compania` in one cell.
     - `SUCURSAL` and `DCTO.`: usually empty; `SUCURSAL` sometimes names the channel (`CANAL CORRESPONSA`).
     - `VALOR`: signed text amount (`-15,000.00`, `12.34`).
     - `SALDO`: balance after the movement, as text.
- The statement is split into **pages** of about 50 movements. Each new page repeats the `Información Cliente:`, `Información General:` and `Movimientos:` blocks (not `Resumen:`) right after the last movement, without an empty row; the repeated `DESDE` header puts the word `SUCURSAL` in the `VALOR` column. Skip rows whose `FECHA` doesn't match `d/mm`.
- The table ends with a row that has `FIN ESTADO DE CUENTA` in the `DESCRIPCIÓN` column.
- The period can start on the last day of the previous month (`2026/06/30`, first movement on `1/07`). Back-to-back statements share that day: one ends on the day the next starts, and the next opens with its closing balance (three pairs of real files, 5.6c).
- One `ABONO INTERESES AHORROS` row on most days (about 90 per quarter, very small amounts), not always the first row of its day; after a day without one, the next row covers both days.
- **Invariants verified on a real file:** every row satisfies previous balance + `VALOR` = `SALDO` to the cent; the sum of positive values equals `TOTAL ABONOS`; the sum of negative values equals `TOTAL CARGOS` with the opposite sign; `SALDO ANTERIOR` + sum = `SALDO ACTUAL`.

### A.2 Bancolombia — movements export ("Descargar movimientos", Excel)

- Downloaded from the account detail in online banking. The user picks any range of dates (a month, two weeks, a few days) within the current month and the previous three. Available as PDF or Excel.
- A single sheet; the first row is the header `Fecha | Descripción | Referencia | Valor`.
- `Fecha`: real date cells with time 05:00, which is local midnight in `America/Bogota` stored as UTC. Convert to the local date.
- `Descripción`: the same text as in the quarterly statement.
- `Referencia`: a text cell (leading zeros kept), often empty; for some movements it says `null`, which is none as well (9.3b). For `TRANSFERENCIAS A NEQUI` it is the recipient's mobile number (10 digits starting with 3) → PII, must be hashed. For ATM withdrawals, `ATM <location>`, longer than the description; for QR and key payments, a 10-digit code with leading zeros (sometimes empty); for PSE, a 9-digit number; for `TRANSFERENCIA CTA SUC VIRTUAL`, the destination account number → PII; for utilities, one or more contract numbers separated by spaces.
- `Valor`: numeric cell, signed.
- **No balance column, no account number and no period.** Rows are ordered newest first; within a day, the order doesn't follow the quarterly statement's.
- Saving the export as CSV from Excel turns dates into `d/mm/yyyy` text and amounts into text with a decimal comma (`11,24`), in Windows-1252 with `;`. Parsers read the Excel file.
- **Cross-check with the quarterly statement (real files):** the same movements, descriptions, amounts and total, with two differences:
  - This export dates `ABONO INTERESES AHORROS` on the day the interest was paid: **the next day**, or the same day for a month's last day, which then holds two interest rows. So a range includes the interest of the day before it starts and leaves out the interest of its last day, unless that day ends a month.
  - Where a description has an accented letter, the quarterly statement can cut it just before that letter while this export keeps it (`PAGO LLAVE COMIDAS R` and `PAGO LLAVE COMIDAS RÁ`; one real case).

### A.2b Bancolombia — movements export (PDF)

- The same download as A.2, as a PDF made by the online banking's own page (pdfmake): no password, about 15 movements a page. Checked on five real files, each with its Excel (2026-11-03).
- Page 1 opens with "Sucursal Virtual Personas" and "Movimientos: Cuentas", the date and time it was downloaded ("Sábado, 3 de octubre de 2026, 9:15 a. m."), the holder's name in capitals, "Cuenta de Ahorros" and the whole account number in groups (`Ahorros 123 - 456789 - 01`). Then every page holds a table `Fecha | Descripción | Referencia | Valor` and, at its foot, the IP address the file was downloaded from (`Dirección IP 203.0.113.7`): personal data, never sent.
- Rows newest first, as in the Excel. `Fecha` as `3 sep 2026`; `Valor` as `-$ 45.900,00` or `$ 31,07` (a period for thousands, a comma for decimals, the sign before `$`).
- A description or a reference wider than its column wraps to a second line of the same row, about 16 points below, while the row's other cells stay on its first line. A reference over two lines starts half a line above the row's date instead, its second line half a line below it. Rows keep whole on a page: none of the five real files splits one. A reference can read `null`, as in the Excel. Where the Excel's description has two spaces in a row, the PDF prints one, as the quarterly statement's (A.3).
- Where a mixed-case description draws a lowercase ligature (`fi`), some text extractors drop a letter (`Ofcina` for `Oficina`); pdf.js reads those words whole (9.1).
- No balances and no period, as the Excel.

### A.3 Bancolombia — quarterly statement (PDF)

- Made by the bank's statement system (ABCpdf). It may come password-protected, usually with the holder's ID number; the three real files checked open without one, each with its Excel (2026-11-03).
- Every page repeats a header: the bank's logo (an image), "ESTADO DE CUENTA" and a box with `DESDE: 2026/06/30   HASTA: 2026/09/30`, `CUENTA DE AHORROS`, `NÚMERO` with the account's 11 digits and `SUCURSAL <CITY>`; at its left, three lines without labels: the holder's name, the address and the city. At its foot, the bank's consumer-defense contact (`DCF:…`) and `PÁGINA: 1`.
- Page 1 alone has a promotional box and `RESUMEN`, each figure as its label, `$` and its amount, in two groups of four: `SALDO ANTERIOR`, `TOTAL ABONOS`, `TOTAL CARGOS`, `SALDO ACTUAL`; and `SALDO PROMEDIO`, `CUENTAS X COBRAR`, `VALOR INTERESES PAGADOS`, `RETEFUENTE`. The Excel's `INTERESES` reads `VALOR INTERESES PAGADOS` here, and `CUENTAS X COBRAR` takes the place of `CUPO SUGERIDO`. Amounts are written as in the Excel (A.1).
- The movements table has the Excel's header and columns (`FECHA | DESCRIPCIÓN | SUCURSAL | DCTO. | VALOR | SALDO`), in a monospace font with right-aligned amounts, about 55 rows a page and fewer on the first; `FIN ESTADO DE CUENTA` stands in DESCRIPCIÓN after the last movement.
- Plain text extraction is unusable: from page 2 on, columns come out as separate blocks (all dates, then all descriptions, then all amounts), and some lines from two movements merge into one. Rows must be rebuilt from the positions of the text items.
- The `ñí` the Excel splits into two cells is printed inside one description as `|¡` (`PAGO PSE Ejemplo Compa|¡a de Finan`). A description the bank cut can end in a hyphen (`PAGO QR Ejemplo Bre-`), which stays.
- Where the Excel's description has two spaces in a row (`COMPRA EN  TIENDA`), the PDF prints one; about a fifth of the real rows (9.3).
- The spreadsheet export of the same statement is the ground truth for the PDF parser's tests.

### A.4 Bancolombia — credit card statement (spreadsheet)

- "Extracto Mastercard Detallado", downloaded from the online banking. Checked on one real statement with its PDF (2026-11-23): one month whose movements are interest, payments and a balance transfer in installments, without a purchase, so a purchase's row is learned from Nu's and from the columns, until a statement with one checks it.
- Two sheets, `PESOS` and `DOLARES`, each with the same blocks for its currency. Every cell is text. Blocks are found by the label in the first column:
  1. `Información Cliente:` → header `Cliente | (empty) | Dirección | Ciudad | Departamento` → one values row. Use only the holder's name; never read the address, city or department.
  2. `Información de la Tarjeta` with the card's number masked in the next cell (`************1234`): keep its last 4 digits.
  3. `Moneda: ` with `PESOS` or `DOLARES`.
  4. `Periodo facturado: ` with two cells: its first day without a year (`31 ago`) and its last day with it (`30 sep. 2026`), the months in lowercase.
  5. `Pagar antes de: ` with the month first and a comma before the year (`oct. 15, 2026`), or `-` when nothing is due.
  6. `Pago mínimo`, `Pago total`, `Cupo total: ` and `Cupo disponible: `: amounts as text with a period for thousands and a comma for decimals (`1.234.567,89`), but the minimum the other way round (`123,456.00`) in the same file.
- Then the header row `Tasas de interés vigente | Tasa Mes Vencido | Tasa Efectivo Anual | Resumen Saldo Total | (empty) | Resumen Pago Mínimo`, an empty row, and three tables side by side:
  - the rates by kind (`Compra un mes`, `Compra 2 - 36 meses`, `Impuestos`, `Avances`, `Mora` in pesos; `Compra Internacional`, `Avance Internacional`, `Mora` in dollars), each written `1.9000 %` with a period for decimals, its annual rate the monthly one compounded (12.4b reads the monthly rate for purchases in 2 to 36 months);
  - the total's summary: `+ Saldo anterior`, `+ Compras del mes`, `+ Intereses de mora`, `+ Intereses corrientes`, `+ Avances`, `+ Otros cargos`, `Cargos` (their sum, written without its trailing zero: `1.234.567,8`), `(-) Pagos / abonos`, `(-) Saldo a favor` and `Abono` (their sum);
  - the minimum's detail: `Cuota transacciones`, `Cuota Transacciones anteriores`, `Cuota avances`, `+ Intereses de mora`, `+ Intereses corrientes`, `Otros cargos`, `(+) Saldo en mora` and `(-) A favor`.
- `Movimientos durante el periodo`, then the header `Número de autorización | Fecha | Movimientos | Valor Movimiento | Número de cuotas | Valor cuota/abono | Interés mensual (%) | Interés anual (%) | Saldo pendiente` and a row per movement: an authorization code (`C01234`, empty for interest), the date as `dd/mm/yyyy`, the text (`INTERESES CORRIENTES`, `ABONO SUCURSAL VIRTUAL`), its amount (a charge positive, a payment negative: `-150.000,00`), its installments (`3/12`), the month's installment, the rates (`1,2000`, with a comma here) and what remains to pay.
- `Movimientos antes del periodo`: the same columns for purchases of earlier statements whose installments go on (`COMPRA DE CARTERA Y/O D`, `9/48`): each is listed again every month until paid.
- **Invariants checked on the real file:** the previous balance plus purchases, late interest, interest, advances and other charges is `Cargos`; `Cargos` minus payments and credit in favor is the debt, which what remains of the installments plus this month's installments and interest also gives; the bank rounds `Pago mínimo` and `Pago total` up to the peso. The payments' movements add up to `(-) Pagos / abonos`, and the interest's movement is `+ Intereses corrientes`.

### A.4b Bancolombia — credit card statement (PDF)

- The same statement in four pages, two per currency, pesos first. It opened without a password; another may ask for one, as a quarterly statement's.
- Bold text (titles, the card, the currency, what's due, the headers) is drawn three times, each a fraction of a point further right: a reader that keeps the copies reads each word three times.
- Every page starts with `Tarjeta: *********1234` and the bank's NIT under its logo, and ends with the bank's contact (`DCF:…`).
- The first page of each currency:
  - The holder's name, address, city and department under the NIT, without labels (only the name is read).
  - `Información de la Tarjeta *1234` and `Moneda: PESOS`.
  - "Cupo de tu tarjeta": `Deuda a la fecha de corte:` with the debt under it, and `Cupo total:` and `Disponible:`, each with its amount beside it.
  - "Información de pago en pesos": `Periodo facturado` (`31 ago - 30 sep. 2026`), `Pago Total:`, `Pagar antes de:` and `Pago mínimo:`, each value under its label. Nothing due prints `---`.
  - "Resumen saldo total" at the left and "Detalle del pago mínimo" at the right, then "Tasas de Interés vigente", with the Excel's figures and some labels worded otherwise (`Compra a una cuota` for `Compra un mes`, `Compra 2 - 36 cuotas` for `Compra 2 - 36 meses`, `(+) En mora` for `(+) Saldo en mora`, `Otros Cargos` for the minimum's `Otros cargos`).
- Each summary has a header `Categoría | Transacción | Valor`, and each line its label, a lone `$` and the amount:
  - The total's categories, `Cargos` and `Abonos`, have their totals under them.
  - The minimum's categories are `Cuotas`, `Intereses`, `Otros Cargos` (with its amount beside it) and `Saldos`.
  - The minimum prints `+ Cuota transacciones` twice: this period's, with `entre 31 ago` and `- 30 sep. 2026` under it, and the earlier ones', with `anteriores`.
- Amounts are written `$ 1.234.567,89` everywhere, the minimum included, a payment's sign after the `$` (`$ -150.000,00`); rates `1.9000%`, and in the movements `1,2000 %`.
- The second page of each currency:
  - "Nuevos movimientos entre 31 ago hasta 30 sep. 2026" and "Movimientos antes de 31 ago", with the Excel's columns.
  - The header takes two lines (`Valor` over `movimiento`, `Valor` over `Couta/Abono`), and every cell is centered under its title.
  - A currency without movements prints neither table.
  - Untested: movements over more than one page, which the parser expects to repeat their header, as the quarterly statement's do.

### A.5 Nu — credit card statement (PDF)

- Downloaded from Nu's app, protected with the holder's ID number. Two or three pages. Checked on three consecutive real statements (2026-11-23).
- Page 1, its left column the holder's: a greeting with the first names and "Llegó tu extracto de Septiembre"; the holder's whole name, left of "Tus tarjetas"; `CC` and their ID number, left of `Tarjeta física` and `Tarjeta virtual`; and the address, left of each card's `• • • • 1234` (personal data but the name, never read). Then `Fecha límite de pago` (`04 OCT 2026`), `Fecha de corte` (`11 SEP 2026`, the day after the period's last) and `Periodo facturado` (`12 AGO - 10 SEP 2026`), each value under its label, months in uppercase and the first day without a year.
- "Tu cupo definido" (`$5.000.000,00`), `Usado` and `Disponible`, each value under its label; and "Abonaste $250.000,00", split into "a tu pago mínimo" and "a tu pago total".
- "Resumen de tu extracto", each label at the left of the page's right half and its amount at its right, with its sign: `Deuda a pagar este mes`, `Intereses de mora` (only when charged, without a sign), `Intereses` (`+ $0,00`), `Comisiones de avances`, `Comisiones por servicio`, `Cargos por conversión`, `Abonos` (`- $1.234,56`), `Devoluciones o ajustes a favor`, `PAGO MÍNIMO`, `Abonos`, `Deuda restante`, and `PAGO HASTA EL 10 SEPTIEMBRE 2026` with the total to pay, its month written whole.
- From page 2: the header `Fecha | Descripción | Valor | Cuotas | Valor del mes | Interés del mes (Porcentaje y valor) | Total a pagar este mes | Restante por pagar`, some names over two lines, and a row per movement, newest first:
  - the date as `31 AGO` over `2026`, or `11 SEP 2026` on one line;
  - the description over one or two lines (`Tienda Ejemplo` over `Suscripción`);
  - a purchase's value, `1 de 24` or `1 de 1`, the month's installment, the monthly rate, which changes month to month (`2.05%`), printed on a purchase in one too, and not the same on every purchase of a statement, and the month's interest a little apart from it, what to pay this month and what remains;
  - under a purchase abroad, a sub-row `↪ Comisión por cambio de moneda` with its charge under "Total a pagar este mes";
  - a payment, `Gracias por tu pago`, with its whole value and its parts to the minimum and to the total (negative, the latter not always printed), and sub-rows `↪ A capital`, `↪ A intereses` and `↪ A cargos y comisiones` (`•` instead of `↪` in some months), which aren't movements; its second line sits closer under it than a purchase's;
  - a row's interest of the month, and late interest as a sub-row without a date, `Intereses en` over `mora`, with its rate and value under "Interés del mes".
- Every cell starts at its column's title. The movements of the human's statements fit on one page; a statement whose movements fill more is untested.
- A purchase in installments comes back in each later statement with its next installment (`2 de 24`), its date and value unchanged, until paid; the person can pay it all before. Some rows date from before the period.
- After the movements, `Pago mínimo` under "Total a pagar" and its value, on their page or the next; then Nu's contact, a note on the charge for international purchases, and each page's footer, starting with "Nu Financiera", and number (`1 / 3`).
- **Invariants checked on the three real files:**
  - the minimum is this month's due plus interest, fees and conversion charges, minus the payments to the minimum and the refunds;
  - the total is the minimum plus the remaining debt minus the payments to the total;
  - the conversion charges add up to their sub-rows, the rows' interest to `Intereses`, the late interest's sub-rows to `Intereses de mora`, and what the installments leave to `Deuda restante`;
  - the summary's two `Abonos` are the parts a payment's row prints, or would print, under "Total a pagar" and "Restante", while its value isn't `Abonaste` in any of the three;
  - `Deuda a pagar este mes` is the month's installments, with late interest when charged, in two months, but not in the third, by exactly its conversion charges.
- pdf.js reads every row's items with their positions, as 9.2 rebuilds rows.

---

## Appendix B — Description patterns (Bancolombia)

Starting point for the rule-based categorizer (`CATEGORIZATION_RULES` in `@xtrakto/core`, Phase 6.1a). Verify each pattern against the real files (privately) before relying on it. "Review" means a best guess the quick review asks about by group (design v8, Phase 6.3); categories and best guesses follow v8, as Phase 6.1a sets them. A rule says which way the money goes, so a text with the other sign gets no category.

| Pattern (normalized)                              | Meaning                                                | Category                                                                          | Notes                                                                                                                                                                                                                                                            |
| ------------------------------------------------- | ------------------------------------------------------ | --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ABONO INTERESES AHORROS`                         | Daily savings interest                                 | `interest`                                                                        | Grouped per month in the UI                                                                                                                                                                                                                                      |
| `INTERES INV VIRT <number>`                       | Investment interest                                    | `interest`                                                                        | `SUCURSAL` says `VIRTUAL`; the parser masks the account number (ADR 0012)                                                                                                                                                                                        |
| `APERTURA INV VIRTUAL …`                          | Opening of a virtual investment                        | `investment`                                                                      | Internal                                                                                                                                                                                                                                                         |
| `PAGO INTERBANC <ORIGIN>`                         | Incoming transfer from another bank (e.g. salary)      | `income_transfer`                                                                 |                                                                                                                                                                                                                                                                  |
| `CONSIGNACION CORRESPONSAL …`                     | Cash deposit at a banking agent                        | `own_account_transfer`, review                                                    | Most likely the user's own cash (moved, design v8); a payment to them is income (`deposit`)                                                                                                                                                                      |
| `TRANSF DE <NAME>`                                | Incoming transfer                                      | `income_transfer`                                                                 | `own_account_transfer` (moved +, never income) with the holder's name: whole words from the first name to a surname, or to review when the bank cut it                                                                                                           |
| `TRANSF A <NAME>`                                 | Outgoing transfer                                      | `transfers_to_people`                                                             | `own_account_transfer` with the holder's name, as for `TRANSF DE`; a utility written this way → `utilities`                                                                                                                                                      |
| `TRANSF QR <NAME>`                                | Transfer to a person by QR                             | `transfers_to_people`                                                             | Channel QR; seen in real files                                                                                                                                                                                                                                   |
| `TRANSFERENCIAS A NEQUI`                          | Transfer to a Nequi wallet (reference = phone)         | `transfers_to_people`; review with a phone number                                 | Was `digital_wallet` before v8. Only movements exports carry the number, which the user marks as theirs (internal) or someone else's (6.3d)                                                                                                                      |
| `TRANSFERENCIA DESDE NEQUI`                       | Money in from a Nequi wallet                           | `own_account_transfer`, review                                                    | Most likely the user's own Nequi (moved +, design v8); someone else's: income                                                                                                                                                                                    |
| `TRANSFERENCIA CTA SUC VIRTUAL`                   | Transfer through the virtual branch                    | `transfers_to_people` (out), `income_transfer` (in)                               | Ambiguous; let the user correct it                                                                                                                                                                                                                               |
| `PAGO SUC VIRT TC <BRAND> …`                      | Credit card payment                                    | `credit_card_payment`                                                             | Internal                                                                                                                                                                                                                                                         |
| `PAGO PSE <ENTITY>`                               | Online payment through PSE                             | Depends on the entity                                                             | Utility → `utilities`; investment platform → `investment`, bank or fintech → `credit_card_payment` (cards first: NU is a financing company too), lender → `loan_payment`, those three with review; a known merchant → its category; any other → `other_spending` |
| `PAGO LLAVE <NAME>`                               | Bre-B instant payment to a key (person, business, app) | `investment` with savings or investment words, else `transfers_to_people`; review | To the holder's own name → `own_account_transfer`; a platform may be the user's investment or savings (moved); redact the name before any LLM call                                                                                                               |
| `PAGO QR <MERCHANT>`                              | QR payment at a merchant                               | Depends on the merchant                                                           | Merchant names truncated; a utility → `utilities`, a known merchant → its category, any other → `other_spending`                                                                                                                                                 |
| `COMPRA EN <MERCHANT>`                            | Card purchase                                          | Depends on the merchant                                                           | About 10 characters of merchant name; a utility → `utilities`, a known merchant → its category, any other → `other_spending`                                                                                                                                     |
| contains `BOLD`, `EBANX` or `DLOCAL`              | Payment through a gateway                              | `payment_gateways`                                                                | Also PayU, Wompi, ePayco, PlacetoPay and Mercado Pago; the bank doesn't say the store, so let the user name it. Money in through one is the user's own sale                                                                                                      |
| `RETIRO CAJERO …` / `RETIRO CORRESPONSAL …`       | Cash withdrawal                                        | `cash_withdrawal`                                                                 |                                                                                                                                                                                                                                                                  |
| contains `4X1000`                                 | Financial transactions tax (GMF)                       | `taxes_and_fees`                                                                  | Feeds the 4x1000 insight                                                                                                                                                                                                                                         |
| `COMIS …` / `AJUSTE …`                            | Bank fee or adjustment                                 | `taxes_and_fees`                                                                  | A fee such as one for a withdrawal at another bank's ATM (`COMIS RETIRO CAJERO …`); money out; seen in real files                                                                                                                                                |
| `0`                                               | No description from the bank                           | `other_spending` (out), `other_income` (in); review                               | Shown as "Sin descripción del banco"; seen in real files                                                                                                                                                                                                         |
| `INTERESES …` with `MORA` (card)                  | Late interest                                          | `taxes_and_fees`                                                                  | Only on a credit card's account (12.3a), as every row marked "card"; Nu's parser writes "Intereses de mora"                                                                                                                                                      |
| `INTERESES …` (card)                              | The card's interest                                    | `taxes_and_fees`                                                                  | Bancolombia's "INTERESES CORRIENTES"; Nu's parser writes the month's as "Intereses" (12.2d)                                                                                                                                                                      |
| `CUOTA DE MANEJO` (card)                          | The card's fee                                         | `taxes_and_fees`                                                                  |                                                                                                                                                                                                                                                                  |
| `COMISION POR CAMBIO DE MONEDA` (card)            | Conversion charge                                      | `taxes_and_fees`                                                                  | Nu's sub-row under a purchase abroad                                                                                                                                                                                                                             |
| `AVANCE …` (card)                                 | Cash advance                                           | `cash_withdrawal`                                                                 |                                                                                                                                                                                                                                                                  |
| `COMPRA DE CARTERA …` (card)                      | Balance transfer                                       | `credit_card_payment`                                                             | Moves another bank's debt to the card: never spending (ADR 0040)                                                                                                                                                                                                 |
| contains `DEVOLUCION*` or `REVERSO*` (card)       | Refund                                                 | `refund`                                                                          | Money in                                                                                                                                                                                                                                                         |
| `ABONO …`, `PAGO …`, `GRACIAS POR TU PAGO` (card) | Payment to the card                                    | `credit_card_payment`                                                             | Money in: it only moved, never income (ADR 0040)                                                                                                                                                                                                                 |
| A merchant's name (card)                          | Purchase                                               | Depends on the merchant                                                           | The purchase rules read a card's whole text, which has no `COMPRA EN`; any other → `other_spending`                                                                                                                                                              |

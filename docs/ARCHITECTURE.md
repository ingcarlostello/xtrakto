# Xtrakto — System Design

Architecture v1 (planned, October 2026). Stage numbers refer to `docs/ROADMAP.md`. Decisions are recorded as ADRs in `docs/adr/`.

Xtrakto reads Colombian bank statements and explains where the money went: real spending, money that only moved between the user's own accounts, income, recurring payments and fees.

---

## 1. Requirements

### Functional

- Upload one or several statements at once, as a spreadsheet or a PDF (opened with its password when it has one), from any supported bank. Overlapping date ranges are normal and are deduplicated.
- Read another bank's spreadsheet: an LLM proposes what each column holds from its names and the shapes of its first rows, the code repairs what the file's balances prove and the LLM proposes once more when they still don't add up, then the person corrects and confirms it once, seeing what the file adds up to, or chooses every column when the LLM proposes nothing, and the next file of its format reads alone (Stage 11).
- Parse every movement and verify the balances to the cent.
- Separate real spending, money that only moved (in either direction), and income.
- Categorize movements, ask the user by group about those that can't be classified alone, and let the user correct them.
- Show a summary: categories, the balance and real spending day by day, recurring payments, fees and insights.
- Check the days only movements files cover against the balance the person's bank shows today, which the person types (10.3).
- Weigh a card's rate against the usury rate the Superintendencia Financiera certifies for its month (12.4).
- Explain cryptic lines in plain Spanish (Stage 8).
- Answer questions about the user's own data (Stage 13).
- Tell the user by email when their files end, what waits for review and which fixed payments rose, each of which they can turn off in the profile, or all that an email carried from that email (10.4a, 10.4b); and, if they ask for it, on the first of each month, the month's summary or which file it needs (10.5).
- Delete or export all of a user's data on request.
- Before the private beta, a public waitlist takes the name and email of whoever wants to try it, with their consent (16.0b).

### Constraints

- Financial data with PII: the original file and the PDF password never reach the server.
- Amounts as integer minor units; transaction dates as dates without time.
- Serverless hosting: no always-on worker; request bodies up to 4.5 MB on Vercel.
- Free tier with hard cost limits: LLM spend of USD 1 per user per month at most.
- Solo developer: managed services over self-hosted infrastructure.

### Quality attributes

| Attribute                 | Target                                                                                                             | How it is checked                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------ |
| Correctness               | Balances reconcile to the cent. No movement counted twice across overlapping uploads.                              | `reconcile()` on every statement; fingerprints with a unique index; private tests on real files. |
| Privacy                   | Extracted content deleted when its job ends, and after 24 h at most.                                               | Job cleanup step and a daily cron; `docs/data-flow.md`.                                          |
| Isolation                 | A user can never read another user's rows, even through a buggy query.                                             | Forced Row-Level Security plus integration tests.                                                |
| Latency (initial targets) | Spreadsheet ingestion p95 < 10 s without LLM, < 30 s with it. Summary page p95 < 800 ms for a quarter (~500 rows). | Inngest run timings; Sentry performance traces.                                                  |
| Cost                      | Deterministic paths cost nothing. LLM spend capped per user and per platform.                                      | `llm_usage` checked before every call; Langfuse.                                                 |
| Degradation               | If every LLM provider fails, statements still load and summaries still compute; only uncategorized rows wait.      | Fallback chain covered by tests.                                                                 |

---

## 2. Architecture

One Next.js app on Vercel serves pages, receives uploads through server actions and runs the background functions. Slow work leaves the request path through Inngest. Everything that touches money lives in plain TypeScript packages testable without starting the app.

```mermaid
flowchart LR
    subgraph Browser
        UI["Upload UI<br/>React client components"]
        WK["Web Worker, one per file<br/>@xtrakto/parsers: extract (SheetJS / pdf.js),<br/>detect, minimize, preview"]
        UI -- "file bytes" --> WK -- "minimized content, preview" --> UI
    end
    subgraph Vercel["Vercel · Next.js app (Node runtime)"]
        RSC["Server Components<br/>summary, transactions, profile"]
        SA["Server Actions<br/>submit, status, corrections"]
        RH["Route handlers<br/>/api/inngest, /api/webhooks/clerk"]
        FN["Inngest functions<br/>ingest, categorize, cleanup cron"]
        RH -- runs --> FN
    end
    PG[("PostgreSQL<br/>forced RLS, pgvector")]
    IC["Inngest Cloud<br/>events, retries, schedules"]
    LLM["DeepSeek API<br/>flash, pro as fallback (Stage 8)"]
    CL["Clerk<br/>identity, sessions"]
    RS["Resend<br/>notices by email"]
    OBS["Langfuse, Sentry, PostHog<br/>scrubbed telemetry"]
    SFC["Superintendencia Financiera<br/>public usury history"]

    RSC -- pages --> UI
    UI -- "minimized content" --> SA
    Vercel -- "SQL in user context" --> PG
    SA -- "event: job and user ids" --> IC
    IC -- invoke --> RH
    FN -- "redacted text" --> LLM
    SA -- "a format's shapes" --> LLM
    FN -- "address, counts and a link" --> RS
    FN -- "a daily download, nothing sent" --> SFC
    Browser -- sign-in --> CL
    Vercel -- "no PII" --> OBS
    Browser -- "scrubbed errors, events after consent" --> OBS
```

The original file and the PDF password never leave the browser. Each file is read in its own Web Worker, at most three at a time, so the page never freezes; the worker gets the file's bytes, never its name, and the password of a PDF that has one, which lives in the page's memory only: the one that opened a PDF is tried on the others the person chose. All database access goes through `@xtrakto/db`, inside a transaction that sets `app.user_id` wherever there is a user. Clerk's middleware runs in `proxy.ts` and only redirects signed-out visitors early: every page, layout, server action and route handler checks the session itself, since server actions are called by id, not by path. The exception is the waitlist (`/waitlist` and `/waitlist/joined`) and its action, public by design: the action only adds a name and an email to a table the application can't read ([ADR 0021](adr/0021-insert-only-public-waitlist.md)). So is a notice's unsubscribe link, whose signature is its check and which can only turn off the notices its email carried ([ADR 0036](adr/0036-one-click-unsubscribe-without-a-session.md)). Clerk wraps only the layouts of the app, its welcome and sign-in, so the waitlist loads none of it. After sign-up Clerk sends the user to the welcome, three steps whose last one hands the files chosen there to the upload screen, in the browser's memory. Someone without statements at hand can explore an example instead: an invented quarter saved for a user of its own, which the data pages read while a cookie says so, read-only, since every action keeps writing for the session's user ([ADR 0030](adr/0030-a-read-only-example-through-a-user-of-its-own.md)). Production is a private beta: Clerk's production instance lets only invited people create an account, while the waitlist stays open to anyone ([ADR 0027](adr/0027-private-beta-by-invitation.md)). Before it, production served only the waitlist, which `WAITLIST_ONLY=1` still brings back: the proxy sends every other path to it without Clerk, and the server needs only the database ([ADR 0022](adr/0022-waitlist-only-deployment.md)).

| Package or app     | Responsibility                                                                                                                                          | Runs in                                      |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `apps/web`         | Routes, UI, server actions, webhooks, Inngest functions                                                                                                 | Browser and Vercel                           |
| `apps/video`       | The promo video in Remotion, with the design's tokens and invented data ([ADR 0020](adr/0020-promo-video-rendered-with-remotion.md))                    | Locally only: rendered, never deployed       |
| `@xtrakto/core`    | Domain types, Zod schemas, money, dates, categories, PII redaction, summaries, insights                                                                 | Anywhere (pure)                              |
| `@xtrakto/parsers` | Spreadsheet and PDF extraction, bank parsers and the one a format mapping makes (Stage 11), reconciliation, format detection, the usury history (12.4a) | Browser (preview) and server (authoritative) |
| `@xtrakto/db`      | Drizzle schema, migrations, RLS policies, persistence functions                                                                                         | Server only                                  |
| `@xtrakto/models`  | Exported ONNX models with manifests and golden files (Stage 14)                                                                                         | Server                                       |
| `@xtrakto/evals`   | Labeled sets, metrics and thresholds of the LLM features' evals; their runners are scripts of `apps/web`, beside the prompts                            | CI and local                                 |
| `ml/`              | Training, evaluation and export of models in Python                                                                                                     | Offline only                                 |

---

## 3. Ingestion flow

The upload request only validates and enqueues. An Inngest function claims the job, then parses, reconciles, prepares and saves the statement in one step and one database transaction, so a retry redoes it all or nothing ([ADR 0019](adr/0019-two-inngest-steps-with-ids-codes-and-counts.md)).

```mermaid
sequenceDiagram
    autonumber
    participant B as Browser
    participant W as Web Worker
    participant S as Server Action
    participant DB as PostgreSQL
    participant I as Inngest Cloud
    participant F as Ingestion function
    B->>W: file bytes (and PDF password)
    W-->>B: minimized content + preview
    B->>S: submitStatement(content, account?)
    S->>S: session · Zod · size · detect, minimize again
    S->>DB: pin the account, monthly limit, insert ingestion_job (content kept temporarily)
    S->>I: send statement/submitted with the job and user ids
    S-->>B: jobId
    I->>F: invoke step claim
    F->>DB: job processing, in user context
    I->>F: invoke step ingest
    F->>DB: lock the job and read its content (one transaction from here)
    F->>F: detect, parse, resolve the account, reconcile
    F->>F: fingerprints, HMAC references, categories by the user's rules and the table's
    F->>DB: save the statement, insert transactions ON CONFLICT DO NOTHING
    F->>DB: match hidden movements with the quarterly statement's (10.1a)
    F->>DB: delete extracted_content, status done with counts
    F->>DB: LLM categories for what no rule names, one batch a step (ADR 0033)
    F->>I: send uploads/finished with the user id
    I->>F: a minute after the upload's last file, the notice (10.4a)
    loop every 2 s until every job ends
        B->>S: getUploadStatuses(jobIds)
        S->>DB: read the jobs' status, never their content
        S-->>B: status, counts, balance check or error code
    end
```

- **Events carry IDs only**, because Inngest stores and displays event payloads: the job's and its user's, since Row-Level Security shows the job only in its user's context. The content waits in the job row and is deleted as the last step, or by a daily cron if the job never finishes. An event that can't be sent deletes its job, content included, and the action fails.
- **Two steps ([ADR 0019](adr/0019-two-inngest-steps-with-ids-codes-and-counts.md)):** `claim` marks the job as processing; `ingest` does the rest in one transaction. Steps return ids, codes and counts only, and their errors are sanitized, since Inngest keeps step outputs, results and errors. Content no parser recognizes or the parser can't read, and an export the user has to place among several accounts, fail the job at once with their code; anything else is retried 3 times, and then the job fails with `INTERNAL_ERROR`. A user's jobs run one at a time, by the function's concurrency key and a per-user lock, so each statement's coverage and versions see the ones saved before it. Once the job is done, up to 8 rounds of one batch each give the LLM's categories to what no rule names ([ADR 0033](adr/0033-llm-categories-after-ingestion-from-a-shared-cache.md)); a provider failure or a limit ends them with a code, never failing the job.
- **Notice (10.4a, [ADR 0035](adr/0035-email-through-resend.md)):** however a job ends, it waits for its notice (`notice_pending`), and the function sends `uploads/finished` with the user's id. A second function, debounced by user, runs a minute after the last of those: while a file of the user's is open it does nothing, since the last to end asks again; otherwise it takes the ended files once and emails what they brought, one part for each notice on: what they add up to; what waits for review in the upload's latest quarter where something does, as "Lo que sigue" counts it (10.4b); and how many fixed payments rose because the upload brought their highest month, among the year through today. With every part empty, no email goes. The daily cleanup's jobs ask for no notice.
- **Monthly email (10.5):** on the first of each month at 08:00 in Bogotá, a cron queues one event per person who asked for it, with their id and the month that ended; a function sends each one's email in a run of its own, one at a time, so a failure stops no one else. It reads the person's savings accounts, since a card's months are its statements' (12.3c). An account has the month through its last day when a verified quarterly statement covers it or a movements file reaches that day: the email links its summary; otherwise it says which file brings it, as the summary's notice does (10.2d), or, when an account is another bank's, its movements, without naming the bank (11.3c).
- **Monthly limit:** 10 statements per calendar month in Bogotá. Pending and processing jobs hold a slot; a finished one keeps it only if it added a movement, so a file already loaded costs nothing. The action counts and inserts under a per-user advisory lock, so two submissions can't both take the last slot.
- **Idempotency:** each transaction has a fingerprint (date, normalized description, amount, balance after, occurrence index) with a unique index per account, and each statement a hash of its content. Re-running a job or re-uploading a file inserts nothing new; an overlapping upload inserts only the movements the account doesn't have.
- **Account resolution:** the quarterly statement, the movements export's PDF, which prints the account's whole number and the holder's name, and a card's statement, by its card's (12.3a), identify the account by its last 4 digits: the user's account with them, else the only account without a number of its bank and type (an export in Excel created it), which takes the digits, else a new one; the holder's normalized name is kept on it. The movements export in Excel has no account number, so its job is pinned when submitted: to the user's only account, or to the one chosen on the upload screen, which can be the digits of an account a quarterly statement of the same upload creates. Unpinned, it goes to the only account the user has when it's processed, or to a new one without a number; with several, the job fails with `ACCOUNT_REQUIRED`.
- **Coverage ([ADR 0018](adr/0018-verified-quarterly-statement-covers-other-formats.md)):** the two formats give the same movements with different fingerprints, since only the quarterly statement prints balances. A verified quarterly statement covers its days, those after its opening balance's day through its closing balance's: a movements export's movements on them are saved hidden (`covered_by_statement_id`), in either upload order. A movement counts when no statement hides it and its statement reconciles or prints nothing to check it by (no balances, no card's sums); every reader uses that predicate.
- **Matching (10.1a):** once a statement is saved, whichever came first, the account's hidden movements without a match meet the movements of the verified quarterly statement that hides them, by day (the export dates interest on the day it was paid), text (or one the quarterly statement cut before an accented letter), amount and the bank's order among equal ones (`matchMovements`, in `@xtrakto/parsers`). A hidden movement points at the one it repeats (`matched_transaction_id`) and stays hidden; the one that counts takes its reference, which only the export carries, and the category that reference decides (the user's rule for it, or the table's rule that asks for one), keeping a "No sé" and a category the user chose for it alone; uploaded the other way, it takes what the user answered for the hidden one alone. Any upload of the account matches what waits, so files saved before 10.1a match with the next one. Two movements files of the same days share fingerprints, since the export dates each movement the same whatever the range. Movimientos shows it when read (10.1c): a movement's detail names its statement and the movements file whose movement repeats it, with how that file wrote it when it reads otherwise, and the list says how many files saved the period's movements, those that count and those hidden.
- **Versions of a period:** another version of a quarterly statement, or of a card's statement, whose Excel and PDF are two versions of its period, replaces one that doesn't reconcile; one that reconciles keeps later versions out. Movements exports have no versions.
- **Credit cards (12.3a, [ADR 0040](adr/0040-card-purchases-count-in-full-and-payments-only-move.md)):** a card's statement is checked by its bank's own sums, and keeps its figures (the limit, what's due and by when, its bank's summary) and the installments it charges, each by its purchase's fingerprint. A purchase counts in full on its day; a later statement that lists it again adds no movement, only its own installment. A movement belongs to the statement of its own period: one a later statement saved first goes to it when it arrives, so its own month's statement says whether it counts, in either upload order. A payment to the card only moves money. A card's months are its statements' cycles, each named by the month it closes in (12.3c, [ADR 0041](adr/0041-a-cards-months-are-its-statements-cycles.md)): every page with period controls reads a card's month, quarter and year through them, worked out when read from its statements' periods, and its summary's "Tu tarjeta" shows the figures of the period's latest statement that reconciles. Each purchase in installments reads the latest installment a statement that reconciles charged of it, joined by its fingerprint outside SQL, in Movimientos and its detail; the summary's "Cuotas que te faltan" lists what the latest statement still charges, whatever the period (12.3d). A payment to a card from another account meets the card's payment of the same amount, the same day or one apart, when either statement is saved, in either order (12.3e): the payment points at the card's movement and waits for no review, each detail names the other side, and Categorías leads from the payments to the cards they reached. Each statement also keeps the rate its bank prints for purchases, Bancolombia's from its rates' table and Nu's on each purchase; "Tu tarjeta" and a purchase's detail weigh it against the usury of the month the statement closes in, past it only when it reads past it however its bank rounded it (12.4b, [ADR 0043](adr/0043-a-cards-rate-against-the-usury-of-its-statements-month.md)). "Dónde se fue más" names what the card cost, interest and late interest to check; "Tu tarjeta" says how long is left to pay; and Categorías asks for the statement of a card a savings account's payments met none of (12.5a).
- **Today's balance (10.3):** movements exports print no balances, so the result of one that reaches today (its last movement is of today or yesterday), when no verified quarterly statement covers its last day and one closed before it, offers a field for the total balance the person's bank shows. The account keeps the latest one typed and its day. It's a check, never a source: worked out when read, the latest verified closing balance plus the movements that count since, through the day typed, either gives it or doesn't (`checkReportedBalance`, in `@xtrakto/core`). When it does, those days show the balances that adds up to, in Movimientos, the summary's chart and "Tu cuenta", each saying so; when it doesn't, they show none, and "Tu cuenta" says by how much and that a file may be missing. A later upload can make it add up, and once a quarterly statement closes on or after the day typed, its own balances speak for those days and the balance typed says nothing.
- **Authoritative parse:** the browser parse is only a preview; the server parses again from the same content.
- **Another bank's spreadsheet (Stage 11, [ADR 0037](adr/0037-other-banks-formats-proven-where-the-file-is.md)):** in the browser, the worker keeps a spreadsheet no parser knows whole while its format is settled: the page asks the server for the mapping saved for its header's names (`findSavedFormat`) and reads the file with it; without one, or when it doesn't read the file, the LLM proposes each column's role from the file's sample (`proposeFormatMapping`, [ADR 0038](adr/0038-the-llm-sees-a-formats-shapes-never-its-values.md)); the format agent (§7, 11.4) repairs what the balances prove and asks once more, told what failed, and the upload screen gives way to "Confirma cómo leer tu extracto" (11.3a) with the best reading: the file's first rows under the roles, what its movements add up to against its balances, and its bank, which the person chooses; "Algo está mal" leaves it out. Each role and the numbers' and dates' formats are the person's to change (11.3b): each change reads the file again in its worker (`reviewChoices`), sending nothing, and says what to change while it doesn't read the whole file, which "Confirmar y leer" waits for. When the LLM proposes nothing (the AI off, failing or a month's limit reached), the view opens with only the date the code found, for the person to choose the rest. On the server, content no parser knows is read through a format mapping: the one the person confirmed with it, which the server proves against the content's table, reading it whole and reconciling it, and saves as the person's, and as everyone's once its balances add up; else the one saved for its format, the person's before everyone's. Ingestion finds it again by the content's header. Its statements are a savings account of the mapping's bank, without a number, which the upload pins as an export's.
- **Categories ([ADR 0023](adr/0023-rules-give-a-best-guess-and-flag-what-to-review.md)):** after preparing the movements, `ingest` gives each one the category of the user's rule that holds for it, else of the first rule of the table that knows it, with that rule's id and whether the category is a best guess to review (§6, [ADR 0025](adr/0025-user-rules-come-first-and-keep-the-rules-guess.md)). A movement saved before keeps its category, since its insert does nothing; saving a user's rule gives its category to the user's movements already saved.
- **Payload size:** only the minimized rows or text items travel. The browser refuses a file whose content would pass 3.5 MB, and the action checks the same cap; it accepts bodies of up to 4 MB, under Vercel's 4.5 MB request limit.
- **Status:** the upload screen asks about its open jobs every 2 seconds, in one call, until they end; it stops after 3 failures in a row or 10 minutes without a change, until the person asks again. The jobs' ids live in the URL's fragment (`#jobs=…`), so a reload shows them again; a search param would make Next.js mount the page anew after each refresh, losing the files on screen. A job open for more than 2 minutes, by the database's clock, is shown as late. A finished job shows its result: the movements in the file, those the account already had and the new ones, and its statement's balance check (verified, doesn't reconcile, or none to verify), a card's by its bank's sums, with how many movements in dollars it doesn't count, a number the job keeps (12.3b); a failed one, what happened in plain words for its error code. What a file matched across formats is counted when read (10.1b), so it holds in either upload order: the movements its quarterly statement had, those a day apart, and the references it carried over, each counted for the later of the two files; a movements file is "Verificado por tu extracto trimestral" when verified quarterly statements cover every day of it and every movement on those days has its twin. Under the results, "Lo que sigue" counts the movements of the last file's quarter that wait for the quick review. A verified quarterly statement that opens with the verified closing balance of the account's statement ending the day it starts is chained ("Encadenado"), found when read, so the upload order doesn't matter. Beside the upload, the latest 30 files sent are listed newest first, each with its result, named by format and period. Under it, "Lo que tienes" draws each account's months, worked out when read (10.2a): verified where a verified quarterly statement covers the days, without balance where only movements files saved movements, missing otherwise, through this month and twelve at most; a card's are the months its statements close in, verified where one reconciles (12.3b); the profile's "Tus datos" draws them too, with how many files the user keeps. The summary names the months among them that ended without movements, with the file that brings them: a quarter that ended, its quarterly statement; the quarter that goes on, its movements, which the bank still gives (10.2d); a card's month, its statement (12.3c).
- **Several files at once:** each file becomes its own job, so one unreadable file doesn't hold back the rest. The upload screen sends them one at a time, so the monthly limit stops the rest, and a send that gets no answer can be retried. Overlapping ranges deduplicate through the fingerprints, and the result says how many movements the user already had.

---

## 4. Privacy boundaries

| Party                | Receives                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            | Never receives                                                                                       | Kept for                                                                                                                                                                           |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| User's browser       | Original file, PDF password, extracted content                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | —                                                                                                    | While the page is open                                                                                                                                                             |
| Next.js server       | Minimized extracted content: only what the parser reads ([ADR 0017](adr/0017-content-minimized-before-sending.md)); the waitlist's names and emails                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Original file, PDF password, address, full account or card number, an ID number, the IP a PDF prints | Not kept; minimized again and written to the job row                                                                                                                               |
| PostgreSQL           | Temporary minimized content, with raw references until the job ends; parsed transactions; normalized holder name; a card statement's figures (limit, what's due, its bank's summary, its rate for purchases) and the installments it charges (12.3a, 12.4b); the latest balance the person typed, with its day; HMACs of references and their last 4 digits; the LLM's answers by redacted text, linked to no one; format mappings (a header's names, each column's role and a bank), the person's or, once their balances prove them, everyone's; each month's usury rate, as the Superintendencia Financiera publishes it (12.4a) | Full account numbers, addresses, PDF password; raw references outside the temporary job row          | Content: until the job ends (24 h max). Transactions and a person's mappings: until the user deletes them. LLM answers, shared mappings and usury rates: no end, with no user's id |
| PostgreSQL, waitlist | The name, normalized email, consent version and consent time of each person who joins; the application may only add them ([ADR 0021](adr/0021-insert-only-public-waitlist.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Any link to an account                                                                               | Until the launch notice is sent, or until the person asks (hola@xtrakto.site)                                                                                                      |
| Inngest Cloud        | Event names and IDs, and the calendar month a monthly email is about; step outputs and run results with statuses, error codes and counts; sanitized errors                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Any financial content                                                                                | Inngest run history                                                                                                                                                                |
| DeepSeek (China)     | Each distinct bank text no rule names, redacted with the user's holder names, with its direction ([ADR 0033](adr/0033-llm-categories-after-ingestion-from-a-shared-cache.md)); for another bank's spreadsheet (Stage 11), its header's names, redacted, and the shapes of up to 10 of its rows, never a value ([ADR 0038](adr/0038-the-llm-sees-a-formats-shapes-never-its-values.md)), and, asked once more, the roles it gave and what failed, in codes ([ADR 0039](adr/0039-the-format-agents-loop-in-the-browser.md))                                                                                                           | Amounts, dates, references, the account; names, phone numbers, ID and account numbers                | No stated retention; it may train on them ([ADR 0031](adr/0031-deepseek-api-for-llm-calls.md))                                                                                     |
| Clerk                | Email, name, sign-in data                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Financial data                                                                                       | Until the account is deleted                                                                                                                                                       |
| Resend               | The person's address and each notice's words: how many files and movements, how many groups wait for review and how many fixed payments rose, the month a monthly email is about, and its links ([ADR 0035](adr/0035-email-through-resend.md))                                                                                                                                                                                                                                                                                                                                                                                      | Amounts, the bank's texts, names, account digits, file names                                         | Resend's retention                                                                                                                                                                 |
| Sentry               | Errors and a tenth of the traces, through an allowlist ([ADR 0028](adr/0028-errors-reach-sentry-through-an-allowlist.md))                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | Request bodies, action arguments, cookies, queries, IPs, descriptions, amounts                       | Sentry retention                                                                                                                                                                   |
| PostHog              | Only after the person's consent: the app's events with format ids, count buckets and error codes, a random id and the browser ([ADR 0029](adr/0029-analytics-after-consent-through-an-allowlist.md))                                                                                                                                                                                                                                                                                                                                                                                                                                | Descriptions, amounts, names, URLs, IPs, the city                                                    | PostHog retention                                                                                                                                                                  |
| Langfuse             | Per LLM call, through an allowlist: the prompt's name and version, and each attempt's model, outcome, tokens, cost and times ([ADR 0032](adr/0032-llm-calls-reach-langfuse-through-an-allowlist.md))                                                                                                                                                                                                                                                                                                                                                                                                                                | A prompt, its input or an answer; anyone's id                                                        | Its free plan shows 30 days and deletes nothing                                                                                                                                    |

**Why HMAC and not a plain hash:** Colombian mobile numbers have 10 digits and start with 3, so a plain SHA-256 can be reversed by trying every number. References are hashed with HMAC-SHA-256 and a secret key, which still allows grouping transfers to the same person. Their last 4 digits are kept too, so the user can recognize their own Nequi ("ref ••• 1270"); 4 digits can't rebuild the number.

**Long numbers in descriptions:** a description can carry an account or phone number (`INTERES INV VIRT 27608017525`). Parsers hide all but the last four digits of every run of six or more, keeping the text's length (`INTERES INV VIRT *******7525`), so full numbers never reach the database ([ADR 0012](adr/0012-long-numbers-masked-when-parsed.md)). The browser already masks them when it minimizes the content, before sending it ([ADR 0017](adr/0017-content-minimized-before-sending.md)).

**Errors:** a database error's message lists its query's parameters, which can hold a statement's content, and Next.js logs whatever an action throws. So the server throws errors that name only what failed (the error's class, a SQLSTATE or system code, a constraint) before any log sees them. In development, Next.js also logs every action with its arguments (a statement's content, a waitlist email): `next.config.ts` turns that off. Errors from the browser and the server, and a tenth of the requests' traces, reach Sentry through an allowlist: Sentry 11 collects everything by default, so `dataCollection` turns each category off, and the SDK's hooks keep an error's class, masked message and stack, the page's path and the runtime, never a request's body, cookies, query or the user ([ADR 0028](adr/0028-errors-reach-sentry-through-an-allowlist.md)).

**Analytics:** the app asks once per browser whether it may measure how it's used, and keeps the answer there, versioned; the profile (`/profile`) changes it. Only with a yes does the browser download PostHog and send the app's own events: nothing captured automatically, nobody identified, and an allowlist keeps each event's properties and what PostHog needs to receive it, never a URL or the person's city. Withdrawing deletes the id PostHog kept ([ADR 0029](adr/0029-analytics-after-consent-through-an-allowlist.md)).

---

## 5. Data model

Amounts are `bigint` in minor units. Transaction dates are `date`; real instants are `timestamptz`. Every table has forced RLS: the eight with a user's data on `user_id`, `users` so that a user can delete only their own row, which takes all their data with it through the cascades ([ADR 0016](adr/0016-users-delete-only-their-own-row.md)), `waitlist_entries`, which the application may only add to ([ADR 0021](adr/0021-insert-only-public-waitlist.md)), `llm_category_answers` and `format_mappings`, which any user's context may read and add to, and none change, and `usury_rates`, which any user's context may only read ([ADR 0042](adr/0042-usury-rates-from-the-superintendencias-history.md)).

```mermaid
erDiagram
    USERS ||--o{ ACCOUNTS : owns
    USERS ||--o{ INGESTION_JOBS : submits
    USERS ||--o{ USER_CATEGORY_RULES : defines
    USERS ||--o{ LLM_USAGE : spends
    USERS ||--o| NOTICE_PREFERENCES : chooses
    USERS ||--o{ USER_FORMAT_MAPPINGS : confirms
    ACCOUNTS ||--o{ STATEMENTS : has
    ACCOUNTS ||--o{ TRANSACTIONS : records
    STATEMENTS ||--o{ TRANSACTIONS : contains
    STATEMENTS ||--o{ INGESTION_JOBS : "saved by"
    USERS {
        uuid id PK
        text clerk_user_id UK
        timestamptz created_at
    }
    ACCOUNTS {
        uuid id PK
        uuid user_id FK
        text bank_id
        text account_type
        text last4
        text currency
        text holder_name_normalized
        bigint reported_balance_minor
        date reported_balance_on
    }
    STATEMENTS {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
        text format_id
        date period_from
        date period_to
        bigint opening_balance_minor
        bigint closing_balance_minor
        boolean balance_verified
        jsonb card "a card's figures and installments"
        bigint balance_difference_minor
        int_array balance_break_positions
        text content_hash "unique per account"
    }
    TRANSACTIONS {
        uuid id PK
        uuid user_id FK
        uuid account_id FK
        uuid statement_id FK
        date date
        bigint amount_minor
        bigint balance_after_minor
        text description_raw
        text description_normalized
        text reference_hash
        text reference_last4
        uuid covered_by_statement_id FK
        uuid matched_transaction_id FK
        uuid paid_card_movement_id FK
        text category_id
        text category_source
        text category_rule_id
        text llm_category_id
        text llm_title
        boolean pending_review
        text fingerprint "unique per account"
        int occurrence_index
        int position
    }
    INGESTION_JOBS {
        uuid id PK
        uuid user_id FK
        uuid statement_id FK
        text status
        text error_code
        jsonb extracted_content "temporary"
        jsonb stats "counts only"
        boolean notice_pending
    }
    NOTICE_PREFERENCES {
        uuid user_id PK
        boolean upload_ready
        boolean review_waiting
        boolean fixed_payment_rose
        boolean monthly_summary
    }
    USER_CATEGORY_RULES {
        uuid id PK
        uuid user_id FK
        text description_folded
        text direction
        text reference_hash
        text reference_last4
        text category_id
    }
    LLM_USAGE {
        uuid id PK
        uuid user_id FK
        text prompt_name
        int prompt_version
        text model
        text outcome
        int input_tokens
        int output_tokens
        bigint cost_micro_usd
    }
    LLM_CATEGORY_ANSWERS {
        uuid id PK
        text prompt_name
        int prompt_version
        text redacted_text
        text direction
        text category_id
        text title
        float confidence
        text model
    }
    WAITLIST_ENTRIES {
        uuid id PK
        text name
        text email UK
        timestamptz consent_accepted_at
        text consent_version
    }
    FORMAT_MAPPINGS {
        uuid id PK
        text fingerprint UK
        jsonb mapping
    }
    USER_FORMAT_MAPPINGS {
        uuid id PK
        uuid user_id FK
        text fingerprint
        jsonb mapping
    }
    USURY_RATES {
        date month PK
        int rate_ea_ppm
        text source
    }
```

Foreign keys skip Row-Level Security, so they also carry `user_id`: a statement references its account by `(account_id, user_id)`, and a movement references its statement by `(statement_id, account_id, user_id)`. A row can't land on another user's account or on a statement of another account, and the statement that hides a movement (`covered_by_statement_id`) is of its account too, with no action on delete, checked when the transaction ends: a statement that hides movements can't be deleted without them, and a user's deletion removes both whatever order its cascades take. The movement a hidden one repeats (`matched_transaction_id`, 10.1a) is one of the statement that hides it, by a key on `(matched_transaction_id, covered_by_statement_id, account_id, user_id)`, deferred the same way, and a unique index lets one hidden movement at most repeat each. A statement is identified by its `content_hash`: the same file saved twice matches, while a corrected statement for the same period doesn't; a partial unique index keeps one version of each period with balances or a card's figures, and another keeps one account without a number per bank and type. A statement that doesn't reconcile keeps its closing difference and the positions where its chain of balances breaks. A card's statement keeps its figures and the installments it charges, each by its purchase's fingerprint, as JSON that core's `preparedCardSchema` reads back; no other statement has it (12.3a, [ADR 0040](adr/0040-card-purchases-count-in-full-and-payments-only-move.md)). A movement keeps the table's rule that matched it (`category_rule_id`, a stable id) and the LLM's answer for its text (`llm_category_id`), with its title in plain words when it had one (`llm_title`), also when the user decides, and whether its category is a best guess to review (`pending_review`); CHECK constraints allow a rule's id only with a category a rule, the user or the LLM gave, the LLM's category only as the answer the movement keeps, its title only with that answer, and a review only with a rule's guess ([ADR 0023](adr/0023-rules-give-a-best-guess-and-flag-what-to-review.md), [ADR 0025](adr/0025-user-rules-come-first-and-keep-the-rules-guess.md)). A payment to a card points at the card's movement that received it (`paid_card_movement_id`, 12.3e), by a key on `(paid_card_movement_id, user_id)` that only empties the link when the card's movement goes, as another version of its statement replaces it; a unique index lets one payment at most point at each. A user's notices have a row only once they change one, and never an address, which comes from Clerk when an email goes (10.4a). An account keeps the latest balance the person typed with its day, both or neither by a CHECK (10.3). A user's rule is a bank text, folded, with the direction of its money, or a reference's HMAC with its last 4 digits, never both; a unique index keeps one per text and direction and one per reference, and the bank's `0` never makes one. Its kind is its category's, never stored apart ([ADR 0024](adr/0024-kind-comes-from-the-category.md)). `position` keeps the bank's order within a day; `occurrence_index` tells apart identical movements in one statement and is part of the fingerprint. The application connects as `xtrakto_app`, which owns no table and can't bypass RLS; `withUserContext` sets `app.user_id` for one transaction ([ADR 0014](adr/0014-forced-rls-with-transaction-local-user.md)). Four functions are the exceptions, each `SECURITY DEFINER`, with a fixed `search_path`, and run only by the application: the daily cleanup of ingestion jobs, which has no user, calls `expire_stale_ingestion_jobs()`; the platform's LLM budget reads every user's spend of the calendar month in Bogotá through `llm_platform_cost_this_month()`, a sum only; the monthly email's cron reads who asked for it through `users_with_monthly_summary()`, ids only; and the usury rates' cron adds the months it read through `save_usury_rates(rates)`, the only one with a parameter, which can only add rows of public figures the table's checks hold ([ADR 0042](adr/0042-usury-rates-from-the-superintendencias-history.md)). Each attempt of a call to an LLM's model is a row of `llm_usage`, with its prompt and version, model, outcome, tokens and cost in millionths of a dollar, never its content; it is only added and read, and it goes with its user. The LLM's answers (`llm_category_answers`) are shared by every user and linked to none: a prompt's version, a bank's text as the LLM read it, redacted, and its direction, with the category, the title in plain words (none when it didn't read as one), the confidence and the model that answered; answers under the confidence threshold stay too, so their texts aren't asked again. A format mapping (Stage 11) is the JSON `formatMappingSchema` reads back, by its header's SHA-256: a person's in `user_format_mappings`, one per format, which their next confirmation replaces; everyone's in `format_mappings`, linked to no one, once its balances proved it, the first of each format ([ADR 0037](adr/0037-other-banks-formats-proven-where-the-file-is.md)). CHECK constraints keep amounts within JavaScript's safe integers and require a finished ingestion job to hold no content: a failed one says why, and a done one names the statement it saved, or the one that already held its movements.

One user isn't a person: the example's, with a reserved id that isn't Clerk's, holds an invented quarter that anyone signed in can see and no one can change ([ADR 0030](adr/0030-a-read-only-example-through-a-user-of-its-own.md)).

Each month's usury rate for consumer and ordinary credit, where credit cards fall, is a row of `usury_rates` (12.4a): the month's first day, the effective annual rate in parts per million and where it was read, linked to no one. A cron reads the Superintendencia Financiera's history every day at 06:00 in Bogotá and adds the months the table doesn't have: every month since April 2007 on its first run, then each new one once it's certified, before it starts. It never changes a month ([ADR 0042](adr/0042-usury-rates-from-the-superintendencias-history.md)).

Stage 15 adds document chunks with embeddings in pgvector.

---

## 6. Categorization

Each transaction falls through the chain until one stage is confident. The LLM only sees what nothing cheaper could classify. No stage computes amounts.

```mermaid
flowchart LR
    T["Transaction"] --> U["User rules<br/>from corrections · Stage 6"]
    U -- miss --> G["Global rules<br/>known patterns · Stage 6"]
    G -- miss --> M["ML model<br/>ONNX, confidence ≥ τ · Stage 14"]
    M -- miss --> L["LLM fallback<br/>redacted, cached · Stage 8"]
    L -- miss --> A["Best guess, marked for review<br/>asked by group in the quick review"]
    U -- hit --> C["category_id + category_source<br/>user · rule · model · llm"]
    G -- hit --> C
    M -- hit --> C
    L -- hit --> C
    A -- "user answers" --> C
    C --> K["kind: spending · income · internal"]
```

- The category's `kind` drives the headline numbers. Credit card payments, investments and own-account transfers are `internal`: they leave the account but are not spending. Internal goes both ways: money that comes back from the user's own Nequi or name is not income either.
- The global rules are an ordered table in `@xtrakto/core` (`CATEGORIZATION_RULES`, from ROADMAP Appendix B): each one matches the description's words, folded (no case, accents or extra spaces) and never inside a word, and says which way the money goes, so `ABONO INTERESES AHORROS` is interest only when money comes in. The first rule that matches wins, and each carries the reason the movement's detail shows. They read Colombia's banking words, not Bancolombia's layout, so they hold for another bank's statements too ([ADR 0037](adr/0037-other-banks-formats-proven-where-the-file-is.md)).
- Own-account transfers are detected by the holder's normalized name, which a quarterly statement prints and the account keeps for its exports, and by the Nequi numbers the user marked as theirs, in the quick review or a movement's detail (6.3d, 6.3h); any other text becomes theirs by the user's rule for it. `TRANSF A`, `TRANSF DE` and `PAGO LLAVE` name the holder when their words are the holder's, in order, starting with the first name: whole words from the first name to a surname count as moved; a name the bank cut, inside a word or before any surname as it usually does, counts as moved and waits for review. A sibling with the same surnames has another first name.
- A purchase or a payment no merchant rule knows is "Otros", real spending, until a later stage or the user names it; only money in that no rule knows stays without a category, and without a kind.
- A card's account has rules of its own, which hold nowhere else (12.3a, [ADR 0040](adr/0040-card-purchases-count-in-full-and-payments-only-move.md)): interest, late interest, the card's fee and conversion charges are "Costos del banco", an advance is cash, a refund is income, and a payment to the card and a balance transfer only move money. A card writes a purchase as its merchant's name, without the "COMPRA EN" of a savings account, so there the rules for purchases read the whole text.
- Some movements can't be classified alone: Bre-B _llave_ payments, PSE payments to banks, fintechs, lenders and investment platforms, transfers to the truncated holder name, money in from Nequi, Nequi sends that name their number (only movements exports carry it), cash deposits at a _corresponsal_, the bank's `0`. They keep a best guess marked for review, which follows design v8: money in from the user's Nequi or name, a deposit at a _corresponsal_ and a key payment to a savings platform count as moved until the user answers. The quick review (`/review`) asks about an account's quarter by group, the guess first; each answer saves a user rule per text, except for the bank's `0`, which gets its category movement by movement, and "No sé" keeps the guess and takes the movements out of the review. The Nequi sends are asked number by number: each number's rule makes it the user's (moved) or someone else's ([ADR 0026](adr/0026-nequi-numbers-and-reference-rules-by-direction.md)). An answered group stays on the review, closed, saying what its movements count as now: they keep the rule that guessed them, so the review finds them again. "Cambiar" answers it again, and the summary shows a banner while groups wait. Beside the groups, "Lo que está en juego" weighs each open one: what another answer would make the quarter's real spending or income, from the same totals by kind as Movimientos.
- The channel shown on each movement (PSE, Llave Bre-B, QR, Nequi, cajero…) comes from the description's prefix; it is not a category.
- Each rule also says what its movements are in plain words, the title Movimientos shows over the bank's text ("Envío por Nequi", "Pago de energía" where the rule's words name what was paid); a movement whose category isn't its rule's, the user's or the LLM's, takes its category's title (8.6a). Titles are worked out when read, from the rule's id and the category the movement keeps. A movement the LLM categorized reads the LLM's title instead, while its category is the LLM's answer (8.6b): the LLM names each text it categorizes in plain words ("Compra en una droguería"), and a title too long, in Title Case, or with a digit or a placeholder is dropped, keeping the category. The summary's "Tu extracto, traducido" (8.6c) shows a period's main lines with those titles, one per bank text, way and category, each with a sentence of the code's: the guess to confirm, a fixed payment's days, what money that moved is, or what its text adds up to. A fixed payment is named for what it pays (8.6d): a home service by the utility rules' words ("Energía", "Gas"), the LLM's title of a payment no rule names, or its category's ("Cuotas de tu crédito"), else who was paid as the bank wrote it; a category's movements read their titles too, while its places keep the bank's names but a home service's.
- The LLM (8.5b, [ADR 0033](adr/0033-llm-categories-after-ingestion-from-a-shared-cache.md)) categorizes, after an upload, what no rule names and the payments at a merchant the table doesn't know: each distinct text once, redacted with the user's holder names, with its direction, answered from the shared cache when another upload asked before. It chooses among real spending's categories for money going out and income's for money coming in, never "moved"; an answer from a confidence of 0.7 goes to every movement with its text, and the movement's detail says the AI gave it, from the bank's text. It never touches a guess to review, the user's category or a hidden movement.
- The user's rules come first ([ADR 0025](adr/0025-user-rules-come-first-and-keep-the-rules-guess.md)): a bank text, folded, for money going one way, or a reference, which names one person or account and holds the ways its category allows: money that only moves both ways, a payment to someone going out, an income coming in ([ADR 0026](adr/0026-nequi-numbers-and-reference-rules-by-direction.md)). The user's category is never a guess, and the movement keeps the table's rule that matched, so the quick review still knows what it guessed, and the LLM's answer, so undoing the user's rule gives it back (8.5a). Saving a rule gives its category to the user's movements already saved, in every statement; a text's rule leaves those a reference's rule holds, which comes first.
- A movement's detail in Movimientos corrects its kind and category, those its money's direction allows: for that movement, the user's category, or for every movement with its text, a rule (6.3g). There the user also makes a Nequi number theirs, and undoes the rule for its number or its text: the movements it held take what the user's other rules say, else the LLM's answer or the table's rule each one kept (6.3h, 8.5a). The profile lists the rules that make something the user's (a Nequi number, a card, an investment, a transfer between their accounts) and undoes one the same way, by its id and only the user's (7.7c). User corrections are the labeled data for the ML model (Stage 14).

---

## 7. Agents

### Format agent for unknown formats (Stage 11)

Known formats never touch the LLM. For a new bank's spreadsheet, the agent settles how to read it before the person confirms it once, so the next file of its format is parsed deterministically. It runs in the browser, beside the Web Worker that holds the file, as a pure transition function (`nextStep`, `features/format-mappings`) that the upload screen drives (`use-file-readers`): each step is a command the page carries out, in the worker or through a server action, and its answer is the next event ([ADR 0039](adr/0039-the-format-agents-loop-in-the-browser.md)).

```mermaid
flowchart LR
    A["File no parser knows<br/>kept in its worker"] --> L{"Mapping saved<br/>for its header?"}
    L -- "yes, reads it" --> F["Read with it<br/>no confirmation"]
    L -- "no, or it doesn't read" --> M["LLM proposes roles<br/>names + shapes of 10 rows"]
    M --> R["Read in the worker"]
    R --> V{"Balances chain?"}
    V -- "yes" --> C["Person confirms<br/>the best reading"]
    V -- "they break, or there are none" --> X["Code repairs:<br/>in and out swapped,<br/>a direction or a balance left out"]
    X --> W{"A repair chains?"}
    W -- "yes, or none to check" --> C
    W -- "no" --> T{"Second proposal?"}
    R -- "doesn't read the file" --> T
    T -- "not yet" --> P["deepseek-v4-pro alone<br/>told what failed, in codes"]
    P --> R
    T -- "done" --> C
```

- **The LLM names roles, the code reads formats:** each column's role from the header's names and the shapes of the table's first rows ("99/99/9999", "-99.999,99"), never a value, through `proposeFormatMapping`; the worker reads the dates', numbers' and directions' formats from the cells and makes the mapping (`mappingFromRoles`, [ADR 0038](adr/0038-the-llm-sees-a-formats-shapes-never-its-values.md)).
- **The balances prove a repair:** money in and out the other way round; for an amount read as signed, a column left out whose words say each movement's way; or, for a reading without a balance, a column left out read as it (11.5) (`repairChoices`, `@xtrakto/parsers`). A file without balances gets none, since nothing proves it.
- **A second proposal knows what failed:** `deepseek-v4-pro` alone gets the same sample, the roles it was given and what failed, in codes: a column by its number and why it doesn't read, no movement, or the share of movements whose balance doesn't follow (`propose-mapping-retry` v1). The person's month pays for both calls.
- **The person has the last word:** the reading that verifies, else the latest that reads the whole file, else the one that reads furthest down it, opens "Confirma cómo leer tu extracto" (11.3a), which the person corrects (11.3b) and confirms; the server proves it again by reconciling before saving it ([ADR 0037](adr/0037-other-banks-formats-proven-where-the-file-is.md)).
- **Its eval runs the whole loop (11.5):** a script drives `nextStep` over 11.2a's 48 invented formats and 5 whose names mislead, which only their balances settle, with the same proposal, readings and repairs as the upload screen, and counts the files read right after each step and those left to the person; it fails under its thresholds.

Reconciliation is the agent's ground truth. Saved mappings hold column roles and formats, never user data.

### Chat agent (Stage 13)

- Typed tools only: `getTransactions`, `getSpendingByCategory`, `getRecurring`, `getSummary`, `findTransactions`. No model-generated SQL.
- The user id comes from the session inside each tool, never from the model's arguments.
- Transaction descriptions are untrusted data in the prompt; answers cite the transactions used.
- Questions the tools can't answer can run in a Pyodide sandbox in the browser.

---

## 8. ML lifecycle

Python never serves users. Only a model that beats the rule-based baseline is exported; production runs the ONNX file from Node, and a parity test in CI guarantees both languages predict the same.

```mermaid
flowchart LR
    subgraph OFF["Offline · ml/ · Python"]
        D["Anonymized labeled export"] --> S["Split by statement"]
        S --> T["TF-IDF + logistic regression<br/>tracked in MLflow"]
        T --> E{"Beats baseline<br/>and threshold?"}
    end
    E -- "no" --> N["Stop: nothing exported"]
    E -- "yes" --> O["ONNX + manifest + golden file<br/>packages/models"]
    subgraph ON["Online · TypeScript"]
        P["Parity test in CI"] --> R["onnxruntime-node<br/>in the ingestion function"]
    end
    O --> P
```

Splitting by statement, not by row, keeps near-identical movements of one statement out of both train and test.

---

## 9. Infrastructure

|                 | Local                                    | Preview (per PR)           | Production                                                              |
| --------------- | ---------------------------------------- | -------------------------- | ----------------------------------------------------------------------- |
| App             | `pnpm dev`                               | Vercel preview deployment  | Vercel production · xtrakto.site; private beta by invitation (ADR 0027) |
| Database        | Docker Compose: PostgreSQL 18 + pgvector | Neon branch                | Neon (AWS us-east-1), `main` branch                                     |
| Auth            | Clerk development instance               | Clerk development instance | Clerk production instance on xtrakto.site; sign-up by invitation only   |
| Background jobs | Inngest Dev Server in Docker Compose     | Inngest branch environment | Inngest production                                                      |
| Migrations      | `pnpm db:migrate`                        | Applied to the branch      | CI job on `main` with the owner role                                    |
| Secrets         | `.env.local`                             | Vercel preview variables   | Vercel production variables; migration URL as a GitHub secret           |
| DNS and email   | —                                        | —                          | DNS at Hostinger; Resend on `mail.xtrakto.site` with SPF, DKIM, DMARC   |

```mermaid
flowchart LR
    PR["Pull request"] --> CI["GitHub Actions<br/>check-types · lint · test · format · build<br/>PostgreSQL in Docker for tests"]
    CI --> PV["Vercel preview<br/>+ Neon branch"]
    PV --> M["Merge to main"]
    M --> MG["Migrations job<br/>owner role"]
    M --> PROD["Vercel production<br/>xtrakto.site"]
```

Vercel deploys `main` while the migrations job runs, so migrations must stay backward compatible: expand the schema, deploy, then remove what old code used.

A pull request that changes a prompt, `lib/ai`, an eval's set or the format agent's loop also runs the LLM evals against DeepSeek, with the project's key as a GitHub secret: only the sets' invented texts go, the report holds figures only, and a model or the agent's loop under a threshold fails it (8.4, 11.5).

---

## 10. Failure modes

| Failure                          | Detected by                          | Behavior                                                                                                                                                                            |
| -------------------------------- | ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unknown format                   | No parser matches                    | A spreadsheet with a table reads with its saved mapping, or the LLM proposes one the person corrects and confirms (11.3a, 11.3b). Without a table, or a PDF: clear message.         |
| A proposal that doesn't add up   | The worker's reading                 | The code tries the repairs the balances prove, then `deepseek-v4-pro` proposes once more told what failed; the person confirms the best reading (11.4).                             |
| No proposal for a new format     | lib/ai's error                       | The AI off, failing or a month's limit reached: the view opens with only the date the code found, and the person chooses the rest (11.3b); a session that ended leaves it unread.   |
| Balances don't add up            | `reconcile()` issues                 | Saved with `balance_verified = false`, so the user can see the affected rows ("Ver dónde no cuadra"); its numbers stay out of every summary until it reconciles.                    |
| Same days in two formats         | A verified quarterly's days          | The movements export's movements on them are saved hidden, in either order (ADR 0018), and matched with the quarterly's, which take their references (10.1a); nothing counts twice. |
| Another version of a period      | One version per period, by index     | Replaces a version that doesn't reconcile; stays out when one does.                                                                                                                 |
| Duplicate upload                 | Fingerprint conflict                 | Nothing new inserted; the user is told it was already loaded.                                                                                                                       |
| Step fails mid-job               | Inngest error                        | The step's transaction rolls back and Inngest retries it, up to 3 times; writes are idempotent. Then the job fails with `INTERNAL_ERROR` and its content is deleted.                |
| Content unreadable on the server | Server parse, account resolution     | The job fails at once with `UNKNOWN_FORMAT`, `PARSE_FAILED` or `ACCOUNT_REQUIRED` and its content is deleted; it holds no slot of the monthly limit.                                |
| LLM timeout or invalid output    | Timeout or Zod validation            | One retry on the fallback model; then the round ends with a code, and the movements keep the rules' category and wait for the next upload (ADR 0033).                               |
| Cost limit reached               | `llm_usage` check before the call    | The round ends before the call; the profile's plan says the movements wait until the month renews.                                                                                  |
| Job never finishes               | Daily cleanup at 03:00 in Bogotá     | After 24 hours pending or processing, the job fails with `CONTENT_EXPIRED` and its content is deleted; it frees its slot.                                                           |
| Payload too large                | Size checks in browser and action    | Rejected with a message; the server enforces the same bounds.                                                                                                                       |
| Event not sent                   | `inngest.send` throws                | The job is deleted with its content and the action fails, so nothing waits for an event that never came.                                                                            |
| Email not sent                   | Resend's answer                      | What may pass is retried, up to 3 times, with an idempotency key; anything else ends with a code. The notice isn't sent again.                                                      |
| Usury history unreadable         | The daily cron's download or reading | Inngest retries it 3 times, then Sentry gets an error; the months saved stay, and the next day's run tries again. A month that started without its rate sends a warning.            |
| Account deleted in Clerk         | `user.deleted` webhook               | All the user's rows are deleted; repeated deliveries delete nothing more.                                                                                                           |

---

## 11. Scaling path

| Load                  | What changes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Private beta          | One database. One ingestion job per user at a time. Summaries computed in TypeScript from a period's transactions, a whole year's too since 10.2c, its fixed payments from the year that ends with its last month with movements. The movements list reads a period's movements, a whole year's on Movimientos and Categorías since 10.2b, and shows 30 lines at a time, a month's daily interest in one; SQL adds up a period's kind totals by category, which the quick review weighs its groups against too, and TypeScript maps the categories to kinds. |
| Thousands of users    | Aggregates move to SQL with monthly rollups per account. Connection pooling tuned.                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Hundreds of thousands | Partition `transactions` by user or month. Read replica for dashboards. Model inference in a dedicated service if needed.                                                                                                                                                                                                                                                                                                                                                                                                                                    |

---

## 12. Key decisions

| Decision                                                                                | Why                                                                                                                               | Alternative considered                                                            | ADR                                                                                                   |
| --------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| TypeScript backend in Next.js                                                           | One language and one deployment; types shared from UI to database.                                                                | Python API with FastAPI                                                           | [0002](adr/0002-typescript-backend-python-for-ml.md)                                                  |
| PostgreSQL with Drizzle                                                                 | Tabular, analytical data; RLS; pgvector.                                                                                          | Convex                                                                            | [0003](adr/0003-postgresql-with-drizzle.md)                                                           |
| Neon, through `pg` and a pool                                                           | Serverless; a branch per preview; only the database is needed.                                                                    | Supabase; Neon's HTTP driver (no interactive transactions)                        | [0013](adr/0013-neon-for-postgresql.md)                                                               |
| Inngest for background work                                                             | Long, retryable, step-based jobs on serverless hosting.                                                                           | pg-boss (needs an always-on worker)                                               | [0005](adr/0005-inngest-for-background-work.md)                                                       |
| Files read in the browser                                                               | Original file and PDF password never leave the device; no file storage.                                                           | Upload to object storage and parse on the server                                  | [0008](adr/0008-files-read-in-the-browser.md)                                                         |
| Content minimized before sending                                                        | Only what the parser reads leaves the browser; references are the only identifiers, until the job ends.                           | Send the whole content and document it                                            | [0017](adr/0017-content-minimized-before-sending.md)                                                  |
| A verified quarterly covers other formats                                               | The same movements in two formats count once, in either order; matched (10.1a), the quarterly's takes the export's reference.     | Match movements now; delete the export's movements                                | [0018](adr/0018-verified-quarterly-statement-covers-other-formats.md)                                 |
| SheetJS for spreadsheets                                                                | Reads XLSX, XLS and CSV in the browser and Node; date cells stay serials.                                                         | ExcelJS (turns dates into `Date` objects)                                         | [0011](adr/0011-sheetjs-for-spreadsheet-extraction.md)                                                |
| pdf.js for PDFs, in the extraction worker                                               | One engine for the browser and the tests; each text with its position, to rebuild a statement's rows; loaded only for a PDF.      | pdf.js's own worker; wrappers such as `pdf-parse`; reading on the server          | [0034](adr/0034-pdf-text-read-with-pdfjs-in-the-extraction-worker.md)                                 |
| Two Inngest steps with ids, codes and counts                                            | Inngest keeps step outputs and errors; one transaction saves a statement all or nothing.                                          | One step per stage                                                                | [0019](adr/0019-two-inngest-steps-with-ids-codes-and-counts.md)                                       |
| Events carry IDs only                                                                   | Event payloads are stored and shown by the queue provider.                                                                        | Content in the event                                                              | [0005](adr/0005-inngest-for-background-work.md)                                                       |
| Insert-only public waitlist                                                             | The list can't leak through the app, and every email gets the same answer.                                                        | A form service; a conflict target with a read policy                              | [0021](adr/0021-insert-only-public-waitlist.md)                                                       |
| A waitlist-only deployment                                                              | The waitlist goes public before the app, without Clerk or Inngest in production.                                                  | The whole app with production services; a static site                             | [0022](adr/0022-waitlist-only-deployment.md)                                                          |
| A private beta by invitation                                                            | Real statements only from invited people until the privacy page, monitoring and legal review.                                     | Open sign-up; Clerk's waitlist mode                                               | [0027](adr/0027-private-beta-by-invitation.md)                                                        |
| Errors reach Sentry through an allowlist                                                | Sentry 11 collects everything by default; what a later version adds stays out until it has a reason.                              | Sentry's server-side scrubbing; a blocklist                                       | [0028](adr/0028-errors-reach-sentry-through-an-allowlist.md)                                          |
| Analytics only after consent, from the browser, through an allowlist                    | Nothing loads or goes without a yes; withdrawing is as easy and forgets the browser.                                              | Events from the server; cookieless mode; consent in the account                   | [0029](adr/0029-analytics-after-consent-through-an-allowlist.md)                                      |
| A read-only example through a user of its own                                           | Every screen with sample data, never mixed with the person's and never written to.                                                | One more account of the person's; a shared Clerk account                          | [0030](adr/0030-a-read-only-example-through-a-user-of-its-own.md)                                     |
| Promo video in Remotion                                                                 | The screens it shows don't exist yet; drawn from the design and versioned with it.                                                | Screen recording; AI-generated video                                              | [0020](adr/0020-promo-video-rendered-with-remotion.md)                                                |
| Deterministic first, LLM as fallback                                                    | Exact, free and testable for known formats.                                                                                       | LLM extraction for everything                                                     | [0009](adr/0009-deterministic-parsing-first.md)                                                       |
| DeepSeek's own API for LLM calls                                                        | A personal, free project with the owner's credits; one account, a second model as fallback.                                       | Claude Haiku 5.5 or GPT-6 Luna, direct or through AI Gateway                      | [0031](adr/0031-deepseek-api-for-llm-calls.md)                                                        |
| LLM calls reach Langfuse through an allowlist                                           | Every attribute that leaves is written by hand; no OpenTelemetry beside Sentry's.                                                 | Langfuse's SDK on a tracer of its own; the AI SDK's telemetry                     | [0032](adr/0032-llm-calls-reach-langfuse-through-an-allowlist.md)                                     |
| LLM categories after ingestion, from a shared cache                                     | Uploads never wait on DeepSeek; a text any user's upload asked about costs nothing again.                                         | Inside `ingest`'s transaction; a function of its own; a cache per user            | [0033](adr/0033-llm-categories-after-ingestion-from-a-shared-cache.md)                                |
| Email through Resend, with counts and links only                                        | Managed sending on a subdomain of its own; a mailbox outlives the account, so an email holds nothing financial.                   | Amazon SES; Postmark; the root domain                                             | [0035](adr/0035-email-through-resend.md)                                                              |
| One-click unsubscribe without a session                                                 | A provider's button has no cookies; a signed link can only turn its notice off.                                                   | Signing in first; a stored token; changing it on GET                              | [0036](adr/0036-one-click-unsubscribe-without-a-session.md)                                           |
| Another bank's formats proven where the file is, shared once balances prove them        | The file stays in the browser; the server proves it again; a mistaken confirmation stays its person's.                            | One global table; the whole table to the server; the job keeping its id           | [0037](adr/0037-other-banks-formats-proven-where-the-file-is.md)                                      |
| The LLM sees a format's shapes, never its values                                        | No value of a file leaves before the person confirms; the code proves the formats against every cell.                             | Redacted sample rows; the header's names alone; rules on the names                | [0038](adr/0038-the-llm-sees-a-formats-shapes-never-its-values.md)                                    |
| The format agent's loop runs in the browser, without LangGraph.js                       | The file stays in its worker; the balances prove the code's repairs; a second proposal knows what failed.                         | LangGraph.js on the upload page; the loop on the server                           | [0039](adr/0039-the-format-agents-loop-in-the-browser.md)                                             |
| Integer minor units and date-only dates                                                 | No floating-point drift; no time-zone shifts.                                                                                     | Decimals and timestamps                                                           | [0006](adr/0006-money-as-integer-minor-units.md), [0007](adr/0007-transaction-dates-as-local-date.md) |
| Forced RLS with a transaction-local setting                                             | A second barrier when a query forgets its filter.                                                                                 | Application-level filtering only                                                  | [0014](adr/0014-forced-rls-with-transaction-local-user.md)                                            |
| Rules give a best guess and flag what to review                                         | Free, exact and testable; the quick review groups movements by the rule that guessed.                                             | A confidence score; an Inngest step of its own                                    | [0023](adr/0023-rules-give-a-best-guess-and-flag-what-to-review.md)                                   |
| A movement's kind comes from its category                                               | One source for the kind, whoever sets the category; no migration when a category changes kind.                                    | A stored kind; a generated column                                                 | [0024](adr/0024-kind-comes-from-the-category.md)                                                      |
| The user's rules come first and keep the rule's guess                                   | An answer holds for every statement, saved or to come; the review still knows what the rule guessed.                              | Updating only the answered movements; dropping the rule's id                      | [0025](adr/0025-user-rules-come-first-and-keep-the-rules-guess.md)                                    |
| Nequi numbers wait for review; a reference rule holds the ways its category allows      | The review, its banner and Movimientos count the same; a number someone else's is remembered for money out.                       | Sure sends, as v8-03 draws them; a direction column                               | [0026](adr/0026-nequi-numbers-and-reference-rules-by-direction.md)                                    |
| A card's purchases count in full when made, and its payments only move money            | Spending counts once, on its day; a card and the savings account that pays it never count a payment twice.                        | Each installment as spending; the payment as spending on the savings side         | [0040](adr/0040-card-purchases-count-in-full-and-payments-only-move.md)                               |
| A card's months are its statements' cycles                                              | A card's month matches its bank's statement, on every page with period controls.                                                  | Calendar months; cycles on the summary alone                                      | [0041](adr/0041-a-cards-months-are-its-statements-cycles.md)                                          |
| Usury rates from the Superintendencia Financiera's history, read every day              | The certified figures in one public Excel; a daily run that only adds seeds every month and brings each new one before it starts. | Each month's resolution as a PDF; each month typed in a migration; a monthly cron | [0042](adr/0042-usury-rates-from-the-superintendencias-history.md)                                    |
| A card's rate against the usury of its statement's month, rounded as its bank prints it | A rounding never says a bank breaks the law, and the words agree with the figures shown.                                          | The usury of the cycle's first month; two states; one tolerance for every bank    | [0043](adr/0043-a-cards-rate-against-the-usury-of-its-statements-month.md)                            |

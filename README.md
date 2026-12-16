# Amayo Bible Study Forum

Standalone Next.js application for the Amayo Bible Study Forum. This project has its own authentication, database schema, environment configuration and interface; it does not depend on AVORA.

## Visual identity

The interface uses the supplied Forum emblem and founder portrait in `public/brand/`. Page surfaces stay white or pale blue, with royal blue and gold accents taken from the emblem. Layouts are responsive and use restrained typography and decoration.

## Requirements

- Node.js 20.9+
- PostgreSQL database dedicated to this project

## Local setup

1. Copy `.env.example` to `.env.local`.
2. Set `DATABASE_URL` to a dedicated Amayo PostgreSQL database. Do not reuse the AVORA database.
3. Set `SESSION_SECRET` to a unique random value of at least 32 characters.
4. Install dependencies with `npm install`.
5. Apply the schema with `npm run db:migrate`.
6. Create the first administrator with `npm run admin:create -- admin@example.com "Forum Administrator"`.
7. Start the app with `npm run dev`.

The database migration creates Amayo-prefixed tables. Participant signup cannot grant administrator access; administrator accounts are created through the local bootstrap command.

## Optional AI marking and daily standings

Production AI uses Google Gemini first only when `GEMINI_API_KEY`, `GEMINI_PRODUCTION_PAID=true`, and `GEMINI_PRODUCTION_ADULTS_ONLY=true` are all set. The Gemini project must have active Cloud Billing; never enable production Gemini with its unpaid/free quota. Google’s terms prohibit use in applications directed to or likely accessed by people under 18, so enforce an adults-only audience before setting that flag. If Gemini returns a quota-exhausted response, the app uses OpenAI only when `OPENAI_API_KEY` is configured and `OPENAI_FALLBACK_ENABLED=true`; OpenAI API use can incur charges. If no eligible provider is configured, AI marking is disabled. Each participant must opt in on submission.

From a daily quiz page, the master can confirm external processing and click **Review submitted answers now** to immediately mark up to 30 eligible submissions and generate the current top-three explanation when every submission is marked. Click again to process additional eligible submissions. Answers without participant consent still require the master’s manual marks. The master can review or override any marks and ask follow-up questions in the same chat. After a quiz closes, the GitHub Actions workflow also checks for consented submissions every 15 minutes, marking up to five per run; GitHub may delay scheduled runs, so this is not exact-to-the-minute.

The schedule is in `.github/workflows/mark-due-quizzes.yml`. Set `CRON_SECRET` as a GitHub repository Actions secret and as a Vercel Production environment variable, using the same value in both places. The workflow can also be started manually from the repository's Actions tab. Vercel Hobby permits only daily Vercel Cron jobs, so this workflow uses GitHub Actions instead. Larger marking queues take additional scheduled runs. Participant answers are sent only to the configured paid provider chain and only when that participant opted in; names and email addresses are excluded. Consent also covers using opted-in answers to explain the top-three results to the master. The master must confirm external processing before each follow-up chat. Provider API requests may incur usage-based charges. See the [Gemini API terms](https://aistudio.google.com/docs/terms) and [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

Apply database migration 007 before deploying this workflow. Configure `DATABASE_URL`, `SESSION_SECRET`, `GEMINI_API_KEY`, `GEMINI_MODEL`, and `CRON_SECRET` in Vercel's Production environment. Set the two `GEMINI_PRODUCTION_*` flags to `true` only after confirming the Gemini project has active Cloud Billing and the Forum is restricted to adults. Set `OPENAI_API_KEY` and `OPENAI_FALLBACK_ENABLED=true` only when OpenAI fallback is intended and its API billing is active. Also add `CRON_SECRET` under GitHub repository **Settings → Secrets and variables → Actions**.

To test Gemini without sending participant data, set `GEMINI_API_KEY`, `GEMINI_TEST_ADULTS_ONLY=true` only for an adults-only Forum, and optionally `GEMINI_TEST_MODEL` (defaults to `gemini-4-hydrogen`). The submission review page sends only a fixed synthetic sample. The free Gemini tier may use prompts and responses to improve Google products and may involve human review; never send real participant answers or sensitive information through it. See [Gemini API terms](https://aistudio.google.com/docs/terms), [rate limits](https://ai.google.dev/gemini-api/docs/rate-limits), and [pricing/data-use details](https://aistudio.google.com/docs/pricing). Keep all provider keys in `.env.local`; never commit them or paste them into chat.

## Validation

- `npm run check`
- `npm test`
- `npm run build`

Phase 1 includes independent participant/admin authentication, server-checked role access, profile editing, account deactivation and audit records. Phase 2 includes quiz drafts, versioned draft edits, preview, publication, close/archive and duplication. Quiz authors can paste up to 10 numbered questions (or one question per line) into a draft at once, then add a model answer for each; the model answer is also stored as the marking reference. Published quiz versions are locked. Phase 3 lets signed-in members, including administrators, take currently open published quizzes, answer every question on one page, and submit one immutable set of answers per account per quiz. Daily quizzes have one question and one examiner answer; if the prompt is shared elsewhere, the participant can still submit a complete answer in the Forum. Phase 4 provides manual per-question scoring, feedback, audit-tracked review, and results after the quiz's release time. Once every submission is marked and results are released, participants can view daily standings and consistency rankings with shortened names. Optional AI marking is participant opt-in, runs after daily quiz close, and remains subject to master review and overrides. The community discussions area lets signed-in members start topics and reply; administrators can hide or restore content with an audit record. Administrators can publish and archive Forum announcements, visible to signed-in members.

Members can change their password from their profile. A successful password change rotates the account's session version, signing out other browsers and devices while keeping the current session active. Passwords require at least 10 characters and are limited to 72 UTF-8 bytes to match bcrypt's effective input limit.

Quiz answers are stored separately from marking references; participant pages and results never expose model answers, marking schemes or notes.

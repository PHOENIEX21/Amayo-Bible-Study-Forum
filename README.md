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

Set `OPENAI_API_KEY` and `OPENAI_MODEL` (defaults to `gpt-4.1-mini`) in the server environment to enable optional automatic marking. Each participant must opt in on submission. After a quiz closes, the GitHub Actions workflow checks for consented submissions every 15 minutes, marking up to five submissions per run and saving the results for master review. GitHub may delay scheduled runs, so this is not exact-to-the-minute. The master can override marks. Once every entry has a score, the job generates and saves an anonymous top-three explanation; the master can ask follow-up questions from the quiz page.

The schedule is in `.github/workflows/mark-due-quizzes.yml`. Set `CRON_SECRET` as a GitHub repository Actions secret and as a Vercel Production environment variable, using the same value in both places. The workflow can also be started manually from the repository's Actions tab. Vercel Hobby permits only daily Vercel Cron jobs, so this workflow uses GitHub Actions instead. Larger marking queues take additional scheduled runs. Participant answers are sent to OpenAI only when that participant opted in; their name and email are excluded. Consent also covers using the answer to explain the top-three results to the master. The master must confirm external processing before each follow-up chat. OpenAI API requests use usage-based billing. OpenAI says API content is not used to train models by default; abuse-monitoring logs may retain content for up to 30 days. See [OpenAI data controls](https://developers.openai.com/api/docs/guides/your-data).

Apply database migration 007 before deploying this workflow. Configure `DATABASE_URL`, `SESSION_SECRET`, `OPENAI_API_KEY`, `OPENAI_MODEL`, and `CRON_SECRET` in Vercel's Production environment. Also add `CRON_SECRET` under GitHub repository **Settings → Secrets and variables → Actions**.

To test the integration without sending participant data, set `GEMINI_API_KEY` and optionally `GEMINI_TEST_MODEL` (defaults to `gemini-4-hydrogen`). The submission review page sends only a fixed synthetic test sample to Gemini. Google may use free-tier prompts and responses to improve its products, so never use Gemini's free tier with real participant answers or other sensitive information. Google's terms also prohibit using Gemini in apps directed to or likely accessed by people under 18; the test remains disabled unless `GEMINI_TEST_ADULTS_ONLY=true` is set for an adults-only Forum. See [Gemini API terms](https://aistudio.google.com/docs/terms) and [pricing/data-use details](https://aistudio.google.com/docs/pricing). Keep all provider keys in `.env.local`; never commit them or paste them into chat.

## Validation

- `npm run check`
- `npm test`
- `npm run build`

Phase 1 includes independent participant/admin authentication, server-checked role access, profile editing, account deactivation and audit records. Phase 2 includes quiz drafts, versioned draft edits, preview, publication, close/archive and duplication. Quiz authors can paste up to 10 numbered questions (or one question per line) into a draft at once, then add a model answer for each; the model answer is also stored as the marking reference. Published quiz versions are locked. Phase 3 lets signed-in members, including administrators, take currently open published quizzes, answer every question on one page, and submit one immutable set of answers per account per quiz. Daily quizzes have one question and one examiner answer; if the prompt is shared elsewhere, the participant can still submit a complete answer in the Forum. Phase 4 provides manual per-question scoring, feedback, audit-tracked review, and results after the quiz's release time. Once every submission is marked and results are released, participants can view daily standings and consistency rankings with shortened names. Optional AI marking is participant opt-in, runs after daily quiz close, and remains subject to master review and overrides. The community discussions area lets signed-in members start topics and reply; administrators can hide or restore content with an audit record. Administrators can publish and archive Forum announcements, visible to signed-in members.

Members can change their password from their profile. A successful password change rotates the account's session version, signing out other browsers and devices while keeping the current session active. Passwords require at least 10 characters and are limited to 72 UTF-8 bytes to match bcrypt's effective input limit.

Quiz answers are stored separately from marking references; participant pages and results never expose model answers, marking schemes or notes.

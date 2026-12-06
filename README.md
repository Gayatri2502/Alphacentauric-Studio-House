# Alphacentauric Studio workspace

React/Vite freelancer tracker with clients, projects, invoices, expenses, time entries, payments, reports, a calendar, and the supplied document templates. The code now uses Firebase Authentication and Firestore instead of Supabase.

## Current status

Firebase project `alphacentauric-tracker-2026` and its web app have been created. Authentication and Firestore have not been initialized: the Firebase initialization tool was rejected by the environment's automatic approval policy. The Alpha account, database, security rules, and live tests remain outstanding. The application will not sign in or save data until setup is completed.

## Development

Run `npm install` and `npm run dev`. `npm run build` builds the frontend. After the Alpha Firebase user is provisioned, copy `.env.example` to `.env.local` and set its email and UID. The UI accepts the username `Alpha` and maps it to that email. The UID must also be enforced in server-side Firestore rules before the database can safely be used. Public signup must not be enabled without server-side restrictions; the application must retain the single-user access requirement. Never commit a password or service-account secret.

## Data behavior

The existing create, edit and delete operations update one Firestore workspace document. Saves use a transaction and revision check to detect concurrent changes; if there is a conflict, export a backup before reloading. Firestore documents have a size limit; the existing base64 receipt upload and an ever-growing workspace will exceed it, so dedicated Cloud Storage and per-record collections are required before production use. The PDF templates are blank source documents; they are not automatically filled or signed. Payment processing, outbound notifications, paid subscriptions, and tax-compliant automation are not implemented. Financial output requires professional review. Production dependency vulnerabilities remain.

## Lead workflow

Leads & workflow records enquiries, a follow-up date, the current stage, and an activity history. It links to the relevant studio PDFs and requires a recorded approval before advancing a stage. This is a manual tracker only: it does not send email, attach completed documents, schedule meetings, verify payments, or run timers. Gmail/Calendar authorization, server-side scheduling, secure token storage, payment reconciliation, delivery status, and retry/idempotency are still needed. The current Firestore workspace is one revision-checked document; a conflict requires exporting unsaved local changes before reloading.

## Client journey automation

The **Client journey** page runs the lead-to-client email workflow: 31 emails (E1 to E31) across 9 stages, from the first enquiry to aftercare. The rules and templates live in `functions/shared/` and are shared by the tracker and Cloud Functions, so the email you approve is exactly the email that is sent.

- **Today**: emails waiting for your approval (with editable drafts), automatic emails due, and what is coming this week.
- **Pipeline**: one card per lead or client. Open a card to record what happened (call done, quote accepted, deposit paid...). The right emails follow.
- **Rules & sender**: your signature details, and each rule switched on or off, automatic or approval. Emails about money, contracts and scope are locked to approval.
- **Templates**: preview any email with a real client or a sample.

Safety rules built into the engine: nothing that happened before automation was switched on is emailed; automatic emails go out only 9:00 to 17:00 on weekdays in the client's time zone; at most one non-urgent email per client per day; reminders stop when you mark that the client replied; an automatic email with missing details, or more than 3 days late, waits for approval; demo leads and leads without an email never receive anything; every email is recorded once and never sent twice.

### Going live

1. Firebase must be on the Blaze (pay-as-you-go) plan; scheduled functions need it.
2. Create the webhook secret: `firebase functions:secrets:set JOURNEY_WEBHOOK_SECRET` (any long random string).
3. Deploy: `cd functions && npm ci && cd .. && firebase deploy --only functions,firestore:rules`.
4. Website enquiries: in Supabase, add a Database Webhook on `public.enquiries`, event INSERT, method POST, URL `https://us-central1-alphacentauric-tracker-2026.cloudfunctions.net/ingestEnquiry`, header `x-journey-secret: <the secret>`. New enquiries then appear in the pipeline and receive E1 within a minute.
5. In the tracker: Settings, connect Google; Client journey, Rules & sender, fill in your name and booking link; then switch automation on.

### Not automated yet

- **Client replies** are not read from Gmail (the connection can only send). Press "Client replied" on the card to stop reminders.
- **E-signatures and payments** are links you paste (any e-sign service, Stripe or Wise). Mark "signed" and "paid" on the card; there is no webhook from those services yet.
- **Attachments**: only the onboarding brief PDF is attached (E7, E8). The quotation and catalogue PDFs are in INR with GST fields, so proposals and invoices are sent as links instead.
- **Nurture** emails for leads silent for 30 days are not built; such leads are shown in a Nurture column.
- Journey invoices are separate from the Invoices page.

Run the engine tests with `cd functions && node --test test/`.

## Mimi · Social Media Automation

The [`mimi-social/`](mimi-social/) folder holds Alphacentauric's social media department, run by **Mimi** (AI CMO): a local n8n + Docker project that turns a folder of photos, videos and notes into platform-specific posts for Instagram, Facebook, Threads, LinkedIn, YouTube/Shorts and X, with a review page and Instagram/Facebook DM auto-replies. Start with [`mimi-social/README.md`](mimi-social/README.md).

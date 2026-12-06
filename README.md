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

## Mimi · Social Media Automation

The [`mimi-social/`](mimi-social/) folder holds Alphacentauric's social media department, run by **Mimi** (AI CMO): a local n8n + Docker project that turns a folder of photos, videos and notes into platform-specific posts for Instagram, Facebook, Threads, LinkedIn, YouTube/Shorts and X, with a review page and Instagram/Facebook DM auto-replies. Start with [`mimi-social/README.md`](mimi-social/README.md).

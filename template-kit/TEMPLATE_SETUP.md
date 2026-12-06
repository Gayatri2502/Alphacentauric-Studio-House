# Freelance. Tracker: setup guide

A single-owner workspace for freelancers and small studios: clients, projects,
leads, invoices, expenses, time tracking, payments, reports, a calendar and a
client-journey email engine (31 emails across 9 stages, with approval rules).

Built with React 18 + Vite 7, Firebase Authentication, Firestore and Cloud
Functions (Node 20+). Typical setup time: 45–90 minutes.

## What works without Cloud Functions (free Firebase plan)

Sign-in, all tracker pages, PDF/Excel/CSV exports, the document library, and
previewing every client-journey email.

## What needs Cloud Functions (Firebase Blaze, pay-as-you-go)

Sending emails from your Gmail, booking Google Meet calls, scheduled
reminders, and receiving website enquiries by webhook. Small usage usually
stays inside Google's free monthly allowance, but Blaze needs a billing card.

## 1. Create the Firebase project

1. Go to <https://console.firebase.google.com>, create a project.
2. **Build → Authentication → Sign-in method:** enable *Email/Password*.
   Then **Users → Add user** with your email and a strong password. Copy the
   **User UID**.
3. **Build → Firestore Database → Create database** (production mode).
4. **Project settings → Your apps → Web (</>)**: register an app and copy the
   config values.

## 2. Configure and run locally

```bash
npm install
cp .env.example .env.local     # fill in the Firebase values, your email and UID
npm run dev                    # http://localhost:5173, sign in as "Alpha" + your password
```

## 3. Lock the database to your account

In `firestore.rules`, replace `REPLACE_WITH_OWNER_UID` with your UID, then:

```bash
npm install -g firebase-tools
firebase login
firebase use --add             # pick your project
firebase deploy --only firestore:rules
```

## 4. Deploy the web app (Vercel, free tier)

Import the folder into Vercel (framework: Vite, output: `dist`) and add the
same `VITE_*` variables under Project → Settings → Environment Variables.
Netlify or Firebase Hosting work too.

## 5. Optional: email automation (Blaze plan)

1. Upgrade the project to Blaze.
2. In Google Cloud console → APIs & Services, enable the Gmail API and Google
   Calendar API, configure the OAuth consent screen, and create an **OAuth
   client ID (Web)** with the redirect URI
   `https://us-central1-<your-project-id>.cloudfunctions.net/googleOauthCallback`.
3. Create `functions/.env` with `ALPHA_UID=<your UID>` and
   `ALPHA_EMAIL=<the Gmail you will send from>`.
4. Set secrets:
   ```bash
   firebase functions:secrets:set ALPHA_GOOGLE_CLIENT_ID
   firebase functions:secrets:set ALPHA_GOOGLE_CLIENT_SECRET
   firebase functions:secrets:set ALPHA_GOOGLE_TOKEN_KEY      # openssl rand -base64 32
   firebase functions:secrets:set JOURNEY_WEBHOOK_SECRET      # any long random string
   ```
5. In `functions/index.cjs`, the `CALLBACK` constant must match the redirect
   URI above.
6. Deploy: `cd functions && npm ci && cd .. && firebase deploy --only functions`.
7. In the app: **Settings → connect Google**, then **Client journey → Rules &
   sender** to add your name and booking link, and switch automation on.

## Make it yours

- Search the code for `Alphacentauric` and replace it with your business name
  (sidebar, email signatures in `functions/shared/templates.mjs`, page titles).
- Replace `public/images/alphacentauric-logo.jpg` with your logo.
- The PDF templates in `public/templates/` are an Indian (INR, GST) set. Swap in
  your own fillable PDFs, or use our International Client Paperwork Pack (USD).

## Known limits (read before relying on it)

- All workspace data is stored in **one Firestore document** (about 1 MB
  maximum). Fine for hundreds of records; receipt images stored inline fill it
  quickly. Move receipts to Cloud Storage before heavy use.
- One owner account only. There are no team roles.
- It does not read client replies from Gmail, process payments, or e-sign.
- `npm audit` reports a few moderate issues in development-only packages.
- Invoice and tax outputs are not tax advice; check them with your accountant.

## Support

Setup questions: reply to your Gumroad receipt email. Bug reports are welcome;
custom changes are quoted separately.

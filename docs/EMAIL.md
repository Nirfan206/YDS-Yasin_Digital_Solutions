# YDS email management

The email feature extends the existing React admin console and Express service. Registration and application submission do not enqueue email. An administrator can keep using the decision-only PATCH. When a confirmed email accompanies a decision, enrollment, status, in-app notification where applicable, email audit and job commit together. SMTP runs later. The normal application audit writer still runs after commit.

## Rollout

1. Back up PostgreSQL. Use a staging copy with the current YDS schema and the existing Role enum. Review docs/email.sql and run it once as the application table owner. From server after npm ci, run `npx prisma db execute --schema prisma/schema.prisma --file ../docs/email.sql`. The script uses a transaction and enables row-level security without browser policies. This repository has no Prisma migration baseline. Do not reset the production schema. Keep these tables private from anonymous and authenticated browser clients, including any Supabase REST exposure. Use the table owner for the API.
2. Keep Render's existing server root, Node 20 build and start commands, DATABASE_URL, CLIENT_ORIGIN, JWT_SECRET and client VITE_API_URL. Build both projects using npm ci and npm run build in each directory. Deploy the API before the static client. No DNS changes or new service required.
3. Add the following **server-only** settings in Render. Obtain the actual host, port, TLS mode, password and allowance from the mailbox administrator. Never place them in client settings or version control.

```ini
SMTP_HOST=
SMTP_PORT=
SMTP_SECURE=
SMTP_USER=info@yasindigitalsolutions.space
SMTP_PASS=
MAIL_FROM_NAME=Yasin Digital Solutions
MAIL_FROM_EMAIL=info@yasindigitalsolutions.space
MAIL_REPLY_TO=info@yasindigitalsolutions.space
EMAIL_PUBLIC_API_URL=
EMAIL_WORKER_ENABLED=false
MAX_DAILY_EMAILS=500
MAX_EMAILS_PER_MINUTE=10
MAX_CONCURRENT_EMAIL_JOBS=1
```

SMTP_SECURE must be true for implicit TLS or false for required STARTTLS. EMAIL_PUBLIC_API_URL is the publicly reachable HTTPS API origin without /api. Marketing requires this setting. Limits are local planning caps, independent of the provider plan. Quota tracks reserved recipients, including retries and failed attempts over rolling windows. Other mailbox activity is invisible. Allow headroom. The worker runs inside the API process and pauses if Render sleeps.

4. Visit /admin → Email Management → Email Settings. Verify the database and use Test SMTP connection. Review the queue before enabling the worker. Set EMAIL_WORKER_ENABLED=true and redeploy the API. Check the worker indicator after polling begins. Check /api/health and authenticated GET /api/admin/email. Use an authorized admin test address and check Email Logs, provider acceptance and actual receipt independently. Verify a staging application, restart recovery, consent and unsubscribe before live use. Never test against student addresses.
5. To pause, disable the worker on every replica and redeploy. Review pending jobs before re-enabling. Roll back the client and API together if needed, retaining the additive tables and audit data. Check the mailbox before retrying an interrupted submission. SMTP cannot guarantee exactly-once delivery.

## Entry points

Use /admin → Applications for approval, rejection, student email and History. Certificates → Email PDF attaches the existing internship PDF. Users, Inquiries and Messages prefill addresses. In Email Management, choose the dashboard, composer, inbox, sent, drafts, scheduled, templates, automation, logs, failed, suppression or settings view. Select a template, edit its Markdown and signature, preview the sanitized version, then explicitly confirm. Test sends go only to the signed-in admin. Certificates are owner-only. Scheduled decisions take effect immediately while their emails wait.

All routes below use /api/admin/email and the existing active ADMIN bearer authorization, except where stated.

| Method | Path | Purpose |
|---|---|---|
| GET | / | Dashboard, worker heartbeat, configuration presence, database availability, templates and private drafts |
| GET | /jobs | History filtered by applicationId, status, scheduled and skip |
| GET | /suppression | Recent blocked addresses |
| POST | /preview, /draft, /queue | Render, save or confirm a message. Use test=true for a test |
| POST | /verify | Authenticate the configured SMTP connection |
| POST | /template, /configure | Edit a default or toggle its workflow |
| POST | /suppress, /consent | Block an address or record documented opt-in evidence |
| POST | /retry, /cancel | Retry a failed job or cancel a queued one |
| PATCH | /api/admin/applications/:id | Existing decision with optional confirmed email |
| GET, POST | /api/unsubscribe/:token | Public confirmation page and address suppression |

## Operational boundaries

- Existing ADMIN accounts have global application access and shared mail history. Drafts are personal. Add scoped permissions before delegating to restricted operators. The settings enforce ADMIN and manual confirmation for every workflow.
- No IMAP credentials or provider event feed are configured. Inbox links to Hostinger. ACCEPTED describes SMTP submission only. Partial recipient rejection appears in the event detail. No delivery, bounce or complaint events are inferred.
- Individual messages support up to five CC and five BCC addresses within quota. Linked and marketing messages are single-recipient. No campaign import. Administrators must classify marketing correctly. Announcement always requires consent. Suppression blocks all mail including transactional messages. The list shows 200 recent entries and the draft picker 100.
- Plain text notes and server-generated internship certificates only. No arbitrary binary uploads, Academy PDFs, identity verification tokens or password-reset tokens. Security and verification templates are communications only. Template preview uses the composer with actual context.
- Encrypted database storage, retention, backup policy, provider settings and access review require deployment validation. Saved bodies, copies and attachment content contain personal data. Do not expose the database or log message bodies.
- Worker claims use PostgreSQL advisory locking. Temporary errors back off for one, two and four minutes. Stale processing jobs enter failed review after ten minutes. Manual retry requires checking the provider first. Repeated requests using a sent job ID are rejected. A new compose action creates a new ID.

## Local verification

Run from server with Node 20. Use a fresh, disposable PostgreSQL instance on loopback port 55817 with an empty schema. Set DATABASE_URL to postgresql://postgres@127.0.0.1:55817/postgres with an optional isolated schema query, run npx prisma db push, then set YDS_MAIL_TEST=local. Never use a shared or production database. In PowerShell run `node --import tsx --test (Get-ChildItem test/*.test.ts).FullName`. Without the flag the database scenario skips. SMTP is mocked.

After building client, make playwright-core available on NODE_PATH with local Chrome installed. In client run `node --test (Get-ChildItem *.test.cjs).FullName`. Tests use fixture API responses.

## Change inventory and verification

Base commit fb451aa88f89014aed0e44563d31d7817f219775 in Nirfan206/YDS-Yasin_Digital_Solutions. Apply the patch from that checkout with git apply --index YDS-email.patch. The ZIP is a full source snapshot.

Created client/mail.test.cjs, client/src/pages/Mail.tsx, server/src/mail.ts, server/src/mailRoutes.ts, server/src/mailWorker.ts, server/test/email.test.ts, docs/email.sql and docs/EMAIL.md.

Modified client/src/pages/Admin.tsx, server/package.json, server/package-lock.json, server/prisma/schema.prisma and server/src/{admin,index,internships,public}.ts.

Both production builds passed locally under Node 20.20.2. Vite reported large chunks. All 62 server tests passed with the migration applied to a disposable PostgreSQL database. All four browser suites passed with isolated fixtures. No live SMTP, production database, Render deployment, IMAP or DNS verification was performed. Treat this as a staging candidate.

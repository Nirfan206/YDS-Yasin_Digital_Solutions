# YDS Team Workspace

## Rollout

1. Back up PostgreSQL. Apply docs/workspace.sql once to the existing YDS database before rolling out the API. From server run `npx prisma db execute --schema prisma/schema.prisma --file ../docs/workspace.sql`. The two partial unique indexes at the end are essential. Prisma db push alone omits them. Keep these tables server-only and deny direct client database access.
2. Use the existing Node 22 deployment, DATABASE_URL, JWT_SECRET, CLIENT_ORIGIN and VITE_API_URL. Run npm ci and npm run build in server and client. Deploy API before UI. Serve SPA links with the existing fallback to index.html over HTTPS. Preserve the existing Academy server key and URL if Academy is in use. A configured but unavailable Academy blocks general-team checks.
3. Use an existing active ADMIN. Open /admin/workspace/requests, expand Teams and invitations, create a team and optionally restrict it to an existing Prisma Internship ID. Generate one or more expiring codes, copy each immediately and share it manually. Regeneration revokes the old invitation and resets its usage allowance. Revocation blocks pending approvals. Existing approved members stay active until removed or the team is archived. Restoring a team restores access for members who were never removed.
4. Test first with a separate student account. Visit /workspace/join and submit a code. In the admin review panel select Request verification. In the configured company mail client verify the recipient exactly matches the request and send only to that address. No delivery occurs until you send. If the draft fails, retry after one minute. Never forward the draft or paste the challenge in notes. Use a trusted managed device and mailbox. The mail client receives the private challenge through a mailto link and may retain it in drafts or sent mail. No SMTP or retired email queue is used.
5. The applicant enters the single-use challenge on /workspace/my-requests within 15 minutes. Only its SHA-256 digest reaches storage. Proof is tied to the User ID and current address. Subsequent requests reuse proof. Reverification puts the selected request back on hold. Admins are trusted to send the challenge securely. Independent review is required and admins cannot review themselves.
6. Check identity and source references before approval. Only active enrollments or approved applications qualify. A rejected application or nonactive enrollment blocks that internship. General teams also accept active Academy course or internship enrollments. A login or profile alone is insufficient. For missing records, investigate and correct the original record through existing YDS procedures before retrying. The submitted snapshot is preserved. Review also queries current records. PostgreSQL cannot lock external Academy changes during approval.
7. Verify /workspace lists the team after refresh. Test removal and subsequent message denial. Access is governed by active membership, account and email, independent of code expiry. This initial channel is General, showing the last 60 messages. The client polls. Previously displayed content cannot be recalled. Rate limits use process memory alongside the existing global API limit. Use shared edge throttling for multiple instances. Admin filtering is client-side and designed for modest queues.

Rollback by reverting the web and API releases together. Retain additive tables and indexes for history. No existing registration or internship tables are rewritten.

## HTTP API

All routes require the existing bearer session. Admin routes also require ADMIN.

- /api/workspace/join supports POST validate-code, request, verify, cancel/:id and GET my-requests, status/:id.
- /api/workspace supports GET teams and GET or POST teams/:id/messages.
- /api/admin/workspace supports GET pending, requests, requests/:id, teams, invitations, POST teams and invitations, PATCH teams/:id and invitations/:id/revoke.
- POST /api/admin/workspace/requests/:id/ supports approve, reject, request-verification, note and remove.

## Test

Run npm test in server. For integration set DATABASE_URL to a disposable PostgreSQL on 127.0.0.1 with the existing schema and workspace SQL applied. Leave Academy settings unset. Set WORKSPACE_INTEGRATION=1 and run npm test. The test creates synthetic users and records and leaves them for inspection. Never enable this on a shared database.

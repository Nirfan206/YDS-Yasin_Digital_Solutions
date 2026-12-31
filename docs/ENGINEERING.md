# YDS engineering handoff

## Repository audit

The baseline at 5d1e0b5 uses React 18, React Router 6, Vite 5, TypeScript, Lucide and Framer Motion 11. The client enters through main.tsx and App.tsx. Public, Internships, Academy and Auth supply public routes. Protected checks ADMIN and INTERN. Portal dispatches student and employee views. The api helper attaches the existing bearer token. The Express entry point mounts public content, auth, me, admin, Academy and AI routers. Authentication checks the current database role and active account. Prisma owns operational PostgreSQL data. Academy has its own Supabase migrations, payment lifecycle and private storage.

The baseline header crowded a 60px bar, blue theme values were split across CSS and inline styles, all workspaces loaded up front, and the homepage duplicated CMS cards. The shared stylesheet now drives both themes, with dark as the default. App splits Admin, AI Workforce and Portal. Engineering.tsx shares the portfolio and process. Existing CMS descriptions are the source for project detail. There are no dedicated project fields for repository, delivery status, architecture or separate problem and solution text. Use the description for verified narrative and the existing image and live URL fields. No customer data was seeded.

## Task integration

The baseline schema already contains InternshipTask, InternshipTaskAssignment and InternshipTaskSubmission. No matching Prisma migration history is checked in. Verify those tables, enums and relations in staging before release. The admin and me routers mount /internship-tasks after authentication. The admin assigns a single project brief or task to up to 100 active enrollments. Projects here are standalone briefs, without hierarchy. Deadlines are informational. The portal accepts a GitHub URL and one UTF-8 .txt note up to 24,000 bytes through the UI. It stores a base64 text data URL in the existing attachments array. Do not place secrets in submissions. Reviews and submissions use conditional writes in transactions. Only the newest attempt is displayed. Earlier submissions remain in the database.

Academy batches and AI AgentTask records remain separate. Standard internships accept free applications pending approval. The old test injected an unused paymentVerified option and expected HTTP 402 despite the existing client and server implementing free applications. The updated test checks identity, pending state and role restrictions. Paid Academy checks remain in force.

## Release checklist

1. Use Node 22. In each package run npm install and npm run build. In server also run npx prisma validate, npx prisma generate and npm test. No new project dependencies or environment keys.
2. Verify the existing Render client API origin, allowed client origin, server secrets, database schema and private Academy bucket in staging. The current start:render script pushes schema and seeds on startup. Review those operations separately before any merge or automatic deploy. For an already provisioned staging database use npm start in server to run only the API and worker.
3. With isolated staging accounts, assign to two enrollments, submit as one, request changes, resubmit, approve, and check the other account remains independent. Test course payment review, lesson access, certificate issuance, employee access and real AI logs. Check a populated site on iOS and Android and measure Web Vitals. Local Chrome checks used stub responses, without live payments or agent runs.
4. After review deploy API before client. Keep the previous builds available for rollback. No production migration or deployment was performed.

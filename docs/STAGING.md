# Email staging retired

The YDS in-app email system and its dedicated staging environment have been retired.

- Do not provision yds-email-staging, yds-api-staging, or yds-web-staging for email testing.
- Do not run the old server/scripts/staging-db.cjs or server/scripts/staging-smtp-test.cjs helpers.
- The production email tables and historical records are preserved; no table-drop migration is part of retirement.
- The application no longer has an email API, queue worker, or delivery transport.

The replacement is documented in [Student Email Directory](STUDENT-EMAIL-DIRECTORY.md).

# Email system retired

YDS no longer sends email from the application.

The admin console now provides **Student Email Directory** for viewing registered student contact addresses, filtering by email domain and account status, copying BCC recipient lists, and exporting CSV files. Administrators compose and send messages manually in the existing company mailbox.

## Operational rules

- There is no in-app email composer, email queue, template manager, SMTP transport, Resend transport, or email worker.
- Application approvals and rejections update the application and the student's in-app notification only. They do not send or queue email.
- Use BCC for group messages so student addresses are not exposed to other recipients.
- The old email tables and records are retained in PostgreSQL for historical/audit preservation. They are not used by the current application.
- Do not enable old email workers or add SMTP/Resend credentials to the application.
- docs/email.sql is a historical migration artifact. It has already been applied and must not be rerun.

See [Student Email Directory](STUDENT-EMAIL-DIRECTORY.md) for the manual mailbox workflow.

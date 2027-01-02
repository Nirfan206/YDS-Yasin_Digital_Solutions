# Student Email Directory

The Admin Console includes **Student Email Directory** for registered accounts with role `INTERN`.

## Data shown

- Student name
- Email address
- Email domain (the part after @)
- College, when present
- Account status
- Registration date

The directory is read-only and admin-only. It reads the existing `User` and `UserProfile` records; it does not create a second contacts database.

## Manual mailbox workflow

1. Open Admin → Student Email Directory.
2. Search by student name, email, or college.
3. Filter by email domain or active/inactive status.
4. Select students and copy their addresses as a BCC list, or copy all filtered addresses.
5. Open the existing company webmail in a separate tab.
6. Paste the copied list into **BCC**, compose the message, review it, and send manually.
7. Use **Export filtered CSV** when a spreadsheet or offline contact list is needed.

Use BCC for group messages to protect student privacy. The directory never sends messages and never queues them.

## Data and privacy

The endpoint is protected by the existing ADMIN authentication middleware. It returns only student contact fields needed for this workflow. Responses are marked `Cache-Control: no-store`.

The directory does not include administrators or employees. It includes all registered `INTERN` accounts, with an account-status filter.

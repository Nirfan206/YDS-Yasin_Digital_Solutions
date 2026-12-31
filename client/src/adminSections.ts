// Only these explicit dashboard paths are registered under the ADMIN guard.
export const adminPaths = {
  Overview: "/admin",
  Tasks: "/admin/tasks",
  Applications: "/admin/applications",
  Enrollments: "/admin/enrollments",
  Certificates: "/admin/certificates",
  Internships: "/admin/internships",
  Academy: "/admin/academy",
  Inquiries: "/admin/inquiries",
  Messages: "/admin/messages",
  "Employees & Payslips": "/admin/employees",
  Users: "/admin/users",
  Content: "/admin/content",
} as const;

export type AdminSection = keyof typeof adminPaths;
export const adminSections = Object.keys(adminPaths) as AdminSection[];

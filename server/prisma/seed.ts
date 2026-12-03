import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();
async function main() {
  const rawEmail = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!rawEmail || !pw || pw.length < 12) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) in .env");
  if (Buffer.byteLength(pw) > 72) throw new Error("ADMIN_PASSWORD must be at most 72 bytes (bcrypt limit)");
  const email = rawEmail.trim().toLowerCase(); // login lowercases emails, so the stored admin email must be lowercase
  await prisma.user.upsert({
    where: { email }, update: {},
    create: { email, passwordHash: await bcrypt.hash(pw, 12), role: "ADMIN",
      profile: { create: { fullName: "YDS Administrator" } } },
  });
  console.log("Admin ready:", email);
}
main().finally(() => prisma.$disconnect());

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();
async function main() {
  const email = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!email || !pw || pw.length < 12) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) in .env");
  await prisma.user.upsert({
    where: { email }, update: {},
    create: { email, passwordHash: await bcrypt.hash(pw, 12), role: "ADMIN",
      profile: { create: { fullName: "YDS Administrator" } } },
  });
  console.log("Admin ready:", email);
}
main().finally(() => prisma.$disconnect());

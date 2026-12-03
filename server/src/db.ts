import { PrismaClient } from "@prisma/client";

// Single shared client. Kept out of index.ts so routers never import the server entrypoint.
export const prisma = new PrismaClient();

import { PrismaClient } from "@prisma/client";
import bcrypt from "bcryptjs";
const prisma = new PrismaClient();

const services = [
  { slug: "software-development", title: "Software Development", sortOrder: 1,
    summary: "Custom software, business systems and SaaS products built around how your organisation works.",
    description: "We design and build custom software for businesses and institutions, from internal management systems to full SaaS products. Every project starts with understanding your workflow, then moves through design, development, testing and handover.",
    features: ["Custom Software Development", "Enterprise Application Development", "Business Management Systems", "ERP and CRM Development", "SaaS Product Development"],
    technologies: ["Java", "Spring Boot", "Node.js", "TypeScript", "PostgreSQL"] },
  { slug: "web-development", title: "Web Development", sortOrder: 2,
    summary: "Business websites, e-commerce and full-stack web applications.",
    description: "From business websites to full-stack web applications, we build fast, responsive and secure web products with modern frameworks and well-documented APIs.",
    features: ["Business Website Development", "E-commerce Website Development", "Full-Stack Web Applications", "React.js Development", "Next.js Development", "Java Spring Boot Development", "API Development and Integration"],
    technologies: ["React.js", "Next.js", "TypeScript", "Tailwind CSS", "Spring Boot", "Express.js"] },
  { slug: "mobile-app-development", title: "Mobile App Development", sortOrder: 3,
    summary: "Android and cross-platform mobile applications with clean UI/UX.",
    description: "We build Android and cross-platform mobile applications for businesses, with attention to usability, performance and maintainability.",
    features: ["Android Application Development", "Cross-Platform Applications", "Business Mobile Applications", "UI/UX Design"],
    technologies: ["Android", "Kotlin", "Java", "React Native", "Flutter"] },
  { slug: "ai-ml-solutions", title: "AI & ML Solutions", sortOrder: 4,
    summary: "AI-powered applications, chatbots, RAG systems and data analytics.",
    description: "We build practical AI and machine learning solutions, including chatbots, retrieval-augmented generation (RAG) systems, generative AI features and analytics dashboards.",
    features: ["Artificial Intelligence Solutions", "Machine Learning Applications", "Generative AI Applications", "AI Chatbots", "RAG-Based AI Systems", "Data Analytics Solutions"],
    technologies: ["Python", "scikit-learn", "LLM APIs", "Vector databases", "Pandas"] },
  { slug: "cloud-digital-solutions", title: "Cloud & Digital Solutions", sortOrder: 5,
    summary: "Cloud deployment, AWS services, database management and technical consulting.",
    description: "We help you deploy, run and maintain applications in the cloud, manage databases, keep websites healthy and plan technology decisions.",
    features: ["Cloud Application Deployment", "AWS Services", "Database Management", "Website Maintenance", "Technical Consulting"],
    technologies: ["AWS", "Render", "PostgreSQL", "Docker", "Linux"] },
];

const internshipCategories = ["Java Full Stack Development", "Python Development", "Artificial Intelligence & Machine Learning", "Web Development", "React.js Development", "UI/UX Design", "Data Analytics", "Cloud Computing"];

async function main() {
  const rawEmail = process.env.ADMIN_EMAIL, pw = process.env.ADMIN_PASSWORD;
  if (!rawEmail || !pw || pw.length < 12) throw new Error("Set ADMIN_EMAIL and ADMIN_PASSWORD (12+ chars) in .env");
  if (Buffer.byteLength(pw) > 72) throw new Error("ADMIN_PASSWORD must be at most 72 bytes (bcrypt limit)");
  const email = rawEmail.trim().toLowerCase();
  await prisma.user.upsert({
    where: { email }, update: {},
    create: { email, passwordHash: await bcrypt.hash(pw, 12), role: "ADMIN", profile: { create: { fullName: "YDS Administrator" } } },
  });
  console.log("Admin ready:", email);

  // Content defaults: created only if missing, never overwrite admin edits.
  for (const s of services) await prisma.service.upsert({ where: { slug: s.slug }, update: {}, create: s });
  if ((await prisma.internship.count()) === 0) {
    for (const category of internshipCategories)
      await prisma.internship.create({ data: { title: `${category} Internship`, category, mode: "ONLINE", durationMonths: 3, seats: 0,
        eligibility: "Students and fresh graduates with basic knowledge of the subject. Final selection is decided by Yasin Digital Solutions.", isPublished: true } });
  }
  const settings: Record<string, unknown> = {
    "company.name": "Yasin Digital Solutions",
    "company.established": "2025-09-24",
    "company.location": "Guntur, Andhra Pradesh, India",
    "company.website": "",
    "company.udyam": "UDYAM-AP-04-0114430",
    "company.classification": "Micro Enterprise (Services)",
    "certificate.signatoryName": "",
    "certificate.signatoryTitle": "",
  };
  for (const [key, value] of Object.entries(settings)) await prisma.siteSetting.upsert({ where: { key }, update: {}, create: { key, value: value as any } });
  console.log("Defaults ready");
}
main().catch((e) => { console.error(e); process.exit(1); }).finally(() => prisma.$disconnect());

-- Historical migration artifact: the YDS email system was retired on 2027-01-02.
-- This migration has already been applied to production. Do NOT run it again.
BEGIN;
-- CreateTable
CREATE TABLE "EmailJob" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "adminName" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "recipient" TEXT NOT NULL,
    "copies" JSONB NOT NULL,
    "sender" TEXT NOT NULL,
    "replyTo" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "html" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "workflow" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "applicationId" TEXT,
    "certificateId" TEXT,
    "decisionKey" TEXT,
    "status" TEXT NOT NULL DEFAULT 'QUEUED',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "scheduledAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "sentAt" TIMESTAMP(3),
    "messageId" TEXT,
    "token" TEXT,

    CONSTRAINT "EmailJob_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailAttachment" (
    "jobId" TEXT NOT NULL,
    "content" TEXT NOT NULL,

    CONSTRAINT "EmailAttachment_pkey" PRIMARY KEY ("jobId")
);

-- CreateTable
CREATE TABLE "EmailEvent" (
    "id" TEXT NOT NULL,
    "jobId" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "detail" TEXT NOT NULL,
    "units" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailDraft" (
    "id" TEXT NOT NULL,
    "adminId" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "EmailDraft_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailTemplate" (
    "workflow" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,

    CONSTRAINT "EmailTemplate_pkey" PRIMARY KEY ("workflow")
);

-- CreateTable
CREATE TABLE "EmailConfiguration" (
    "workflow" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL,

    CONSTRAINT "EmailConfiguration_pkey" PRIMARY KEY ("workflow")
);

-- CreateTable
CREATE TABLE "EmailAuditLog" (
    "id" TEXT NOT NULL,
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "target" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailAuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "EmailConsent" (
    "email" TEXT NOT NULL,
    "evidence" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailConsent_pkey" PRIMARY KEY ("email")
);

-- CreateTable
CREATE TABLE "EmailSuppression" (
    "email" TEXT NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailSuppression_pkey" PRIMARY KEY ("email")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmailJob_decisionKey_key" ON "EmailJob"("decisionKey");

-- CreateIndex
CREATE UNIQUE INDEX "EmailJob_token_key" ON "EmailJob"("token");

-- CreateIndex
CREATE INDEX "EmailJob_status_scheduledAt_idx" ON "EmailJob"("status", "scheduledAt");

-- CreateIndex
CREATE INDEX "EmailJob_recipient_idx" ON "EmailJob"("recipient");

-- CreateIndex
CREATE INDEX "EmailJob_adminId_idx" ON "EmailJob"("adminId");

-- CreateIndex
CREATE INDEX "EmailJob_applicationId_idx" ON "EmailJob"("applicationId");

-- CreateIndex
CREATE INDEX "EmailJob_createdAt_idx" ON "EmailJob"("createdAt");

-- CreateIndex
CREATE INDEX "EmailEvent_createdAt_idx" ON "EmailEvent"("createdAt");

-- CreateIndex
CREATE INDEX "EmailEvent_jobId_idx" ON "EmailEvent"("jobId");

-- CreateIndex
CREATE INDEX "EmailDraft_adminId_idx" ON "EmailDraft"("adminId");

-- AddForeignKey
ALTER TABLE "EmailAttachment" ADD CONSTRAINT "EmailAttachment_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "EmailJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "EmailEvent" ADD CONSTRAINT "EmailEvent_jobId_fkey" FOREIGN KEY ("jobId") REFERENCES "EmailJob"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Only the backend table owner should access mail data.
ALTER TABLE "EmailJob" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailAttachment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailConfiguration" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailAuditLog" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailConsent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmailSuppression" ENABLE ROW LEVEL SECURITY;
COMMIT;

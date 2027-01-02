import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";

// ======================================================
// 1. CERTIFICATE DATA TYPE
// ======================================================

export type CertData = {
  certificateId: string;
  name: string;
  program: string;
  mode: string;
  durationMonths: number;
  startDate: Date;
  endDate: Date;
  issuedAt: Date;
  verifyUrl: string;
  /**
   * TRAINING     -> "Industrial Training"
   * INTERNSHIP   -> "Internship"
   *
   * Optional temporarily for backward compatibility with existing
   * certificate-generation calls. Pass this from the programme record.
   */
  certificateType?: "TRAINING" | "INTERNSHIP";
  signatoryName?: string;
  signatoryTitle?: string;
};

// ======================================================
// 2. YDS COMPANY DETAILS
// ======================================================

const COMPANY_NAME = "Yasin Digital Solutions";

const COMPANY_ADDRESS =
  "Kommuru, Guntur Dist., Andhra Pradesh - 522235";

const UDYAM_NUMBER = "UDYAM-AP-04-0114430";



const DEFAULT_SIGNATORY = "Nanasana Irfan";

const DEFAULT_SIGNATORY_TITLE = "Founder & Proprietor";

// ======================================================
// 3. CERTIFICATE COLORS
// ======================================================

const NAVY = "#0b1b3a";
const BLUE = "#1d5fe0";
const LIGHT = "#2b8cff";
const GREY = "#5a6b88";
const INK = "#1d3f9e";

// ======================================================
// 4. ASSET PATHS
// ======================================================

// Expected location: server/assets/yds-logo.png
const LOGO_PATH = path.join(
  __dirname,
  "..",
  "assets",
  "yds-logo.png"
);

// Expected location: server/assets/director-signature.png
const SIGNATURE_PATH = path.join(
  __dirname,
  "..",
  "assets",
  "director-signature.png"
);

// ======================================================
// 5. COMMON HELPER FUNCTIONS
// ======================================================

function safe(value: string): string {
  return String(value ?? "")
    .replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function isValidDate(date: Date): boolean {
  return (
    date instanceof Date &&
    Number.isFinite(date.getTime())
  );
}

function fmt(date: Date): string {
  if (!isValidDate(date)) {
    throw new Error("Invalid certificate date.");
  }

  return date.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

// ======================================================
// 6. TRAINING MODE
// ======================================================

function modeText(mode: string): string {
  const normalized = String(mode ?? "")
    .trim()
    .toUpperCase();

  const modes: Record<string, string> = {
    ONLINE: "Online",
    OFFLINE: "Offline",
    PROJECT_BASED: "Project-based",
  };

  const result = modes[normalized];

  if (!result) {
    throw new Error("Invalid internship training mode.");
  }

  return result;
}

// ======================================================
// 7. DYNAMIC INTERNSHIP DURATION
// ======================================================

function durationText(months: number): string {
  if (![1, 3, 6].includes(months)) {
    throw new Error(
      "Internship duration must be 1, 3 or 6 months."
    );
  }

  return `${months}-Month`;
}

// ======================================================
// 8. DYNAMIC DOMAIN DESCRIPTION
// ======================================================

function getDomainDescription(program: string): string {
  const domain = safe(program).toLowerCase();

  const descriptions: Record<string, string> = {
    "full stack developer":
      "contributing to live client full-stack web application development",

    "full stack development":
      "contributing to live client full-stack web application development",

    "web development":
      "contributing to live client web application development",

    "frontend development":
      "developing responsive and user-friendly web interfaces",

    "backend development":
      "developing backend services, APIs and database-driven applications",

    "artificial intelligence":
      "developing practical artificial intelligence solutions",

    "ai/ml":
      "developing artificial intelligence and machine learning solutions",

    "aiml":
      "developing artificial intelligence and machine learning solutions",

    "machine learning":
      "building and evaluating machine learning models",

    "data science":
      "performing data analysis, processing and predictive modelling",

    "data analytics":
      "performing data analysis, visualization and reporting",

    "python development":
      "developing Python-based software applications",

    "java development":
      "developing Java-based software applications",

    "android development":
      "developing Android mobile applications",

    "app development":
      "designing and developing software applications",

    "software development":
      "designing, developing and testing software applications",

    "cyber security":
      "learning and applying cybersecurity practices and techniques",

    "cybersecurity":
      "learning and applying cybersecurity practices and techniques",

    "cloud computing":
      "working with cloud computing technologies and services",

    "devops":
      "working with software development and deployment automation",

    "ui/ux design":
      "designing user interfaces and improving user experiences",

    "digital marketing":
      "implementing digital marketing strategies and campaigns",
  };

  // Exact matching.
  if (descriptions[domain]) {
    return descriptions[domain];
  }

  // Partial matching for different domain titles.
  if (
    domain.includes("full stack") ||
    domain.includes("fullstack")
  ) {
    return descriptions["full stack development"];
  }

  if (
    domain.includes("ai/ml") ||
    domain.includes("aiml") ||
    domain.includes("machine learning")
  ) {
    return descriptions["machine learning"];
  }

  if (domain.includes("artificial intelligence")) {
    return descriptions["artificial intelligence"];
  }

  if (domain.includes("frontend")) {
    return descriptions["frontend development"];
  }

  if (domain.includes("backend")) {
    return descriptions["backend development"];
  }

  if (domain.includes("web")) {
    return descriptions["web development"];
  }

  if (
    domain.includes("android") ||
    domain.includes("mobile")
  ) {
    return descriptions["android development"];
  }

  if (
    domain.includes("cyber") ||
    domain.includes("security")
  ) {
    return descriptions["cyber security"];
  }

  if (domain.includes("cloud")) {
    return descriptions["cloud computing"];
  }

  if (domain.includes("devops")) {
    return descriptions["devops"];
  }

  if (domain.includes("data")) {
    return descriptions["data science"];
  }

  if (domain.includes("python")) {
    return descriptions["python development"];
  }

  if (domain.includes("java")) {
    return descriptions["java development"];
  }

  if (domain.includes("marketing")) {
    return descriptions["digital marketing"];
  }

  if (
    domain.includes("ui/ux") ||
    domain.includes("ui ux")
  ) {
    return descriptions["ui/ux design"];
  }

  // Generic fallback for newly added internship domains.
  return `gaining practical experience in ${safe(program)}`;
}

// ======================================================
// 9. DYNAMIC CERTIFICATE PARAGRAPH
// ======================================================

function buildCompletionParagraph(d: CertData): string {
  const duration = durationText(d.durationMonths);
  const mode = modeText(d.mode);
  const program = safe(d.program);

  // Backward-compatible default: existing records without a type
  // are treated as internships until the admin selects a type.
  const certificateType = d.certificateType ?? "INTERNSHIP";

  const certificateLabel =
    certificateType === "TRAINING"
      ? "Industrial Training"
      : "Internship";

  const description = getDomainDescription(program);

  return (
    `has successfully completed a ${duration} ` +
    `${certificateLabel} (${mode}) ` +
    `in ${program} at ${COMPANY_NAME}, ` +
    `from ${fmt(d.startDate)} to ${fmt(d.endDate)}, ` +
    `${description}, ` +
    `and fulfilling all completion requirements.`
  );
}

// ======================================================
// 10. CERTIFICATE ISSUE DATE VALIDATION
// ======================================================

function getValidIssueDate(
  endDate: Date,
  requestedDate: Date
): Date {
  if (
    !isValidDate(endDate) ||
    !isValidDate(requestedDate)
  ) {
    throw new Error("Invalid certificate issue date.");
  }

  const minimumDate = new Date(
    Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth(),
      endDate.getUTCDate() + 1
    )
  );

  const requestedDay = Date.UTC(
    requestedDate.getUTCFullYear(),
    requestedDate.getUTCMonth(),
    requestedDate.getUTCDate()
  );

  return requestedDay >= minimumDate.getTime()
    ? requestedDate
    : minimumDate;
}

// ======================================================
// 11. CERTIFICATE INPUT VALIDATION
// ======================================================

function validateCertificateData(d: CertData): void {
  if (!d || typeof d !== "object") {
    throw new Error("Certificate data is required.");
  }

  if (!safe(d.certificateId)) {
    throw new Error("Certificate ID is required.");
  }

  if (!safe(d.name)) {
    throw new Error("Student name is required.");
  }

  if (!safe(d.program)) {
    throw new Error("Internship domain is required.");
  }

  if (
    d.certificateType !== undefined &&
    !["TRAINING", "INTERNSHIP"].includes(d.certificateType)
  ) {
    throw new Error(
      'Invalid certificate type. Use "TRAINING" or "INTERNSHIP".'
    );
  }

  if (
    !Number.isInteger(d.durationMonths) ||
    ![1, 3, 6].includes(d.durationMonths)
  ) {
    throw new Error(
      "Internship duration must be 1, 3 or 6 months."
    );
  }

  if (
    !["ONLINE", "OFFLINE", "PROJECT_BASED"].includes(
      String(d.mode).trim().toUpperCase()
    )
  ) {
    throw new Error("Invalid internship mode.");
  }

  if (
    !isValidDate(d.startDate) ||
    !isValidDate(d.endDate) ||
    !isValidDate(d.issuedAt)
  ) {
    throw new Error("Invalid internship dates.");
  }

  if (d.startDate.getTime() >= d.endDate.getTime()) {
    throw new Error(
      "Internship end date must be after start date."
    );
  }

  let verificationUrl: URL;

  try {
    verificationUrl = new URL(d.verifyUrl);
  } catch {
    throw new Error("Invalid certificate verification URL.");
  }

  if (
    !["http:", "https:"].includes(
      verificationUrl.protocol
    )
  ) {
    throw new Error(
      "Certificate verification URL must use HTTP or HTTPS."
    );
  }
}

// ======================================================
// 12. CENTERED TEXT HELPER
// ======================================================

function center(
  doc: PDFKit.PDFDocument,
  text: string,
  y: number,
  font: string,
  size: number,
  color: string,
  spacing = 0
): void {
  doc
    .font(font)
    .fontSize(size)
    .fillColor(color)
    .text(text, 0, y, {
      width: doc.page.width,
      align: "center",
      characterSpacing: spacing,
      lineBreak: false,
    });
}

// ======================================================
// 13. CUSTOM CENTERED TEXT HELPER
// ======================================================

function center2(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  width: number,
  font: string,
  size: number,
  color: string
): void {
  doc
    .font(font)
    .fontSize(size)
    .fillColor(color)
    .text(text, x, y, {
      width,
      align: "center",
      lineBreak: false,
    });
}

// ======================================================
// 14. CIRCULAR SEAL TEXT
// ======================================================

function ring(
  doc: PDFKit.PDFDocument,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  top: boolean,
  fontSize: number
): void {
  doc
    .font("Helvetica-Bold")
    .fontSize(fontSize);

  const characters = [...text];

  const steps = characters.map(
    (character) =>
      (doc.widthOfString(character) + 1.1) / radius
  );

  const total = steps.reduce(
    (a, b) => a + b,
    0
  );

  let angle = -total / 2;

  characters.forEach((character, index) => {
    const mid = angle + steps[index] / 2;

    angle += steps[index];

    const width = doc.widthOfString(character);

    doc.save();

    if (top) {
      doc.translate(
        cx + radius * Math.sin(mid),
        cy - radius * Math.cos(mid)
      );

      doc.rotate((mid * 180) / Math.PI);
    } else {
      doc.translate(
        cx + radius * Math.sin(mid),
        cy + radius * Math.cos(mid)
      );

      doc.rotate((-mid * 180) / Math.PI);
    }

    doc.text(
      character,
      -width / 2,
      -0.718 * fontSize,
      {
        lineBreak: false,
      }
    );

    doc.restore();
  });
}

// ======================================================
// 15. OFFICIAL YDS COMPANY SEAL
// ======================================================

function stamp(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number
): void {
  const radius = 66;

  doc.save();

  doc.opacity(0.88);

  doc
    .fillColor(INK)
    .strokeColor(INK);

  // Outer circle.
  doc
    .circle(cx, cy, radius)
    .lineWidth(2.6)
    .stroke();

  // Inner circles.
  doc
    .circle(cx, cy, radius - 4.5)
    .lineWidth(0.8)
    .stroke();

  doc
    .circle(cx, cy, radius - 30)
    .lineWidth(0.8)
    .stroke();

  // Circular text.
  ring(
    doc,
    "YASIN DIGITAL SOLUTIONS",
    cx,
    cy,
    41.5,
    true,
    6.6
  );

  ring(
    doc,
    "OFFICIAL SEAL",
    cx,
    cy,
    54,
    false,
    6.2
  );

  // Center logo text.
  doc
    .font("Helvetica-Bold")
    .fontSize(19)
    .fillColor(INK)
    .text("YDS", cx - 30, cy - 7, {
      width: 60,
      align: "center",
      lineBreak: false,
    });

  // Side dots.
  for (const side of [-1, 1]) {
    doc
      .circle(cx + side * 48.5, cy, 1.7)
      .fill(INK);
  }

  doc.restore();
}

// ======================================================
// 16. MAIN CERTIFICATE PDF GENERATOR
// ======================================================

export async function buildCertificatePdf(
  d: CertData
): Promise<Buffer> {

  // ------------------------------------------
  // Validate certificate data.
  // ------------------------------------------

  validateCertificateData(d);

  const certificateId = safe(d.certificateId);

  const candidateName = safe(d.name);

  const program = safe(d.program);

  const signatory = safe(
    d.signatoryName || DEFAULT_SIGNATORY
  );

  const signatoryTitle = safe(
    d.signatoryTitle || DEFAULT_SIGNATORY_TITLE
  );

  if (!signatory || !signatoryTitle) {
    throw new Error("Invalid signatory information.");
  }

  // ------------------------------------------
  // Validate issue date.
  // ------------------------------------------

  const issuedAt = getValidIssueDate(
    d.endDate,
    d.issuedAt
  );

  // ------------------------------------------
  // Generate QR verification code.
  // ------------------------------------------

  const qr = await QRCode.toBuffer(d.verifyUrl, {
    margin: 1,
    width: 400,
    errorCorrectionLevel: "M",
    color: {
      dark: NAVY,
      light: "#FFFFFF",
    },
  });

  // ------------------------------------------
  // Check company logo.
  // ------------------------------------------

  const hasLogo =
    fs.existsSync(LOGO_PATH) &&
    fs.statSync(LOGO_PATH).isFile();

  // ------------------------------------------
  // Check founder signature.
  // ------------------------------------------

  const hasSignature =
    fs.existsSync(SIGNATURE_PATH) &&
    fs.statSync(SIGNATURE_PATH).isFile();

  // ------------------------------------------
  // Generate dynamic paragraph.
  // ------------------------------------------

  const body = buildCompletionParagraph(d);

  // ------------------------------------------
  // Generate PDF.
  // ------------------------------------------

  return new Promise<Buffer>((resolve, reject) => {
    try {
      const doc = new PDFDocument({
        size: "A4",
        layout: "landscape",
        margin: 0,
        info: {
          // Keep unchanged certificate bytes stable across provider retries.
          CreationDate: d.issuedAt,
          Title: `Certificate ${certificateId}`,
          Author: COMPANY_NAME,
          Subject: `${program} ${
            (d.certificateType ?? "INTERNSHIP") === "TRAINING"
              ? "Industrial Training"
              : "Internship"
          } Certificate`,
          Creator: COMPANY_NAME,
        },
      });

      const chunks: Buffer[] = [];

      doc.on("data", (chunk: Buffer) => {
        chunks.push(chunk);
      });

      doc.on("end", () => {
        resolve(Buffer.concat(chunks));
      });

      doc.on("error", (error: Error) => {
        reject(error);
      });

      const W = doc.page.width;

      const H = doc.page.height;

      // ==========================================
      // 1. CERTIFICATE FRAME
      // ==========================================

      doc
        .rect(16, 16, W - 32, H - 32)
        .lineWidth(3.5)
        .stroke(NAVY);

      doc
        .rect(25, 25, W - 50, H - 50)
        .lineWidth(1)
        .stroke(LIGHT);

      const corners: Array<[number, number]> = [
        [25, 25],
        [W - 25, 25],
        [25, H - 25],
        [W - 25, H - 25],
      ];

      for (const [x, y] of corners) {
        doc
          .circle(x, y, 5)
          .fill(BLUE);
      }

      // ==========================================
      // 2. YDS COMPANY LOGO
      // ==========================================

      if (hasLogo) {
        doc.image(LOGO_PATH, 42, 34, {
          fit: [52, 52],
          align: "center",
          valign: "center",
        });
      }

      // ==========================================
      // 3. COMPANY HEADER
      // ==========================================

      center(
        doc,
        COMPANY_NAME.toUpperCase(),
        46,
        "Helvetica-Bold",
        21,
        NAVY,
        3
      );

      center(
        doc,
        `${COMPANY_ADDRESS} | Udyam Reg: ${UDYAM_NUMBER}`,
        73,
        "Helvetica",
        8,
        GREY
      );

      doc
        .moveTo(W / 2 - 105, 96)
        .lineTo(W / 2 + 105, 96)
        .lineWidth(1.2)
        .stroke(LIGHT);

      // ==========================================
      // 4. CERTIFICATE TITLE
      // ==========================================

      center(
        doc,
        "CERTIFICATE",
        116,
        "Times-Bold",
        42,
        BLUE,
        7
      );

      center(
        doc,
        "OF COMPLETION",
        165,
        "Helvetica",
        13,
        NAVY,
        6
      );

      // ==========================================
      // 5. CANDIDATE NAME
      // ==========================================

      center(
        doc,
        "This is to certify that",
        201,
        "Times-Italic",
        14,
        GREY
      );

      let nameSize = 36;

      doc
        .font("Times-BoldItalic")
        .fontSize(nameSize);

      while (
        doc.widthOfString(candidateName) > W - 200 &&
        nameSize > 18
      ) {
        nameSize -= 2;
        doc.fontSize(nameSize);
      }

      center(
        doc,
        candidateName,
        225,
        "Times-BoldItalic",
        nameSize,
        NAVY
      );

      doc
        .moveTo(W / 2 - 230, 273)
        .lineTo(W / 2 + 230, 273)
        .lineWidth(0.8)
        .stroke(GREY);

      // ==========================================
      // 6. DYNAMIC INTERNSHIP COMPLETION DETAILS
      // ==========================================

      doc
        .font("Times-Roman")
        .fontSize(13)
        .fillColor(NAVY)
        .text(body, 100, 290, {
          width: W - 200,
          align: "center",
          lineGap: 4,
        });

      // ==========================================
      // 7. BOTTOM VERIFICATION SECTION
      // ==========================================

      const by = 410;

      // QR code.
      doc.image(qr, 58, by, {
        width: 92,
        height: 92,
      });

      doc
        .font("Helvetica")
        .fontSize(7)
        .fillColor(GREY)
        .text("SCAN TO VERIFY", 58, by + 95, {
          width: 92,
          align: "center",
          lineBreak: false,
          characterSpacing: 0.8,
        });

      const tx = 162;

      // Certificate ID.
      doc
        .font("Helvetica")
        .fontSize(7.5)
        .fillColor(GREY)
        .text("CERTIFICATE ID", tx, by + 6, {
          lineBreak: false,
        });

      doc
        .font("Helvetica-Bold")
        .fontSize(12)
        .fillColor(NAVY)
        .text(certificateId, tx, by + 17, {
          width: 190,
          lineBreak: false,
          ellipsis: true,
        });

      // Issue date.
      doc
        .font("Helvetica")
        .fontSize(7.5)
        .fillColor(GREY)
        .text("ISSUED ON", tx, by + 40, {
          lineBreak: false,
        });

      doc
        .font("Helvetica-Bold")
        .fontSize(10)
        .fillColor(NAVY)
        .text(fmt(issuedAt), tx, by + 51, {
          lineBreak: false,
        });

      // Verification URL.
      doc
        .font("Helvetica")
        .fontSize(7.5)
        .fillColor(GREY)
        .text("VERIFY ONLINE", tx, by + 70, {
          lineBreak: false,
        });

      doc
        .font("Helvetica")
        .fontSize(6.8)
        .fillColor(BLUE)
        .text(d.verifyUrl, tx, by + 81, {
          width: 190,
          height: 20,
          ellipsis: true,
        });

      // ==========================================
      // 8. OFFICIAL YDS COMPANY SEAL
      // ==========================================

      stamp(
        doc,
        W / 2 + 30,
        by + 52
      );

      // ==========================================
      // 9. FOUNDER & PROPRIETOR SIGNATURE
      // ==========================================

      const signatureWidth = 170;

      const sx = W - 58 - signatureWidth;

      const sy = by + 62;

      let signatureLoaded = false;

      if (hasSignature) {
        try {
          doc.image(
            SIGNATURE_PATH,
            sx,
            sy - 52 + 3,
            {
              fit: [signatureWidth, 52],
              align: "center",
              valign: "bottom",
            }
          );

          signatureLoaded = true;
        } catch (error) {
          console.warn(
            "Unable to load founder signature:",
            error
          );
        }
      }

      // Text fallback when signature is unavailable.
      if (!signatureLoaded) {
        center2(
          doc,
          signatory,
          sx,
          sy - 22,
          signatureWidth,
          "Times-BoldItalic",
          15,
          NAVY
        );
      }

      // Signature line.
      doc
        .moveTo(sx, sy)
        .lineTo(sx + signatureWidth, sy)
        .lineWidth(0.9)
        .stroke(NAVY);

      let ty = sy + 6;

      if (signatureLoaded) {
        center2(
          doc,
          signatory,
          sx,
          ty,
          signatureWidth,
          "Helvetica-Bold",
          10,
          NAVY
        );

        ty += 14;
      }

      // Founder designation.
      center2(
        doc,
        signatoryTitle,
        sx,
        ty,
        signatureWidth,
        "Helvetica-Bold",
        9.5,
        NAVY
      );

      // Company name.
      center2(
        doc,
        COMPANY_NAME,
        sx,
        ty + 14,
        signatureWidth,
        "Helvetica",
        8.5,
        GREY
      );

      // ==========================================
      // 10. CERTIFICATE FOOTER
      // ==========================================

      const verificationHost = new URL(d.verifyUrl).host;
      const footer =
        `This certificate can be verified by scanning the QR code ` +
        `or entering the certificate ID at the verification page. ` +
        `Udyam Registration: ${UDYAM_NUMBER}. ${verificationHost}`;

      doc
        .font("Helvetica")
        .fontSize(6.5)
        .fillColor(GREY)
        .text(footer, 45, H - 46, {
          width: W - 90,
          align: "center",
          lineBreak: false,
        });

      // ==========================================
      // 11. FINALIZE PDF
      // ==========================================

      doc.end();

    } catch (error) {
      reject(
        error instanceof Error
          ? error
          : new Error("Certificate PDF generation failed.")
      );
    }
  });
}

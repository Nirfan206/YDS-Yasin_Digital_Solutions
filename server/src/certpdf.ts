
import fs from "fs";
import path from "path";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";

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
  signatoryName?: string;
  signatoryTitle?: string;
};

const NAVY = "#0b1b3a";
const BLUE = "#1d5fe0";
const LIGHT = "#2b8cff";
const GREY = "#5a6b88";
const INK = "#1d3f9e";

const SIGNATURE_PATH = path.join(
  __dirname,
  "..",
  "assets",
  "director-signature.png"
);

const SIGNATURE_RATIO = 763 / 274;

const COMPANY_ADDRESS =
  "Kommuru, Guntur Dist., Andhra Pradesh - 522235";

const UDYAM_NUMBER = "UDYAM-AP-04-0114430";

const COMPANY_WEBSITE = "yasindigitalsolutions.com";

const DEFAULT_SIGNATORY = "Nanasana Irfan";
const DEFAULT_SIGNATORY_TITLE = "Founder & Proprietor";

const safe = (s: string) =>
  s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "")
    .replace(/\s+/g, " ")
    .trim();

const fmt = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

const modeText = (m: string) =>
  ({
    ONLINE: "Online",
    OFFLINE: "Offline",
    PROJECT_BASED: "Project-based",
  } as Record<string, string>)[m] || m.toLowerCase();

function getValidIssueDate(endDate: Date, requestedDate: Date): Date {
  const minimumDate = new Date(
    Date.UTC(
      endDate.getUTCFullYear(),
      endDate.getUTCMonth(),
      endDate.getUTCDate() + 1
    )
  );

  return requestedDate >= minimumDate
    ? requestedDate
    : minimumDate;
}

function center(
  doc: PDFKit.PDFDocument,
  text: string,
  y: number,
  font: string,
  size: number,
  color: string,
  spacing = 0
) {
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

function center2(
  doc: PDFKit.PDFDocument,
  text: string,
  x: number,
  y: number,
  w: number,
  font: string,
  size: number,
  color: string
) {
  doc
    .font(font)
    .fontSize(size)
    .fillColor(color)
    .text(text, x, y, {
      width: w,
      align: "center",
      lineBreak: false,
    });
}

function ring(
  doc: PDFKit.PDFDocument,
  text: string,
  cx: number,
  cy: number,
  radius: number,
  top: boolean,
  fs: number
) {
  doc.font("Helvetica-Bold").fontSize(fs);

  const steps = [...text].map(
    (ch) => (doc.widthOfString(ch) + 1.1) / radius
  );

  const total = steps.reduce((a, b) => a + b, 0);
  let a = -total / 2;

  [...text].forEach((ch, i) => {
    const mid = a + steps[i] / 2;
    a += steps[i];

    const w = doc.widthOfString(ch);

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

    doc.text(ch, -w / 2, -0.718 * fs, {
      lineBreak: false,
    });

    doc.restore();
  });
}

function stamp(
  doc: PDFKit.PDFDocument,
  cx: number,
  cy: number
) {
  const r = 66;

  doc.save();

  doc.opacity(0.88).fillColor(INK).strokeColor(INK);

  doc.circle(cx, cy, r).lineWidth(2.6).stroke();
  doc.circle(cx, cy, r - 4.5).lineWidth(0.8).stroke();
  doc.circle(cx, cy, r - 30).lineWidth(0.8).stroke();

  ring(doc, "YASIN DIGITAL SOLUTIONS", cx, cy, 41.5, true, 6.6);
  ring(doc, "OFFICIAL SEAL", cx, cy, 54, false, 6.2);

  doc
    .font("Helvetica-Bold")
    .fontSize(19)
    .text("YDS", cx - 30, cy - 7, {
      width: 60,
      align: "center",
      lineBreak: false,
    });

  for (const sx of [-1, 1]) {
    doc.circle(cx + sx * 48.5, cy, 1.7).fill();
  }

  doc.restore();
}

export async function buildCertificatePdf(
  d: CertData
): Promise<Buffer> {

  // Validate issue date: always at least one day after completion.
  const issuedAt = getValidIssueDate(d.endDate, d.issuedAt);

  // Generate verification QR.
  const qr = await QRCode.toBuffer(d.verifyUrl, {
    margin: 1,
    width: 400,
    errorCorrectionLevel: "M",
    color: {
      dark: NAVY,
      light: "#FFFFFF",
    },
  });

  const hasSignature = fs.existsSync(SIGNATURE_PATH);

  return new Promise((resolve, reject) => {

    const doc = new PDFDocument({
      size: "A4",
      layout: "landscape",
      margin: 0,
      info: {
        Title: `Certificate ${d.certificateId}`,
        Author: "Yasin Digital Solutions",
        Subject: "Industrial Training Certificate of Completion",
      },
    });

    const chunks: Buffer[] = [];

    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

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

    for (const [x, y] of [
      [25, 25],
      [W - 25, 25],
      [25, H - 25],
      [W - 25, H - 25],
    ]) {
      doc.circle(x, y, 5).fill(BLUE);
    }

    // ==========================================
    // 2. HEADER SECTION
    // ==========================================

    center(
      doc,
      "YASIN DIGITAL SOLUTIONS",
      46,
      "Helvetica-Bold",
      21,
      NAVY,
      3
    );

    // Company address and Udyam registration.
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
    // 3. CERTIFICATE TITLE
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
    // 4. CANDIDATE NAME
    // ==========================================

    center(
      doc,
      "This is to certify that",
      201,
      "Times-Italic",
      14,
      GREY
    );

    const name = safe(d.name) || "Certificate Holder";

    let nameSize = 36;

    doc.font("Times-BoldItalic").fontSize(nameSize);

    while (
      doc.widthOfString(name) > W - 200 &&
      nameSize > 18
    ) {
      nameSize -= 2;
      doc.fontSize(nameSize);
    }

    center(
      doc,
      name,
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
    // 5. TRAINING COMPLETION PARAGRAPH
    // ==========================================

    const months = d.durationMonths;

    const body =
      `has successfully completed a ${months}-Month ` +
      `Industrial Training / Internship (${modeText(d.mode)}) ` +
      `in ${safe(d.program)} at Yasin Digital Solutions, ` +
      `from ${fmt(d.startDate)} to ${fmt(d.endDate)}, ` +
      `contributing to live client web application development ` +
      `and fulfilling all completion requirements.`;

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
    // 6. BOTTOM VERIFICATION SECTION
    // ==========================================

    const by = 410;

    // QR code.
    doc.image(qr, 58, by, {
      width: 92,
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
      .text(d.certificateId, tx, by + 17, {
        lineBreak: false,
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

    // Verification link.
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
      });

    // ==========================================
    // 7. OFFICIAL COMPANY SEAL
    // ==========================================

    stamp(doc, W / 2 + 30, by + 52);

    // ==========================================
    // 8. FOUNDER & PROPRIETOR SIGNATURE
    // ==========================================

    const sw = 170;
    const sx = W - 58 - sw;
    const sy = by + 62;

    const signatory = safe(
      d.signatoryName || DEFAULT_SIGNATORY
    );

    const signatoryTitle = safe(
      d.signatoryTitle || DEFAULT_SIGNATORY_TITLE
    );

    // Existing original signature image.
    if (hasSignature) {
      doc.image(
        SIGNATURE_PATH,
        sx,
        sy - 52 + 3,
        {
          fit: [sw, 52],
          align: "center",
          valign: "bottom",
        }
      );
    } else {
      center2(
        doc,
        signatory,
        sx,
        sy - 22,
        sw,
        "Times-BoldItalic",
        15,
        NAVY
      );
    }

    doc
      .moveTo(sx, sy)
      .lineTo(sx + sw, sy)
      .lineWidth(0.9)
      .stroke(NAVY);

    let ty = sy + 6;

    if (hasSignature) {
      center2(
        doc,
        signatory,
        sx,
        ty,
        sw,
        "Helvetica-Bold",
        10,
        NAVY
      );

      ty += 14;
    }

    center2(
      doc,
      signatoryTitle,
      sx,
      ty,
      sw,
      "Helvetica-Bold",
      9.5,
      NAVY
    );

    center2(
      doc,
      "Yasin Digital Solutions",
      sx,
      ty + 14,
      sw,
      "Helvetica",
      8.5,
      GREY
    );

    // ==========================================
    // 9. FOOTER
    // ==========================================

    const footer =
      `This certificate can be verified by scanning the QR code ` +
      `or entering the certificate ID at the verification page. ` +
      `Udyam Registration: ${UDYAM_NUMBER}. ` +
      `${COMPANY_WEBSITE}`;

    doc
      .font("Helvetica")
      .fontSize(6.5)
      .fillColor(GREY)
      .text(footer, 45, H - 46, {
        width: W - 90,
        align: "center",
        lineBreak: false,
      });

    doc.end();
  });
}

import PDFDocument from "pdfkit";
import QRCode from "qrcode";

export type CertData = {
  certificateId: string; name: string; program: string; mode: string; durationMonths: number;
  startDate: Date; endDate: Date; issuedAt: Date; verifyUrl: string; signatoryName?: string; signatoryTitle?: string;
};

const NAVY = "#0b1b3a", BLUE = "#1d5fe0", LIGHT = "#2b8cff", GREY = "#5a6b88", INK = "#1d3f9e";
// Built-in PDF fonts only cover Latin characters, so anything else is dropped rather than printed as garbage.
const safe = (s: string) => s.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, "").replace(/\s+/g, " ").trim();
const fmt = (d: Date) => d.toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
const modeText = (m: string) => ({ ONLINE: "online", OFFLINE: "offline", PROJECT_BASED: "project-based" } as Record<string, string>)[m] || m.toLowerCase();

function ring(doc: PDFKit.PDFDocument, text: string, cx: number, cy: number, radius: number, top: boolean, fs: number) {
  doc.font("Helvetica-Bold").fontSize(fs);
  const steps = [...text].map((ch) => (doc.widthOfString(ch) + 1.1) / radius);
  const total = steps.reduce((a, b) => a + b, 0);
  let a = -total / 2;
  [...text].forEach((ch, i) => {
    const mid = a + steps[i] / 2; a += steps[i];
    const w = doc.widthOfString(ch);
    doc.save();
    if (top) { doc.translate(cx + radius * Math.sin(mid), cy - radius * Math.cos(mid)); doc.rotate((mid * 180) / Math.PI); }
    else { doc.translate(cx + radius * Math.sin(mid), cy + radius * Math.cos(mid)); doc.rotate((-mid * 180) / Math.PI); }
    doc.text(ch, -w / 2, -0.718 * fs, { lineBreak: false });
    doc.restore();
  });
}

function stamp(doc: PDFKit.PDFDocument, cx: number, cy: number) {
  const r = 66;
  doc.save();
  doc.opacity(0.88).fillColor(INK).strokeColor(INK);
  doc.circle(cx, cy, r).lineWidth(2.6).stroke();
  doc.circle(cx, cy, r - 4.5).lineWidth(0.8).stroke();
  doc.circle(cx, cy, r - 30).lineWidth(0.8).stroke();
  ring(doc, "YASIN DIGITAL SOLUTIONS", cx, cy, 41.5, true, 6.6);
  ring(doc, "GUNTUR  \u2022  ANDHRA PRADESH", cx, cy, 54, false, 6.2);
  doc.font("Helvetica-Bold").fontSize(19).text("YDS", cx - 30, cy - 13, { width: 60, align: "center", lineBreak: false });
  doc.font("Helvetica").fontSize(6.4).text("ESTD. 2025", cx - 30, cy + 8, { width: 60, align: "center", lineBreak: false, characterSpacing: 1 });
  for (const sx of [-1, 1]) doc.circle(cx + sx * 48.5, cy, 1.7).fill();
  doc.restore();
}

export async function buildCertificatePdf(d: CertData): Promise<Buffer> {
  const qr = await QRCode.toBuffer(d.verifyUrl, { margin: 1, width: 400, errorCorrectionLevel: "M", color: { dark: NAVY, light: "#FFFFFF" } });
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", layout: "landscape", margin: 0,
      info: { Title: `Certificate ${d.certificateId}`, Author: "Yasin Digital Solutions", Subject: "Certificate of Completion" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c)); doc.on("end", () => resolve(Buffer.concat(chunks))); doc.on("error", reject);
    const W = doc.page.width, H = doc.page.height;
    const center = (t: string, y: number, font: string, size: number, color: string, spacing = 0) =>
      doc.font(font).fontSize(size).fillColor(color).text(t, 0, y, { width: W, align: "center", characterSpacing: spacing, lineBreak: false });

    // Frame
    doc.rect(16, 16, W - 32, H - 32).lineWidth(3.5).stroke(NAVY);
    doc.rect(25, 25, W - 50, H - 50).lineWidth(1).stroke(LIGHT);
    for (const [x, y] of [[25, 25], [W - 25, 25], [25, H - 25], [W - 25, H - 25]]) doc.circle(x, y, 5).fill(BLUE);

    // Header
    center("YASIN DIGITAL SOLUTIONS", 46, "Helvetica-Bold", 21, NAVY, 3);
    center("Guntur, Andhra Pradesh, India   |   Established 24 September 2025", 74, "Helvetica", 9.5, GREY);
    doc.moveTo(W / 2 - 90, 94).lineTo(W / 2 + 90, 94).lineWidth(1.2).stroke(LIGHT);

    // Title
    center("CERTIFICATE", 108, "Times-Bold", 42, BLUE, 7);
    center("OF COMPLETION", 157, "Helvetica", 13, NAVY, 6);

    // Body
    center("This is to certify that", 194, "Times-Italic", 14, GREY);
    const name = safe(d.name) || "Certificate Holder";
    let nameSize = 36; doc.font("Times-BoldItalic").fontSize(nameSize);
    while (doc.widthOfString(name) > W - 200 && nameSize > 18) { nameSize -= 2; doc.fontSize(nameSize); }
    center(name, 218, "Times-BoldItalic", nameSize, NAVY);
    doc.moveTo(W / 2 - 230, 266).lineTo(W / 2 + 230, 266).lineWidth(0.8).stroke(GREY);

    const months = `${d.durationMonths} month${d.durationMonths === 1 ? "" : "s"}`;
    const body = `has successfully completed the ${safe(d.program)} (${modeText(d.mode)}, ${months}) at Yasin Digital Solutions, from ${fmt(d.startDate)} to ${fmt(d.endDate)}, having fulfilled the completion requirements of the programme.`;
    doc.font("Times-Roman").fontSize(13.5).fillColor(NAVY).text(body, 110, 282, { width: W - 220, align: "center", lineGap: 4 });

    // Bottom: QR + details (left), stamp (centre), signature (right)
    const by = 410;
    doc.image(qr, 58, by, { width: 92 });
    doc.font("Helvetica").fontSize(7).fillColor(GREY).text("SCAN TO VERIFY", 58, by + 95, { width: 92, align: "center", lineBreak: false, characterSpacing: 0.8 });
    const tx = 162;
    doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text("CERTIFICATE ID", tx, by + 6, { lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(12).fillColor(NAVY).text(d.certificateId, tx, by + 17, { lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text("ISSUED ON", tx, by + 40, { lineBreak: false });
    doc.font("Helvetica-Bold").fontSize(10).fillColor(NAVY).text(fmt(d.issuedAt), tx, by + 51, { lineBreak: false });
    doc.font("Helvetica").fontSize(7.5).fillColor(GREY).text("VERIFY ONLINE", tx, by + 70, { lineBreak: false });
    doc.font("Helvetica").fontSize(6.8).fillColor(BLUE).text(d.verifyUrl, tx, by + 81, { width: 190 });

    stamp(doc, W / 2 + 30, by + 52);

    const sx = W - 58 - 170, sy = by + 62;
    if (d.signatoryName) center2(doc, safe(d.signatoryName), sx, sy - 22, 170, "Times-BoldItalic", 15, NAVY);
    doc.moveTo(sx, sy).lineTo(sx + 170, sy).lineWidth(0.9).stroke(NAVY);
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(NAVY).text(d.signatoryTitle ? safe(d.signatoryTitle) : "Authorized Signatory", sx, sy + 6, { width: 170, align: "center", lineBreak: false });
    doc.font("Helvetica").fontSize(8.5).fillColor(GREY).text("Yasin Digital Solutions", sx, sy + 20, { width: 170, align: "center", lineBreak: false });

    doc.font("Helvetica").fontSize(7).fillColor(GREY).text("This certificate can be verified by scanning the QR code or entering the certificate ID at the verification page. Udyam Registration: UDYAM-AP-04-0114430.", 60, H - 46, { width: W - 120, align: "center", lineBreak: false });
    doc.end();
  });
}
function center2(doc: PDFKit.PDFDocument, t: string, x: number, y: number, w: number, font: string, size: number, color: string) {
  doc.font(font).fontSize(size).fillColor(color).text(t, x, y, { width: w, align: "center", lineBreak: false });
}

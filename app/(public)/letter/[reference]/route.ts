import { NextResponse } from "next/server";

import {
  admissionLetterFileName,
  admissionLetterView,
  buildAdmissionLetterPdf,
} from "@/lib/admissions/pdf";
import { letterForDownload } from "@/lib/admissions/issue";
import { renderAdmissionLetterSvg } from "@/lib/admissions/letter-svg";

export const dynamic = "force-dynamic";

/**
 * Downloads an applicant's admission letter in SVG or PDF format.
 *
 * Public on purpose: an applicant has no portal account. Authority comes from a separate,
 * expiring download capability — never from the public QR verification token. The reference
 * alone is sequential (`APP/2026/0001`), so it is never sufficient.
 */

export async function GET(
  request: Request,
  { params }: { params: Promise<{ reference: string }> },
) {
  const { reference } = await params;
  const url = new URL(request.url);
  const token = url.searchParams.get("t") ?? "";
  const format = url.searchParams.get("format")?.toLowerCase();

  if (!reference || !token) {
    return NextResponse.json({ error: "This letter link is incomplete." }, { status: 400 });
  }

  const letter = await letterForDownload(decodeURIComponent(reference), token);
  if (!letter) {
    return NextResponse.json({ error: "This letter could not be found." }, { status: 404 });
  }

  const view = admissionLetterView({
    reference: letter.reference,
    printedName: letter.printedName,
    programName: letter.program.name,
    programCode: letter.program.code,
    campusName: letter.application.campus.name,
    issuedAt: letter.issuedAt,
    expiresAt: letter.expiresAt,
    requirements: letter.requirements,
    verifyToken: letter.verifyToken,
    programId: letter.application.programId,
    feeStructureUrl: letter.feeStructureUrl,
    bursaryFormUrl: letter.bursaryFormUrl,
  });

  const fileName = admissionLetterFileName(letter.reference);

  if (format === "pdf") {
    const pdfBytes = await buildAdmissionLetterPdf({
      reference: letter.reference,
      printedName: letter.printedName,
      programName: letter.program.name,
      programCode: letter.program.code,
      campusName: letter.application.campus.name,
      issuedAt: letter.issuedAt,
      expiresAt: letter.expiresAt,
      requirements: letter.requirements,
      verifyToken: letter.verifyToken,
      programId: letter.application.programId,
      feeStructureUrl: letter.feeStructureUrl,
      bursaryFormUrl: letter.bursaryFormUrl,
    });
    return new NextResponse(Buffer.from(pdfBytes), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "Content-Length": String(pdfBytes.byteLength),
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const svg = await renderAdmissionLetterSvg(view, { websiteUrl: publicOrigin() });
  return new NextResponse(svg, {
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      "Content-Disposition": `attachment; filename="${fileName.replace(/\.pdf$/, ".svg")}"`,
      "Content-Length": String(Buffer.byteLength(svg, "utf-8")),
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function publicOrigin() {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "");
  return configured || `http://localhost:${process.env.PORT ?? 3000}`;
}

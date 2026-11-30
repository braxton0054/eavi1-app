/**
 * Builds the exact admission-letter PDF that the public download route serves, so the
 * email and WhatsApp copies cannot drift from the document stored against the application.
 */

import type { LetterView } from "@/components/admissions/offer-letter";
import { site } from "@/lib/content/home";
import { feeStructureForProgram } from "@/lib/statements/fee-structure-data";
import { buildFeeStructureSvg } from "@/lib/statements/fee-structure";

import { assembleOfferLetter } from "./letter";
import { renderAdmissionLetterPdf, renderAdmissionLetterSvg } from "./letter-svg";

export type AdmissionLetterPdfInput = {
  reference: string;
  printedName: string;
  programName: string;
  programCode: string;
  campusName: string;
  issuedAt: Date;
  expiresAt: Date;
  requirements: string | null;
  verifyToken: string;
  programId: string;
  feeStructureUrl: string | null;
  bursaryFormUrl: string | null;
};

export function admissionLetterFileName(reference: string) {
  return `Admission-Letter-${reference.replace(/[^A-Za-z0-9]+/g, "-")}.pdf`;
}

function letterOrigin() {
  return site.url.replace(/\/$/, "");
}

export function admissionLetterView(input: AdmissionLetterPdfInput): LetterView {
  return {
    reference: input.reference,
    printedName: input.printedName,
    programName: input.programName,
    programCode: input.programCode,
    campusName: input.campusName,
    intakeLabel: "the next available intake",
    startDate: input.issuedAt,
    expiresAt: input.expiresAt,
    issuedOn: input.issuedAt,
    requirements: input.requirements,
    verificationUrl: `${letterOrigin()}/verify/${input.verifyToken}`,
    stamped: true,
  };
}

export async function buildAdmissionLetterPdf(input: AdmissionLetterPdfInput): Promise<Uint8Array> {
  const view = admissionLetterView(input);
  try {
    let feeStructurePdf: Uint8Array | null = null;
    try {
      const doc = await feeStructureForProgram(input.programId);
      if (doc) {
        const svg = buildFeeStructureSvg({ ...doc.input, logoUrl: `${letterOrigin()}/logo.png` });
        feeStructurePdf = await renderAdmissionLetterPdf(svg);
      }
    } catch {
      feeStructurePdf = null;
    }
    const assembled = await assembleOfferLetter(view, {
      feeStructureUrl: feeStructurePdf ? null : input.feeStructureUrl,
      feeStructurePdf,
      bursaryFormUrl: input.bursaryFormUrl,
    });
    return new Uint8Array(assembled.bytes);
  } catch {
    // Chromium can be unavailable on a small host; the plain A4 letter still goes out.
    const svg = await renderAdmissionLetterSvg(view, { websiteUrl: letterOrigin() });
    return renderAdmissionLetterPdf(svg);
  }
}

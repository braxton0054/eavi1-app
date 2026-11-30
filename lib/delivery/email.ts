/**
 * Transactional email delivery for issued application letters.
 *
 * The portal's SMTP app-password settings (MAIL_*) are the single email transport. The
 * letter is committed before this runs, so a mail outage never loses an application: the
 * letter remains in the register and the office can give the applicant its download link.
 */

import nodemailer from "nodemailer";

import { site } from "@/lib/content/home";

export type LetterDelivery = {
  ok: boolean;
  skipped?: boolean;
  reason?: string;
  id?: string;
  channel?: "smtp";
};

export type AdmissionLetterEmail = {
  to: string;
  fullName: string;
  reference: string;
  programName: string;
  campusName: string;
  token: string;
  expiresAt: Date;
  /** The same PDF the public download route serves. */
  pdf: Uint8Array | null;
  fileName: string;
};

const escapeHtml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character] ?? character);

function letterUrl(reference: string, token: string) {
  const origin = site.url.replace(/\/$/, "");
  return `${origin}/letter/${encodeURIComponent(reference)}?t=${encodeURIComponent(token)}&format=pdf`;
}

export async function sendAdmissionLetterEmail(input: AdmissionLetterEmail): Promise<LetterDelivery> {
  const host = process.env.MAIL_HOST?.trim();
  const user = process.env.MAIL_USERNAME?.trim();
  const password = process.env.MAIL_PASSWORD?.trim();
  const fromAddress = process.env.MAIL_FROM_ADDRESS?.trim();
  if (!host || !user || !password || !fromAddress) {
    return { ok: false, skipped: true, reason: "SMTP is not configured." };
  }

  const port = Number(process.env.MAIL_PORT ?? 587);
  const secure = process.env.MAIL_SECURE?.trim().toLowerCase() === "true" || port === 465;
  const fromName = process.env.MAIL_FROM_NAME?.trim() || site.name;
  const url = letterUrl(input.reference, input.token);
  const subject = `Your application acknowledgement — ${input.reference}`;
  const text = [
    `Hello ${input.fullName},`,
    "",
    `Your application to ${input.programName} at ${input.campusName} was received.`,
    `Reference: ${input.reference}`,
    "",
    "Your admission letter is attached as a PDF. You can also download it here:",
    url,
    "",
    "This letter confirms that your application was received. It is not an offer of a place.",
    `The link expires on ${input.expiresAt.toUTCString()}. Keep your reference safe.`,
    "",
    site.name,
  ].join("\n");
  const html = `<p>Hello ${escapeHtml(input.fullName)},</p>
<p>Your application to <strong>${escapeHtml(input.programName)}</strong> at ${escapeHtml(input.campusName)} was received.</p>
<p>Reference: <strong>${escapeHtml(input.reference)}</strong></p>
<p>Your admission letter is attached as a PDF. You can also <a href="${escapeHtml(url)}">download it here</a>.</p>
<p>This letter confirms that your application was received. It is not an offer of a place.</p>
<p>The link expires on ${escapeHtml(input.expiresAt.toUTCString())}. Keep your reference safe.</p>
<p>${escapeHtml(site.name)}</p>`;

  try {
    const transport = nodemailer.createTransport({
      host,
      port: Number.isFinite(port) ? port : 587,
      secure,
      auth: { user, pass: password },
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 15_000,
    });
    const result = await transport.sendMail({
      from: `"${fromName.replace(/["<>]/g, "")}" <${fromAddress}>`,
      to: input.to,
      subject,
      text,
      html,
      attachments: input.pdf
        ? [{
            filename: input.fileName,
            content: Buffer.from(input.pdf),
            contentType: "application/pdf",
          }]
        : [],
      headers: { "X-EAVI-Letter": input.reference, "X-EAVI-Channel": "application-letter" },
    });
    return { ok: true, channel: "smtp", id: result.messageId };
  } catch (cause) {
    return { ok: false, channel: "smtp", reason: cause instanceof Error ? cause.message : String(cause) };
  }
}

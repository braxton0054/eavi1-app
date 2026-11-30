/**
 * Offline check of the application-letter delivery adapters. It stubs the network and
 * SMTP transport, so no real email or WhatsApp message is sent.
 */

import nodemailer from "nodemailer";

import {
  relinkWhatsappSession,
  sendAdmissionLetterWhatsApp,
  whatsappPairingState,
} from "../lib/delivery/whatsapp";

let failures = 0;
const check = (label: string, ok: boolean, detail?: string) => {
  if (ok) console.log(`  ok   ${label}`);
  else { failures += 1; console.error(`  FAIL ${label}${detail ? ` — ${detail}` : ""}`); }
};

type FetchCall = { url: string; init: RequestInit };
const fetchCalls: FetchCall[] = [];
const smtpSends: Record<string, unknown>[] = [];
const originalFetch = globalThis.fetch;
const originalCreateTransport = nodemailer.createTransport;
const originalEnv = {
  OPENWA_API_KEY: process.env.OPENWA_API_KEY,
  OPENWA_API_URL: process.env.OPENWA_API_URL,
  NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  MAIL_HOST: process.env.MAIL_HOST,
  MAIL_PORT: process.env.MAIL_PORT,
  MAIL_SECURE: process.env.MAIL_SECURE,
  MAIL_USERNAME: process.env.MAIL_USERNAME,
  MAIL_PASSWORD: process.env.MAIL_PASSWORD,
  MAIL_FROM_NAME: process.env.MAIL_FROM_NAME,
  MAIL_FROM_ADDRESS: process.env.MAIL_FROM_ADDRESS,
};

function stubFetch(handler: (call: FetchCall) => Response) {
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const call = { url: String(input), init: init ?? {} };
    fetchCalls.push(call);
    return handler(call);
  }) as typeof fetch;
}

async function main() {
  nodemailer.createTransport = (() => ({
    sendMail: async (mail: Record<string, unknown>) => {
      smtpSends.push(mail);
      return { messageId: "smtp-1" };
    },
  })) as unknown as typeof nodemailer.createTransport;
  const { sendAdmissionLetterEmail } = await import("../lib/delivery/email");

  console.log("application letter delivery\n");

  process.env.NEXT_PUBLIC_SITE_URL = "https://eavi.test";
  process.env.MAIL_HOST = "smtp.test";
  process.env.MAIL_PORT = "587";
  process.env.MAIL_SECURE = "false";
  process.env.MAIL_USERNAME = "smtp-user";
  process.env.MAIL_PASSWORD = "app-password";
  process.env.MAIL_FROM_NAME = "East Africa Vision Institute";
  process.env.MAIL_FROM_ADDRESS = "admissions@eavi.test";

  const pdf = new Uint8Array(Buffer.from("%PDF-1.4 test letter"));
  const letter = {
    to: "applicant@eavi.test",
    fullName: "Test Applicant",
    reference: "APP/2026/0001",
    programName: "Diploma in ICT",
    campusName: "Main Campus",
    token: "private-token",
    expiresAt: new Date("2026-12-28T00:00:00Z"),
    pdf,
    fileName: "Admission-Letter-APP-2026-0001.pdf",
  };
  const email = await sendAdmissionLetterEmail(letter);
  const sent = smtpSends[0] ?? {};
  const attachments = Array.isArray(sent.attachments) ? sent.attachments : [];
  check("SMTP sends the letter", email.ok && email.channel === "smtp" && fetchCalls.length === 0);
  check("the email carries the private link", String(sent.html).includes("APP%2F2026%2F0001") && String(sent.html).includes("private-token"));
  check("the email uses the configured sender", String(sent.from).includes("admissions@eavi.test") && sent.to === letter.to);
  check("the email attaches the admission PDF", attachments.length === 1 && String((attachments[0] as { filename?: string }).filename).endsWith(".pdf"));

  process.env.OPENWA_API_KEY = "owa_test_key";
  process.env.OPENWA_API_URL = "http://gateway.test";
  fetchCalls.length = 0;
  stubFetch((call) => {
    if (call.url.endsWith("/api/sessions")) {
      return new Response(JSON.stringify([{ id: "session-1", name: "eavi-admissions", status: "ready", phone: "254700000000" }]), { status: 200 });
    }
    if (call.url.endsWith("/messages/send-document")) {
      return new Response(JSON.stringify({ messageId: "message-1" }), { status: 201 });
    }
    return new Response("{}", { status: 200 });
  });

  const whatsapp = await sendAdmissionLetterWhatsApp({
    phone: "254700000000",
    fullName: "Test Applicant",
    reference: "APP/2026/0001",
    token: "private-token",
    pdf,
    fileName: letter.fileName,
  });
  const sendCall = fetchCalls.find((call) => call.url.includes("/messages/send-document"));
  const sendBody = sendCall ? JSON.parse(String(sendCall.init.body)) : {};
  check("OpenWA sends the admission PDF", whatsapp.ok && Boolean(sendCall));
  check("the WhatsApp chat id is the applicant number", sendBody.chatId === "254700000000@c.us");
  check("the PDF is base64 with the right filename", sendBody.mimetype === "application/pdf" && sendBody.filename === letter.fileName && Buffer.from(String(sendBody.base64), "base64").equals(Buffer.from(pdf)));
  check("the WhatsApp send is idempotent", Boolean((sendCall?.init.headers as Record<string, string>)["Idempotency-Key"]));

  fetchCalls.length = 0;
  stubFetch((call) => {
    if (call.url.endsWith("/api/sessions")) {
      return new Response(JSON.stringify([{ id: "session-1", name: "eavi-admissions", status: "initializing" }]), { status: 200 });
    }
    return new Response(JSON.stringify({ message: "QR code is not ready yet. Please wait...", error: "Bad Request", statusCode: 400 }), { status: 400 });
  });
  const waiting = await whatsappPairingState();
  check(
    "a QR-not-ready response is shown as waiting, not as an error",
    waiting.status === "initializing" && waiting.qrCode === null &&
      Boolean(waiting.reason?.includes("still starting")) && !waiting.reason?.includes("OpenWA answered"),
    waiting.reason ?? undefined,
  );

  fetchCalls.length = 0;
  let sessionReads = 0;
  stubFetch((call) => {
    if (call.url.endsWith("/api/sessions")) {
      sessionReads += 1;
      return new Response(JSON.stringify([{
        id: "session-1",
        name: "eavi-admissions",
        status: sessionReads === 1 ? "ready" : "disconnected",
        phone: sessionReads === 1 ? "254700000000" : null,
      }]), { status: 200 });
    }
    if (call.url.endsWith("/logout")) return new Response("{}", { status: 200 });
    if (call.url.endsWith("/start")) return new Response("{}", { status: 200 });
    if (call.url.endsWith("/qr")) {
      return new Response(JSON.stringify({ qrCode: "data:image/png;base64,new", status: "qr_ready" }), { status: 200 });
    }
    return new Response("{}", { status: 200 });
  });
  const relinked = await relinkWhatsappSession();
  check(
    "relinking unlinks the current phone and returns a new QR",
    relinked.qrCode === "data:image/png;base64,new" &&
      fetchCalls.some((call) => call.url.endsWith("/logout")) &&
      Boolean(relinked.reason?.includes("Old number disconnected")),
    relinked.reason ?? undefined,
  );

  console.log(failures === 0 ? "\nAll delivery checks passed." : `\n${failures} check(s) failed.`);
  if (failures > 0) process.exitCode = 1;
}

main()
  .catch((error) => { console.error(error); process.exitCode = 1; })
  .finally(() => {
    globalThis.fetch = originalFetch;
    nodemailer.createTransport = originalCreateTransport;
    for (const [key, value] of Object.entries(originalEnv)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

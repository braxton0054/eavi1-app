import { NextResponse } from "next/server";

import { relinkWhatsappSession } from "@/lib/delivery/whatsapp";
import { requireSuperAdmin } from "@/lib/session";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Super-admin only: unlink the current WhatsApp device and return to QR pairing. */
export async function POST() {
  await requireSuperAdmin();
  return NextResponse.json(await relinkWhatsappSession(), {
    headers: { "Cache-Control": "private, no-store" },
  });
}

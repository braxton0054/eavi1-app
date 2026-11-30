"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import { AlertCircleIcon, CheckCircle2Icon, Loader2Icon, RefreshCwIcon } from "lucide-react";

import { StatusChip, type ChipTone } from "@/components/dashboard/status-chip";
import type { PairingState } from "@/lib/delivery/whatsapp";

const statusLabels: Record<string, string> = {
  ready: "Linked and sending",
  created: "Preparing the link",
  qr_ready: "Ready to scan",
  initializing: "Starting WhatsApp",
  authenticating: "Completing the link",
  disconnected: "Disconnected",
  failed: "Link failed",
  action_required: "Needs attention on the phone",
  unconfigured: "Not configured",
  unavailable: "Gateway unavailable",
};

const statusTones: Record<string, ChipTone> = {
  ready: "success",
  created: "info",
  qr_ready: "warning",
  initializing: "info",
  authenticating: "info",
  disconnected: "warning",
  failed: "danger",
  action_required: "warning",
  unconfigured: "warning",
  unavailable: "danger",
};

export function WhatsAppPairing({ initial }: { initial: PairingState }) {
  const [state, setState] = useState(initial);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);
  const [confirmRelink, setConfirmRelink] = useState(false);
  const [relinking, setRelinking] = useState(false);
  const [relinkError, setRelinkError] = useState<string | null>(null);

  const relink = useCallback(async () => {
    setRelinking(true);
    setRelinkError(null);
    try {
      const response = await fetch("/api/admin/whatsapp/relink", { method: "POST" });
      if (!response.ok) throw new Error("The link could not be removed.");
      setState((await response.json()) as PairingState);
      setConfirmRelink(false);
    } catch {
      setRelinkError("The number could not be disconnected. Try again.");
    } finally {
      setRelinking(false);
    }
  }, []);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp/state", { cache: "no-store" });
      if (!response.ok) throw new Error("The gateway state could not be read.");
      setState((await response.json()) as PairingState);
      setFailed(false);
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Stop polling once a QR is on screen: a code that changes every few seconds cannot be scanned.
    if (state.status === "ready" || state.qrCode) return;
    const timer = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(timer);
  }, [refresh, state.status, state.qrCode]);

  const ready = state.status === "ready";

  return (
    <div className="space-y-4 p-4">
      <div className="flex flex-wrap items-center gap-3">
        <StatusChip tone={statusTones[state.status] ?? "neutral"}>
          {statusLabels[state.status] ?? state.status}
        </StatusChip>
        {state.phone ? (
          <span className="text-sm tabular-nums text-eavi-muted-text">Linked phone: {state.phone}</span>
        ) : null}
      </div>

      <p aria-live="polite" className="text-sm text-eavi-muted-text">
        Session <span className="font-medium text-eavi-text">{state.sessionName}</span>.{" "}
        {state.qrCode
          ? "Scan this code now. It stays on screen until you ask for another one."
          : "Waiting for WhatsApp to prepare a code. This page refreshes automatically."}
      </p>

      {state.qrCode ? (
        <div className="flex justify-center rounded-xl border border-eavi-border bg-eavi-card p-4">
          <Image
            src={state.qrCode}
            alt="WhatsApp pairing QR code for the EAVI admissions number"
            width={240}
            height={240}
            unoptimized
            className="size-60"
            priority
          />
        </div>
      ) : null}

      {ready ? (
        <p className="flex items-center gap-2 rounded-lg bg-eavi-success-soft p-3 text-sm text-eavi-secondary-text">
          <CheckCircle2Icon aria-hidden className="size-5 shrink-0" />
          Application letters will also be sent over WhatsApp.
        </p>
      ) : null}

      {ready && !confirmRelink ? (
        <button
          type="button"
          onClick={() => { setRelinkError(null); setConfirmRelink(true); }}
          className="inline-flex min-h-11 items-center rounded-lg border border-eavi-destructive px-4 text-sm font-medium text-eavi-destructive transition-colors hover:bg-eavi-danger-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-eavi-destructive active:translate-y-px"
        >
          Disconnect and link another number
        </button>
      ) : null}

      {ready && confirmRelink ? (
        <div className="space-y-3 rounded-lg border border-eavi-destructive bg-eavi-danger-soft p-3">
          <p className="text-sm text-eavi-destructive">
            This unlinks {state.phone ?? "the current phone"} from EAVI. You will need to scan a new
            QR code with the phone you want to use.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => void relink()}
              disabled={relinking}
              aria-busy={relinking}
              className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-eavi-destructive px-4 text-sm font-medium text-eavi-card transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-eavi-destructive active:translate-y-px disabled:cursor-wait disabled:opacity-60"
            >
              {relinking ? <Loader2Icon aria-hidden className="size-4 animate-spin" /> : null}
              {relinking ? "Disconnecting" : "Disconnect this number"}
            </button>
            <button
              type="button"
              onClick={() => setConfirmRelink(false)}
              disabled={relinking}
              className="inline-flex min-h-11 items-center rounded-lg border border-eavi-border bg-eavi-card px-4 text-sm font-medium text-eavi-text transition-colors hover:bg-eavi-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-eavi-primary-text active:translate-y-px disabled:cursor-not-allowed disabled:opacity-60"
            >
              Keep this number
            </button>
          </div>
        </div>
      ) : null}

      {relinkError ? (
        <p role="alert" className="rounded-lg bg-eavi-danger-soft p-3 text-sm text-eavi-destructive">
          {relinkError}
        </p>
      ) : null}

      {!state.configured ? (
        <p className="flex items-start gap-2 rounded-lg bg-eavi-warn-soft p-3 text-sm text-eavi-warn-text">
          <AlertCircleIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
          {state.reason ?? "OPENWA_API_KEY is not set on the server."}
        </p>
      ) : null}

      {failed ? (
        <p role="alert" className="rounded-lg bg-eavi-danger-soft p-3 text-sm text-eavi-destructive">
          The gateway state could not be refreshed. Check that the OpenWA container is running.
        </p>
      ) : null}

      {state.reason && !state.configured ? null : state.reason ? (
        <p className="flex items-center gap-2 text-sm text-eavi-muted-text">
          {!ready ? <Loader2Icon aria-hidden className="size-4 animate-spin" /> : null}
          {state.reason}
        </p>
      ) : null}

      <button
        type="button"
        onClick={() => void refresh()}
        disabled={loading || relinking}
        aria-busy={loading}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-eavi-fill px-4 text-sm font-medium text-eavi-on-fill transition-colors hover:bg-eavi-fill-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-eavi-primary-text active:translate-y-px disabled:cursor-wait disabled:opacity-60"
      >
        <RefreshCwIcon aria-hidden className={loading ? "size-4 animate-spin" : "size-4"} />
        {loading ? "Checking the gateway" : state.qrCode ? "Get a new code" : "Check again"}
      </button>

      <p className="text-xs text-eavi-muted-text">
        On the phone, open WhatsApp → Settings → Linked devices → Link a device, then scan the code.
      </p>
    </div>
  );
}

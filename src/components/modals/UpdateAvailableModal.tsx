"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  ExternalLink,
  GitFork,
  Loader2,
  Sparkles,
} from "lucide-react";
import { Modal } from "./Modal";
import { useKasvyn } from "../KasvynProvider";
import { formatDateTimeInTimezone } from "@/lib/format";

export function UpdateAvailableModal() {
  const {
    state,
    updateInfo,
    updatePopupOpen,
    setUpdatePopupOpen,
    skipUpdateVersion,
    notify,
  } = useKasvyn();
  const [skipping, setSkipping] = useState(false);

  if (!updateInfo || !updateInfo.updateAvailable || !updateInfo.latestVersion) {
    return null;
  }

  const timezone = state?.settings.timezone ?? "Asia/Jakarta";

  async function handleSkip() {
    if (!updateInfo?.latestVersion) return;
    setSkipping(true);
    try {
      await skipUpdateVersion(updateInfo.latestVersion);
    } catch (err) {
      notify(
        "error",
        err instanceof Error ? err.message : "Could not save skipped version."
      );
    } finally {
      setSkipping(false);
    }
  }

  return (
    <Modal
      open={updatePopupOpen}
      onClose={() => !skipping && setUpdatePopupOpen(false)}
      title="New Kasvyn update available"
      description={`A newer release is available on GitHub (${updateInfo.repo}).`}
      maxWidthClass="max-w-lg"
    >
      <div className="space-y-4">
        {/* Version comparison strip */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E6E8F0] bg-[#F9FAFD] p-4">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#F0EEFC] text-[#6558D3]">
              <Sparkles className="h-5 w-5" />
            </span>
            <div>
              <p className="text-sm font-semibold text-[#111827]">
                {updateInfo.releaseName || `v${updateInfo.latestVersion}`}
              </p>
              {updateInfo.publishedAt && (
                <p className="text-xs text-[#6B7280]">
                  Published{" "}
                  {formatDateTimeInTimezone(updateInfo.publishedAt, timezone)}
                </p>
              )}
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-[#D8DCE8] bg-white px-3 py-1 text-xs font-semibold">
            <span className="text-[#6B7280]">v{updateInfo.currentVersion}</span>
            <ArrowUpRight className="h-3.5 w-3.5 text-[#6558D3]" />
            <span className="text-[#15803D]">v{updateInfo.latestVersion}</span>
          </div>
        </div>

        {/* Release Notes */}
        {updateInfo.releaseNotes && (
          <div>
            <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-[#6B7280]">
              What&apos;s new
            </p>
            <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-[12px] border border-[#E6E8F0] bg-white p-3.5 text-sm leading-relaxed text-[#374151]">
              {updateInfo.releaseNotes}
            </div>
          </div>
        )}

        {/* Fork / Vercel update tip */}
        <div className="flex items-start gap-2.5 rounded-[12px] border border-[#DBEAFE] bg-[#EFF6FF] p-3.5 text-xs leading-relaxed text-[#1E40AF]">
          <GitFork className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            <strong>Running a forked deployment on Vercel?</strong> Open your
            fork on GitHub and click <strong>Sync fork → Update branch</strong>.
            Vercel will automatically build and deploy{" "}
            <strong>v{updateInfo.latestVersion}</strong> while keeping your
            Supabase data intact.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col-reverse gap-2 pt-2 sm:flex-row sm:items-center sm:justify-between">
          <button
            type="button"
            disabled={skipping}
            onClick={handleSkip}
            className="min-h-[40px] rounded-[10px] px-3 text-xs font-medium text-[#6B7280] transition hover:bg-[#F3F4F6] hover:text-[#111827] disabled:opacity-50"
          >
            {skipping ? (
              <span className="inline-flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Skipping...
              </span>
            ) : (
              "Skip this version"
            )}
          </button>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              disabled={skipping}
              onClick={() => setUpdatePopupOpen(false)}
              className="ledger-btn-secondary"
            >
              Remind me later
            </button>
            <a
              href={updateInfo.releaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="ledger-btn-primary"
            >
              View release
              <ExternalLink className="h-4 w-4" />
            </a>
          </div>
        </div>
      </div>
    </Modal>
  );
}

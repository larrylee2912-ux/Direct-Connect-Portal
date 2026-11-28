/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.GOVERNANCE
 * TAG: LEEWAY.PORTAL.CONFIRM.MODAL
 *
 * 5WH:
 * WHAT = Reusable owner confirmation modal enforcing explicit human approval before dialing, email sending, or revoking paired devices.
 * WHY = Enforce LeeWay Standards R24 and communications approval gate before any external or cross-device mutation.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/components/ConfirmActionModal.tsx
 * WHEN = 2026-11-27
 * HOW = Renders accessible modal dialog showing action details, target recipient, and Cancel/Confirm controls.
 *
 * LICENSE = MIT
 */

import React from 'react';
import { ShieldAlert, X } from 'lucide-react';

interface ConfirmActionModalProps {
  open: boolean;
  title: string;
  description: string;
  details: Array<{ label: string; value: string }>;
  confirmLabel: string;
  danger?: boolean;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmActionModal: React.FC<ConfirmActionModalProps> = ({
  open,
  title,
  description,
  details,
  confirmLabel,
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
    >
      <div className="surface-panel w-full max-w-md rounded-2xl p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                danger
                  ? 'bg-red-50 text-red-700 dark:bg-red-950/60 dark:text-red-400'
                  : 'bg-blue-50 text-blue-700 dark:bg-blue-950/60 dark:text-blue-400'
              }`}
            >
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3
              id="confirm-modal-title"
              className="text-base font-semibold text-slate-900 dark:text-slate-100"
            >
              {title}
            </h3>
          </div>
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            aria-label="Cancel action"
            className="btn-hard min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
          {description}
        </p>

        <dl className="surface-subpanel mt-4 divide-y divide-slate-200 dark:divide-slate-800 rounded-xl px-4 py-2">
          {details.map((item) => (
            <div key={item.label} className="flex items-baseline justify-between gap-4 py-2 text-xs">
              <dt className="font-medium text-slate-500 dark:text-slate-400 shrink-0">
                {item.label}
              </dt>
              <dd className="font-mono text-slate-900 dark:text-slate-100 truncate text-right tabular-nums">
                {item.value}
              </dd>
            </div>
          ))}
        </dl>

        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="btn-hard min-h-[44px] rounded-lg px-4 py-2 text-sm font-semibold whitespace-nowrap"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={busy}
            className={`min-h-[44px] rounded-lg px-5 py-2 text-sm font-semibold whitespace-nowrap disabled:opacity-60 ${
              danger ? 'btn-hard-danger' : 'btn-hard-primary'
            }`}
          >
            {busy ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

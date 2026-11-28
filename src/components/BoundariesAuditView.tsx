/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.AUDIT
 * TAG: LEEWAY.PORTAL.BOUNDARIES.AUDIT.VIEW
 *
 * 5WH:
 * WHAT = Security boundaries, platform permission limitations, LeeWay governance authority status, and SHA-256 receipt ledger view.
 * WHY = Provide complete transparency on OS/browser limits, external authority status, and verifiable action receipts without fabricated compliance claims.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/components/BoundariesAuditView.tsx
 * WHEN = 2026-11-27
 * HOW = Renders clean solid governance cards and chronological SHA-256 receipts.
 *
 * LICENSE = MIT
 */

import React from 'react';
import { FileCheck2, Lock, Shield, Smartphone } from 'lucide-react';
import type { ActionReceipt, GovernanceStatusReport } from '../types/portal';

interface BoundariesAuditViewProps {
  governance: GovernanceStatusReport;
  receipts: ActionReceipt[];
}

export const BoundariesAuditView: React.FC<BoundariesAuditViewProps> = ({
  governance,
  receipts,
}) => {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="surface-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Platform Permission & Security Boundaries
            </h2>
          </div>

          <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <div className="py-3">
              <dt className="font-semibold text-slate-900 dark:text-slate-100">
                1. Phone Dialer Handoff (Browser / PWA vs Native Telecom)
              </dt>
              <dd className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                Companion tablets relay signed dial work orders over WebSocket to the Phone Bridge. The owner taps Launch Phone Dialer to invoke the phone's OS <span className="font-mono">tel:</span> intent. This portal does not transfer cellular call audio or control to the tablet; a configured gateway URL alone does not provide that capability.
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-semibold text-slate-900 dark:text-slate-100">
                2. Proton Mail Zero-Access Encryption Boundary
              </dt>
              <dd className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                Proton Mail provides no public third-party OAuth REST API because mailbox contents use zero-access encryption. Live Proton Mail sync/send operates through your local or host Proton Mail Bridge IMAP/SMTP interface.
              </dd>
            </div>
            <div className="py-3">
              <dt className="font-semibold text-slate-900 dark:text-slate-100">
                3. Auth, Session & Credential Isolation
              </dt>
              <dd className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">
                Device passports authenticate via HMAC-SHA256 verified Bearer tokens held in memory and HttpOnly cookies (no tokens in localStorage). Email secrets and OAuth tokens are encrypted at rest on the server using AES-256-GCM.
              </dd>
            </div>
          </dl>
        </section>

        <section className="surface-panel rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2.5">
            <Shield className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              LeeWay Governance & External Authority Status
            </h2>
          </div>

          <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">Creator Authority</dt>
              <dd className="font-medium text-slate-900 dark:text-slate-100 text-right">
                {governance.creatorAuthority}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">Formula Fabric Binding</dt>
              <dd
                className={`font-mono font-medium text-right ${
                  governance.formulaFabricConfigured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {governance.formulaFabricStatus}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">Receipt Authority</dt>
              <dd
                className={`font-mono font-medium text-right ${
                  governance.receiptAuthorityConfigured
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-amber-700 dark:text-amber-400'
                }`}
              >
                {governance.receiptAuthorityStatus}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">Independent Veritas Gate</dt>
              <dd className="font-mono font-medium text-amber-700 dark:text-amber-400 text-right">
                {governance.veritasStatus}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">Device MCP Gateway</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 text-right">
                {governance.deviceMcpGatewayConfigured ? 'CONFIGURED' : 'NOT_CONFIGURED'}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-3">
              <dt className="text-slate-600 dark:text-slate-400">OAuth Callback URI</dt>
              <dd className="font-mono text-slate-800 dark:text-slate-200 truncate text-right">
                {governance.oauthCallbackUrl}
              </dd>
            </div>
          </dl>
        </section>
      </div>

      <section className="surface-panel rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FileCheck2 className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              SHA-256 Action Receipt Ledger ({receipts.length})
            </h3>
          </div>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <Lock className="h-3.5 w-3.5" aria-hidden="true" />
            Append-only local evidence until external Receipt Authority is bound
          </span>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400">
                <th className="py-2.5 pr-4 font-semibold">Timestamp</th>
                <th className="py-2.5 pr-4 font-semibold">Action</th>
                <th className="py-2.5 pr-4 font-semibold">Summary</th>
                <th className="py-2.5 pr-4 font-semibold">SHA-256 Digest</th>
                <th className="py-2.5 font-semibold text-right">Receipt State</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {receipts.map((rcpt) => (
                <tr key={rcpt.id}>
                  <td className="py-3 pr-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {new Date(rcpt.createdAt).toLocaleTimeString()}
                  </td>
                  <td className="py-3 pr-4 font-mono font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                    {rcpt.actionType}
                  </td>
                  <td className="py-3 pr-4 text-slate-700 dark:text-slate-200">{rcpt.summary}</td>
                  <td className="py-3 pr-4 font-mono text-slate-600 dark:text-slate-400 whitespace-nowrap tabular-nums">
                    {rcpt.workOrderDigest.slice(0, 16)}…
                  </td>
                  <td className="py-3 font-mono text-right whitespace-nowrap text-amber-700 dark:text-amber-400">
                    {rcpt.truthStatus}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};

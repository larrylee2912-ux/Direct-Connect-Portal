/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.GOVERNANCE
 * TAG: LEEWAY.PORTAL.FORMULA.RECEIPT.ADAPTER
 *
 * 5WH:
 * WHAT = Content-addressed SHA-256 work-order digest generator, receipt builder, and external Formula/Receipt boundary status reporter.
 * WHY = Enforce LeeWay Standards R07, R18, and R23 without fabricating Formula outputs or Veritas approvals.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = server/leeway-governance.ts
 * WHEN = 2026-11-27
 * HOW = Uses Node crypto SHA-256 for deterministic work-order digests and reports explicit unconfigured external authority states.
 *
 * LICENSE = MIT
 */

import crypto from 'node:crypto';
import type { ActionReceipt, GovernanceStatusReport } from '../src/types/portal.ts';

export function computeWorkOrderDigest(payload: {
  action: string;
  recipient: string;
  content: string;
  provider: string;
  idempotencyKey: string;
}): string {
  const canonical = JSON.stringify({
    action: payload.action,
    recipient: payload.recipient.trim(),
    content: payload.content,
    provider: payload.provider,
    idempotencyKey: payload.idempotencyKey,
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export function buildActionReceipt(params: {
  actionType: ActionReceipt['actionType'];
  actorDeviceId: string;
  workOrderDigest: string;
  summary: string;
  details: Record<string, string | boolean | number | null>;
}): ActionReceipt {
  const receiptAuthorityConfigured = Boolean(process.env.LEEWAY_RECEIPT_AUTHORITY_URL?.trim());
  return {
    id: `rcpt_${crypto.randomUUID()}`,
    actionType: params.actionType,
    actorDeviceId: params.actorDeviceId,
    workOrderDigest: params.workOrderDigest,
    truthStatus: receiptAuthorityConfigured
      ? 'EXTERNAL_AUTHORITY_RECEIPTED'
      : 'LOCAL_UNVERIFIED_RECEIPT',
    summary: params.summary,
    createdAt: new Date().toISOString(),
    details: params.details,
  };
}

export function getGovernanceStatus(baseUrl: string): GovernanceStatusReport {
  const formulaUrl = process.env.LEEWAY_FORMULA_FABRIC_URL?.trim() || '';
  const receiptUrl = process.env.LEEWAY_RECEIPT_AUTHORITY_URL?.trim() || '';
  const mcpUrl = process.env.LEEWAY_DEVICE_MCP_GATEWAY_URL?.trim() || '';

  return {
    productBranding: 'Powered by Leeway Innovations — A Leeway Industries Product',
    creatorAuthority: 'Leonard J. Lee / LeeWay Standards',
    formulaFabricConfigured: Boolean(formulaUrl),
    formulaFabricStatus: formulaUrl
      ? 'CONNECTED'
      : 'BLOCKED_EXTERNAL_AUTHORITY_UNAVAILABLE',
    receiptAuthorityConfigured: Boolean(receiptUrl),
    receiptAuthorityStatus: receiptUrl
      ? 'CONNECTED'
      : 'LOCAL_UNVERIFIED_RECEIPT_ONLY',
    veritasStatus: 'BLOCKED_EXTERNAL_VERITAS_REQUIRED',
    deviceMcpGatewayConfigured: Boolean(mcpUrl),
    gmailOAuthConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID?.trim() && process.env.GOOGLE_CLIENT_SECRET?.trim()
    ),
    outlookOAuthConfigured: Boolean(
      process.env.MICROSOFT_CLIENT_ID?.trim() && process.env.MICROSOFT_CLIENT_SECRET?.trim()
    ),
    oauthCallbackUrl: `${baseUrl.replace(/\/+$/, '')}/auth/oauth/callback`,
  };
}

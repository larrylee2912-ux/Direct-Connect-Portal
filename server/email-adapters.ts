/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.EMAIL
 * TAG: LEEWAY.PORTAL.MULTIPROVIDER.ADAPTERS
 *
 * 5WH:
 * WHAT = Real multi-provider email adapters for Gmail (OAuth2/Gmail API), Outlook (Microsoft Graph), and Proton Mail Bridge / Custom IMAP & SMTP.
 * WHY = Provide unified multi-account email sync and sending inside LeeWay Portal while honoring provider auth and zero-access encryption boundaries.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = server/email-adapters.ts
 * WHEN = 2026-11-27
 * HOW = Uses ImapFlow + Mailparser + Nodemailer for IMAP/SMTP (including Proton Mail Bridge) and standard HTTPS fetch for Gmail REST and Microsoft Graph APIs.
 *
 * LICENSE = MIT
 */

import crypto from 'node:crypto';
import { ImapFlow } from 'imapflow';
import { simpleParser } from 'mailparser';
import nodemailer from 'nodemailer';
import type { EmailMessageRecord, EmailProviderId } from '../src/types/portal.ts';
import type { StoredEmailAccount, StoredEmailCredentials } from './store.ts';
import { decryptCredentials } from './store.ts';

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (
    lower === '169.254.169.254' ||
    lower.endsWith('.internal')
  ) {
    return true;
  }
  return false;
}

export function validateImapHost(provider: EmailProviderId, host: string): { valid: boolean; reason?: string } {
  const trimmed = host.trim();
  if (!trimmed || /[\s/\\]/.test(trimmed)) {
    return { valid: false, reason: 'Invalid mail host format.' };
  }
  if (isPrivateOrLoopbackHost(trimmed)) {
    return { valid: false, reason: 'Cloud metadata endpoints are blocked.' };
  }
  // Proton Mail Bridge intentionally runs on 127.0.0.1 / localhost on the user host
  if (provider !== 'proton-bridge' && (trimmed === '127.0.0.1' || trimmed === 'localhost' || trimmed === '::1')) {
    return { valid: false, reason: 'Loopback mail host is only permitted for Proton Mail Bridge.' };
  }
  return { valid: true };
}

export async function testAndSyncImapAccount(
  account: StoredEmailAccount,
  creds: StoredEmailCredentials,
  limit = 15
): Promise<{ messages: EmailMessageRecord[]; syncedAt: string }> {
  const host = creds.imapHost?.trim() || '';
  const port = creds.imapPort || (account.provider === 'proton-bridge' ? 1143 : 993);
  const secure = creds.imapSecure ?? (account.provider === 'proton-bridge' ? false : true);
  const user = creds.username || account.emailAddress;
  const pass = creds.password || '';

  const hostCheck = validateImapHost(account.provider, host);
  if (!hostCheck.valid) {
    throw new Error(hostCheck.reason);
  }

  const client = new ImapFlow({
    host,
    port,
    secure,
    auth: { user, pass },
    logger: false,
    tls:
      account.provider === 'proton-bridge'
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: true },
  });

  await client.connect();
  const messages: EmailMessageRecord[] = [];
  try {
    const lock = await client.getMailboxLock('INBOX');
    try {
      const status = await client.status('INBOX', { messages: true });
      const total = status && typeof status === 'object' ? (status.messages ?? 0) : 0;
      if (total > 0) {
        const startSeq = Math.max(1, total - limit + 1);
        for await (const msg of client.fetch(`${startSeq}:${total}`, {
          envelope: true,
          source: true,
          flags: true,
        })) {
          let bodyText = '';
          if (msg.source) {
            const parsed = await simpleParser(msg.source);
            bodyText = (parsed.text || parsed.html || '').toString().slice(0, 8000);
          }
          const from = msg.envelope?.from?.[0];
          const to = msg.envelope?.to?.[0];
          const seen = msg.flags?.has('\\Seen') ?? false;
          const flagged = msg.flags?.has('\\Flagged') ?? false;

          messages.push({
            id: `imap_${account.id}_${msg.uid}`,
            accountId: account.id,
            provider: account.provider,
            folder: 'inbox',
            fromName: from?.name || from?.address || 'Unknown Sender',
            fromAddress: from?.address || '',
            toAddress: to?.address || account.emailAddress,
            subject: msg.envelope?.subject || '(No Subject)',
            snippet: bodyText.replace(/\s+/g, ' ').trim().slice(0, 120),
            bodyText: bodyText || '(Empty message body)',
            receivedAt: msg.envelope?.date
              ? new Date(msg.envelope.date).toISOString()
              : new Date().toISOString(),
            unread: !seen,
            starred: flagged,
            isSandboxFixture: false,
          });
        }
      }
    } finally {
      lock.release();
    }
  } finally {
    await client.logout().catch(() => undefined);
  }

  return {
    messages: messages.reverse(),
    syncedAt: new Date().toISOString(),
  };
}

export async function sendSmtpEmail(
  account: StoredEmailAccount,
  creds: StoredEmailCredentials,
  payload: { toAddress: string; subject: string; bodyText: string }
): Promise<{ providerMessageId: string }> {
  const host = creds.smtpHost?.trim() || '';
  const port = creds.smtpPort || (account.provider === 'proton-bridge' ? 1025 : 465);
  const secure = creds.smtpSecure ?? port === 465;

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure,
    auth: {
      user: creds.username || account.emailAddress,
      pass: creds.password || '',
    },
    tls:
      account.provider === 'proton-bridge'
        ? { rejectUnauthorized: false }
        : { rejectUnauthorized: true },
  });

  const info = await transporter.sendMail({
    from: `"${account.displayName}" <${account.emailAddress}>`,
    to: payload.toAddress,
    subject: payload.subject,
    text: payload.bodyText,
  });

  return { providerMessageId: info.messageId || `smtp_${crypto.randomUUID()}` };
}

export async function syncGmailRestMessages(
  account: StoredEmailAccount,
  accessToken: string,
  limit = 12
): Promise<{ messages: EmailMessageRecord[]; syncedAt: string }> {
  const listRes = await fetch(
    `https://gmail.googleapis.com/gmail/v1/users/me/messages?maxResults=${limit}`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!listRes.ok) {
    throw new Error(`Gmail API list failed (${listRes.status})`);
  }
  const listJson = (await listRes.json()) as { messages?: Array<{ id: string }> };
  const ids = listJson.messages ?? [];
  const results: EmailMessageRecord[] = [];

  for (const item of ids.slice(0, limit)) {
    const detailRes = await fetch(
      `https://gmail.googleapis.com/gmail/v1/users/me/messages/${encodeURIComponent(item.id)}?format=metadata&metadataHeaders=From&metadataHeaders=To&metadataHeaders=Subject&metadataHeaders=Date`,
      { headers: { Authorization: `Bearer ${accessToken}` } }
    );
    if (!detailRes.ok) continue;
    const msg = (await detailRes.json()) as {
      id: string;
      snippet?: string;
      labelIds?: string[];
      internalDate?: string;
      payload?: { headers?: Array<{ name: string; value: string }> };
    };
    const headers = msg.payload?.headers ?? [];
    const getHeader = (n: string) =>
      headers.find((h) => h.name.toLowerCase() === n.toLowerCase())?.value ?? '';

    const fromRaw = getHeader('From');
    const fromMatch = fromRaw.match(/^(.*?)\s*<([^>]+)>$/);
    const labelIds = msg.labelIds ?? [];

    results.push({
      id: `gmail_${account.id}_${msg.id}`,
      accountId: account.id,
      provider: 'gmail',
      folder: labelIds.includes('SENT') ? 'sent' : 'inbox',
      fromName: fromMatch ? fromMatch[1].replace(/^"|"$/g, '') : fromRaw || 'Gmail Sender',
      fromAddress: fromMatch ? fromMatch[2] : fromRaw,
      toAddress: getHeader('To') || account.emailAddress,
      subject: getHeader('Subject') || '(No Subject)',
      snippet: msg.snippet || '',
      bodyText: msg.snippet || '(Open in Gmail for full MIME payload)',
      receivedAt: msg.internalDate
        ? new Date(Number(msg.internalDate)).toISOString()
        : new Date().toISOString(),
      unread: labelIds.includes('UNREAD'),
      starred: labelIds.includes('STARRED'),
      isSandboxFixture: false,
    });
  }

  return { messages: results, syncedAt: new Date().toISOString() };
}

export async function sendGmailRestEmail(
  account: StoredEmailAccount,
  accessToken: string,
  payload: { toAddress: string; subject: string; bodyText: string }
): Promise<{ providerMessageId: string }> {
  const mime = [
    `From: ${account.emailAddress}`,
    `To: ${payload.toAddress}`,
    `Subject: ${payload.subject}`,
    'Content-Type: text/plain; charset="UTF-8"',
    '',
    payload.bodyText,
  ].join('\r\n');

  const raw = Buffer.from(mime, 'utf8')
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  if (!res.ok) {
    throw new Error(`Gmail send failed (${res.status})`);
  }
  const data = (await res.json()) as { id?: string };
  return { providerMessageId: data.id || `gmail_${crypto.randomUUID()}` };
}

export async function syncOutlookGraphMessages(
  account: StoredEmailAccount,
  accessToken: string,
  limit = 12
): Promise<{ messages: EmailMessageRecord[]; syncedAt: string }> {
  const res = await fetch(
    `https://graph.microsoft.com/v1.0/me/messages?$top=${limit}&$select=id,subject,bodyPreview,from,toRecipients,receivedDateTime,isRead,flag`,
    { headers: { Authorization: `Bearer ${accessToken}` } }
  );
  if (!res.ok) {
    throw new Error(`Microsoft Graph sync failed (${res.status})`);
  }
  const json = (await res.json()) as {
    value?: Array<{
      id: string;
      subject?: string;
      bodyPreview?: string;
      receivedDateTime?: string;
      isRead?: boolean;
      flag?: { flagStatus?: string };
      from?: { emailAddress?: { name?: string; address?: string } };
      toRecipients?: Array<{ emailAddress?: { address?: string } }>;
    }>;
  };

  const messages: EmailMessageRecord[] = (json.value ?? []).map((m) => ({
    id: `outlook_${account.id}_${m.id}`,
    accountId: account.id,
    provider: 'outlook',
    folder: 'inbox',
    fromName: m.from?.emailAddress?.name || m.from?.emailAddress?.address || 'Outlook Sender',
    fromAddress: m.from?.emailAddress?.address || '',
    toAddress: m.toRecipients?.[0]?.emailAddress?.address || account.emailAddress,
    subject: m.subject || '(No Subject)',
    snippet: m.bodyPreview || '',
    bodyText: m.bodyPreview || '(Empty message body)',
    receivedAt: m.receivedDateTime || new Date().toISOString(),
    unread: !m.isRead,
    starred: m.flag?.flagStatus === 'flagged',
    isSandboxFixture: false,
  }));

  return { messages, syncedAt: new Date().toISOString() };
}

export async function sendOutlookGraphEmail(
  accessToken: string,
  payload: { toAddress: string; subject: string; bodyText: string }
): Promise<{ providerMessageId: string }> {
  const res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      message: {
        subject: payload.subject,
        body: { contentType: 'Text', content: payload.bodyText },
        toRecipients: [{ emailAddress: { address: payload.toAddress } }],
      },
      saveToSentItems: true,
    }),
  });
  if (!res.ok) {
    throw new Error(`Microsoft Graph sendMail failed (${res.status})`);
  }
  return { providerMessageId: `outlook_${crypto.randomUUID()}` };
}

export async function dispatchAccountSend(
  account: StoredEmailAccount,
  payload: { toAddress: string; subject: string; bodyText: string }
): Promise<{ providerMessageId: string; isSandboxFixture: boolean }> {
  if (account.authMode === 'sandbox-fixture') {
    return {
      providerMessageId: `sandbox_sent_${crypto.randomUUID()}`,
      isSandboxFixture: true,
    };
  }

  const creds = decryptCredentials(account.encryptedCredentials);
  if (!creds) {
    throw new Error('Stored credentials could not be decrypted. Re-authenticate the account.');
  }

  if (account.authMode === 'oauth2') {
    if (!creds.accessToken) {
      throw new Error('OAuth access token missing or expired. Re-connect account.');
    }
    if (account.provider === 'gmail') {
      const sent = await sendGmailRestEmail(account, creds.accessToken, payload);
      return { ...sent, isSandboxFixture: false };
    }
    if (account.provider === 'outlook') {
      const sent = await sendOutlookGraphEmail(creds.accessToken, payload);
      return { ...sent, isSandboxFixture: false };
    }
  }

  if (account.authMode === 'imap-smtp') {
    const sent = await sendSmtpEmail(account, creds, payload);
    return { ...sent, isSandboxFixture: false };
  }

  throw new Error(`Unsupported auth mode: ${account.authMode}`);
}

export async function syncAccountMessages(
  account: StoredEmailAccount
): Promise<{ messages: EmailMessageRecord[]; syncedAt: string }> {
  if (account.authMode === 'sandbox-fixture') {
    return { messages: [], syncedAt: new Date().toISOString() };
  }
  const creds = decryptCredentials(account.encryptedCredentials);
  if (!creds) {
    throw new Error('Stored credentials unavailable. Please reconnect account.');
  }

  if (account.authMode === 'oauth2') {
    if (!creds.accessToken) {
      throw new Error('OAuth access token missing or expired.');
    }
    if (account.provider === 'gmail') {
      return syncGmailRestMessages(account, creds.accessToken);
    }
    if (account.provider === 'outlook') {
      return syncOutlookGraphMessages(account, creds.accessToken);
    }
  }

  if (account.authMode === 'imap-smtp') {
    return testAndSyncImapAccount(account, creds);
  }

  throw new Error(`Unsupported auth mode: ${account.authMode}`);
}

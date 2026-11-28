/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.RUNTIME
 * TAG: LEEWAY.PORTAL.EXPRESS.WEBSOCKET.SERVER
 *
 * 5WH:
 * WHAT = Express HTTP + WebSocket server hosting device pairing, live Phone Bridge presence, remote dialer work-order relay, and multi-provider email APIs.
 * WHY = Serve as the authoritative real-time coordinator on port 3000 across paired phones, tablets, and desktops.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = server.ts
 * WHEN = 2026-11-27
 * HOW = Attaches ws WebSocketServer to the Node HTTP server, mounts Vite middlewares in dev or dist/ in production, and enforces Bearer device auth.
 *
 * LICENSE = MIT
 */

import 'dotenv/config';
import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import type {
  DeviceCapabilities,
  DevicePassport,
  DeviceRole,
  DialTruthState,
  DialWorkOrder,
  EmailProviderId,
  PlatformKind,
  PortalSnapshot,
} from './src/types/portal.ts';
import {
  dispatchAccountSend,
  syncAccountMessages,
  testAndSyncImapAccount,
} from './server/email-adapters.ts';
import {
  buildActionReceipt,
  computeWorkOrderDigest,
  getGovernanceStatus,
} from './server/leeway-governance.ts';
import { portalStore } from './server/store.ts';

const PORT = Number(process.env.PORT || 3000);
const APP_URL = process.env.APP_URL?.trim() || `http://localhost:${PORT}`;

interface AuthedSocket {
  ws: WebSocket;
  deviceId: string;
  bridgeGroupId: string;
}

const activeSockets = new Map<string, AuthedSocket>();
const oauthPendingStates = new Map<
  string,
  { provider: 'gmail' | 'outlook'; bridgeGroupId: string; deviceId: string; createdAt: number }
>();

function getSnapshot(device: DevicePassport): PortalSnapshot {
  const groupDevices = portalStore.getDevicesInGroup(device.bridgeGroupId);
  return {
    currentDevice: device,
    pairedDevices: groupDevices,
    activePhoneBridge: portalStore.getActivePhoneBridge(device.bridgeGroupId),
    dialOrders: portalStore.getDialOrders(device.bridgeGroupId),
    emailAccounts: portalStore.getEmailAccounts(device.bridgeGroupId),
    emailMessages: portalStore.getEmailMessages(device.bridgeGroupId),
    emailOutboxQueue: portalStore.getOutboxQueue(device.bridgeGroupId),
    receipts: portalStore.getReceipts(device.bridgeGroupId),
    governance: getGovernanceStatus(APP_URL),
  };
}

function broadcastToGroup(bridgeGroupId: string, event: string, payload: unknown): void {
  const message = JSON.stringify({ event, payload, timestamp: new Date().toISOString() });
  for (const conn of activeSockets.values()) {
    if (conn.bridgeGroupId === bridgeGroupId && conn.ws.readyState === WebSocket.OPEN) {
      conn.ws.send(message);
    }
  }
}

function flushQueuedDialOrdersToPhone(phoneDevice: DevicePassport): void {
  const queued = portalStore.getQueuedDialOrders(phoneDevice.bridgeGroupId);
  if (queued.length === 0) return;

  for (const order of queued) {
    const updated = portalStore.updateDialOrder(order.id, phoneDevice.bridgeGroupId, {
      state: 'AWAITING_OWNER_APPROVAL',
      targetPhoneDeviceId: phoneDevice.deviceId,
      queuedOffline: true,
    });
    if (updated) {
      portalStore.addReceipt(
        buildActionReceipt({
          actionType: 'DIAL_STATE_CHANGE',
          actorDeviceId: phoneDevice.deviceId,
          workOrderDigest: updated.workOrderDigest,
          summary: `Phone Bridge came online and received queued dial order for ${updated.phoneNumber}`,
          details: { orderId: updated.id, state: updated.state },
        })
      );
      broadcastToGroup(phoneDevice.bridgeGroupId, 'dial:order_updated', updated);
    }
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    out[key] = decodeURIComponent(val);
  }
  return out;
}

function resolveDeviceFromHeaders(
  headers: http.IncomingHttpHeaders
): DevicePassport | null {
  const authHeader = headers.authorization || '';
  const bearerToken = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const headerDeviceId = String(headers['x-device-id'] || '').trim();
  if (headerDeviceId && bearerToken) {
    const dev = portalStore.authenticateDevice(headerDeviceId, bearerToken);
    if (dev) return dev;
  }
  const cookies = parseCookies(headers.cookie);
  const rawCookie = cookies.leeway_device_session;
  if (rawCookie) {
    const dot = rawCookie.indexOf(':');
    if (dot > 0) {
      const cId = rawCookie.slice(0, dot);
      const cTok = rawCookie.slice(dot + 1);
      return portalStore.authenticateDevice(cId, cTok);
    }
  }
  return null;
}

function setDeviceSessionCookie(
  req: express.Request,
  res: express.Response,
  deviceId: string,
  deviceToken: string
): void {
  const isHttps =
    req.secure ||
    req.headers['x-forwarded-proto'] === 'https' ||
    APP_URL.startsWith('https://');
  const value = encodeURIComponent(`${deviceId}:${deviceToken}`);
  const attrs = [
    `leeway_device_session=${value}`,
    'Path=/',
    'HttpOnly',
    'Max-Age=2592000',
    isHttps ? 'SameSite=None' : 'SameSite=Lax',
    ...(isHttps ? ['Secure', 'Partitioned'] : []),
  ];
  res.setHeader('Set-Cookie', attrs.join('; '));
}

export async function createPortalServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  const allowedOrigins = new Set(
    (
      process.env.LEEWAY_ALLOWED_ORIGINS?.trim() ||
      'https://larrylee2912-ux.github.io,https://4citeb4u.github.io,http://127.0.0.1:3217,http://localhost:3217'
    )
      .split(',')
      .map((value) => value.trim().replace(/\/+$/, ''))
      .filter(Boolean),
  );
  app.use((req, res, next) => {
    const origin = req.headers.origin?.replace(/\/+$/, '');
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, x-device-id',
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  const requireDeviceAuth: express.RequestHandler = (req, res, next) => {
    const device = resolveDeviceFromHeaders(req.headers);
    if (!device) {
      res.status(401).json({ error: 'Unauthorized device passport or invalid device token.' });
      return;
    }
    (req as express.Request & { device: DevicePassport }).device = device;
    next();
  };

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'leeway-portal', timestamp: new Date().toISOString() });
  });

  // Restore existing HttpOnly paired device session across browser/PWA reloads
  app.get('/api/devices/session', (req, res) => {
    const device = resolveDeviceFromHeaders(req.headers);
    if (!device) {
      res.status(401).json({ authenticated: false });
      return;
    }
    res.json({ authenticated: true, snapshot: getSnapshot(device) });
  });

  // Register a new device passport (first visit on phone, tablet, or desktop)
  app.post('/api/devices/register', (req, res) => {
    const body = req.body as {
      deviceName?: string;
      role?: DeviceRole;
      platform?: PlatformKind;
      userAgentSummary?: string;
      capabilities?: DeviceCapabilities;
    };

    const role: DeviceRole = body.role === 'phone-bridge' ? 'phone-bridge' : 'companion';
    const platform: PlatformKind = body.platform || 'web';
    const capabilities: DeviceCapabilities = body.capabilities ?? {
      telUriHandoff: true,
      webNotifications: 'prompt',
      microphone: 'prompt',
      pwaInstalled: false,
      nativeBridgeAdapter: 'not-installed',
      browserOnline: true,
    };

    const { device, deviceToken } = portalStore.registerDevice({
      deviceName: body.deviceName || (role === 'phone-bridge' ? 'Primary Phone' : 'Companion Tablet'),
      role,
      platform,
      userAgentSummary: body.userAgentSummary || req.headers['user-agent'] || 'Browser Client',
      capabilities,
    });

    const digest = computeWorkOrderDigest({
      action: 'DEVICE_REGISTERED',
      recipient: device.deviceId,
      content: `${device.deviceName}:${device.role}:${device.platform}`,
      provider: 'leeway-device-bridge',
      idempotencyKey: device.deviceId,
    });

    portalStore.addReceipt(
      buildActionReceipt({
        actionType: 'DEVICE_REGISTERED',
        actorDeviceId: device.deviceId,
        workOrderDigest: digest,
        summary: `Registered ${device.deviceName} as ${device.role}`,
        details: { platform: device.platform, role: device.role },
      })
    );

    setDeviceSessionCookie(req, res, device.deviceId, deviceToken);
    res.status(201).json({
      deviceToken,
      snapshot: getSnapshot(device),
    });
  });

  // Fetch authoritative portal snapshot for an authenticated device
  app.get('/api/portal/snapshot', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    res.json(getSnapshot(device));
  });

  // Update device role or name
  app.patch('/api/devices/me', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const body = req.body as {
      deviceName?: string;
      role?: DeviceRole;
      capabilities?: Partial<DeviceCapabilities>;
    };

    const updated = portalStore.updateDeviceProfile(device.deviceId, body);
    if (!updated) {
      res.status(404).json({ error: 'Device not found.' });
      return;
    }

    if (body.role) {
      portalStore.addReceipt(
        buildActionReceipt({
          actionType: 'ROLE_CHANGED',
          actorDeviceId: updated.deviceId,
          workOrderDigest: computeWorkOrderDigest({
            action: 'ROLE_CHANGED',
            recipient: updated.deviceId,
            content: body.role,
            provider: 'leeway-device-bridge',
            idempotencyKey: `${updated.deviceId}-${Date.now()}`,
          }),
          summary: `${updated.deviceName} switched role to ${body.role}`,
          details: { role: body.role },
        })
      );
    }

    if (updated.role === 'phone-bridge' && updated.online) {
      flushQueuedDialOrdersToPhone(updated);
    }

    broadcastToGroup(updated.bridgeGroupId, 'devices:updated', {
      devices: portalStore.getDevicesInGroup(updated.bridgeGroupId),
      activePhoneBridge: portalStore.getActivePhoneBridge(updated.bridgeGroupId),
    });
    res.json({ device: updated, snapshot: getSnapshot(updated) });
  });

  // Generate 6-character pairing code
  app.post('/api/pairing/create', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const record = portalStore.createPairingCode(device);
    res.status(201).json(record);
  });

  // Claim a pairing code to join the issuer's bridge group
  app.post('/api/pairing/claim', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const { code } = req.body as { code?: string };
    if (!code?.trim()) {
      res.status(400).json({ error: 'Pairing code is required.' });
      return;
    }

    const oldGroupId = device.bridgeGroupId;
    const result = portalStore.claimPairingCode(device.deviceId, code);
    if ('error' in result) {
      res.status(400).json({ error: result.error });
      return;
    }

    // Update live WebSocket room membership
    const sock = activeSockets.get(device.deviceId);
    if (sock) {
      sock.bridgeGroupId = result.pairedGroupId;
    }

    portalStore.addReceipt(
      buildActionReceipt({
        actionType: 'DEVICE_PAIRED',
        actorDeviceId: result.device.deviceId,
        workOrderDigest: computeWorkOrderDigest({
          action: 'DEVICE_PAIRED',
          recipient: result.pairedGroupId,
          content: result.device.deviceId,
          provider: 'leeway-device-bridge',
          idempotencyKey: `${result.device.deviceId}-${result.pairedGroupId}`,
        }),
        summary: `${result.device.deviceName} paired into bridge group ${result.pairedGroupId}`,
        details: { bridgeGroupId: result.pairedGroupId, role: result.device.role },
      })
    );

    if (oldGroupId !== result.pairedGroupId) {
      broadcastToGroup(oldGroupId, 'devices:updated', {
        devices: portalStore.getDevicesInGroup(oldGroupId),
        activePhoneBridge: portalStore.getActivePhoneBridge(oldGroupId),
      });
    }
    broadcastToGroup(result.pairedGroupId, 'devices:updated', {
      devices: portalStore.getDevicesInGroup(result.pairedGroupId),
      activePhoneBridge: portalStore.getActivePhoneBridge(result.pairedGroupId),
    });

    if (result.device.role === 'phone-bridge' && result.device.online) {
      flushQueuedDialOrdersToPhone(result.device);
    }

    res.json({ snapshot: getSnapshot(result.device) });
  });

  // Revoke / unpair a device (Owner STOP / access revocation)
  app.delete('/api/devices/:targetDeviceId', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const targetId = String(req.params.targetDeviceId);
    if (targetId === device.deviceId) {
      res.status(400).json({ error: 'Cannot revoke the currently active device from itself.' });
      return;
    }

    const ok = portalStore.revokeDevice(device, targetId);
    if (!ok) {
      res.status(404).json({ error: 'Target device not found in this bridge group.' });
      return;
    }

    const sock = activeSockets.get(targetId);
    if (sock) {
      sock.ws.close(4001, 'Device pairing revoked by owner.');
      activeSockets.delete(targetId);
    }

    portalStore.addReceipt(
      buildActionReceipt({
        actionType: 'DEVICE_REVOKED',
        actorDeviceId: device.deviceId,
        workOrderDigest: computeWorkOrderDigest({
          action: 'DEVICE_REVOKED',
          recipient: targetId,
          content: 'REVOKED',
          provider: 'leeway-device-bridge',
          idempotencyKey: `${targetId}-${Date.now()}`,
        }),
        summary: `Revoked pairing for device ${targetId}`,
        details: { targetDeviceId: targetId },
      })
    );

    broadcastToGroup(device.bridgeGroupId, 'devices:updated', {
      devices: portalStore.getDevicesInGroup(device.bridgeGroupId),
      activePhoneBridge: portalStore.getActivePhoneBridge(device.bridgeGroupId),
    });

    res.json({ snapshot: getSnapshot(device) });
  });

  // Create & dispatch remote dial work order
  app.post('/api/dial/orders', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const body = req.body as {
      phoneNumber?: string;
      recipientLabel?: string;
      note?: string;
      idempotencyKey?: string;
      approvalConfirmed?: boolean;
    };

    const rawPhone = (body.phoneNumber || '').trim();
    const cleaned = rawPhone.replace(/[^\d+*#()-.\s]/g, '');
    if (!cleaned || cleaned.replace(/\D/g, '').length < 3) {
      res.status(400).json({ error: 'Enter a valid phone number or short dial code.' });
      return;
    }
    if (!body.approvalConfirmed) {
      res.status(400).json({ error: 'Explicit human approval confirmation is required to create a dial work order.' });
      return;
    }

    const idempotencyKey = body.idempotencyKey?.trim() || `dial_${crypto.randomUUID()}`;
    const existing = portalStore
      .getDialOrders(device.bridgeGroupId)
      .find((o) => o.idempotencyKey === idempotencyKey);
    if (existing) {
      res.json({ order: existing });
      return;
    }

    const activePhone = portalStore.getActivePhoneBridge(device.bridgeGroupId);
    const phoneOnline = Boolean(activePhone && activePhone.online);
    const now = new Date().toISOString();
    const digest = computeWorkOrderDigest({
      action: 'communications.phone.call',
      recipient: cleaned,
      content: body.note || '',
      provider: 'leeway-phone-bridge',
      idempotencyKey,
    });

    const state: DialTruthState = phoneOnline ? 'AWAITING_OWNER_APPROVAL' : 'QUEUED_OFFLINE';
    const order: DialWorkOrder = {
      id: `dial_${crypto.randomUUID()}`,
      workOrderDigest: digest,
      idempotencyKey,
      bridgeGroupId: device.bridgeGroupId,
      requestedByDeviceId: device.deviceId,
      requestedByDeviceName: device.deviceName,
      targetPhoneDeviceId: activePhone?.deviceId ?? null,
      phoneNumber: cleaned,
      recipientLabel: (body.recipientLabel || '').trim() || cleaned,
      note: (body.note || '').trim().slice(0, 240),
      state,
      handoffMethod: 'web-tel-intent',
      approvalReference: `owner_approved_${device.deviceId.slice(0, 10)}_${Date.now()}`,
      createdAt: now,
      updatedAt: now,
      queuedOffline: !phoneOnline,
    };

    portalStore.addDialOrder(order);
    portalStore.addReceipt(
      buildActionReceipt({
        actionType: 'DIAL_WORK_ORDER',
        actorDeviceId: device.deviceId,
        workOrderDigest: digest,
        summary: phoneOnline
          ? `Dispatched dial work order (${cleaned}) to Phone Bridge ${activePhone?.deviceName}`
          : `Queued dial work order (${cleaned}) while Phone Bridge is offline`,
        details: { orderId: order.id, state: order.state, phoneOnline },
      })
    );

    broadcastToGroup(device.bridgeGroupId, 'dial:order_created', order);
    res.status(201).json({ order });
  });

  // Update dial work order state (Phone Bridge approve/launch/active/end or Owner STOP/cancel)
  app.patch('/api/dial/orders/:orderId/state', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const { state, failureReason } = req.body as {
      state?: DialTruthState;
      failureReason?: string;
    };

    const allowed: DialTruthState[] = [
      'HANDOFF_LAUNCHED',
      'CALL_ACTIVE',
      'CALL_ENDED',
      'REJECTED',
      'CANCELLED',
      'FAILED',
    ];
    if (!state || !allowed.includes(state)) {
      res.status(400).json({ error: 'Invalid dial state transition.' });
      return;
    }

    const updated = portalStore.updateDialOrder(String(req.params.orderId), device.bridgeGroupId, {
      state,
      failureReason,
      queuedOffline: false,
    });
    if (!updated) {
      res.status(404).json({ error: 'Dial work order not found.' });
      return;
    }

    portalStore.addReceipt(
      buildActionReceipt({
        actionType: 'DIAL_STATE_CHANGE',
        actorDeviceId: device.deviceId,
        workOrderDigest: updated.workOrderDigest,
        summary: `Dial work order for ${updated.phoneNumber} transitioned to ${state}`,
        details: { orderId: updated.id, state },
      })
    );

    broadcastToGroup(device.bridgeGroupId, 'dial:order_updated', updated);
    res.json({ order: updated });
  });

  // Connect an email account via IMAP/SMTP (Proton Mail Bridge, Gmail App-Password, Custom IMAP) or Sandbox Fixture
  app.post('/api/email/accounts/connect', requireDeviceAuth, async (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const body = req.body as {
      provider: EmailProviderId;
      mode: 'imap-smtp' | 'sandbox-fixture';
      emailAddress?: string;
      displayName?: string;
      imapHost?: string;
      imapPort?: number;
      imapSecure?: boolean;
      smtpHost?: string;
      smtpPort?: number;
      smtpSecure?: boolean;
      username?: string;
      password?: string;
    };

    if (body.mode === 'sandbox-fixture') {
      const account = portalStore.seedSandboxAccountsIfEmpty(device.bridgeGroupId, body.provider);
      const messages = portalStore.getEmailMessages(device.bridgeGroupId);
      broadcastToGroup(device.bridgeGroupId, 'email:updated', {
        accounts: portalStore.getEmailAccounts(device.bridgeGroupId),
        messages,
      });
      res.status(201).json({ account, messages });
      return;
    }

    if (!body.emailAddress || !body.imapHost || !body.password) {
      res.status(400).json({
        error: 'Email address, IMAP host, and password/Bridge password are required.',
      });
      return;
    }

    const tempAccountId = `acc_${crypto.randomUUID()}`;
    const creds = {
      imapHost: body.imapHost.trim(),
      imapPort: Number(body.imapPort) || (body.provider === 'proton-bridge' ? 1143 : 993),
      imapSecure: body.imapSecure ?? (body.provider === 'proton-bridge' ? false : true),
      smtpHost: (body.smtpHost || body.imapHost).trim(),
      smtpPort: Number(body.smtpPort) || (body.provider === 'proton-bridge' ? 1025 : 465),
      smtpSecure: body.smtpSecure ?? (body.provider === 'proton-bridge' ? false : true),
      username: (body.username || body.emailAddress).trim(),
      password: body.password,
    };

    const tempAccount = {
      id: tempAccountId,
      bridgeGroupId: device.bridgeGroupId,
      provider: body.provider,
      authMode: 'imap-smtp' as const,
      emailAddress: body.emailAddress.trim(),
      displayName: (body.displayName || body.emailAddress).trim(),
      status: 'connected' as const,
      statusDetail: `Connected via IMAP/SMTP (${creds.imapHost}:${creds.imapPort})`,
      imapHost: creds.imapHost,
      imapPort: creds.imapPort,
      smtpHost: creds.smtpHost,
      smtpPort: creds.smtpPort,
      lastSyncedAt: null,
      isSandboxFixture: false,
    };

    try {
      const syncResult = await testAndSyncImapAccount(tempAccount, creds, 15);
      const saved = portalStore.upsertEmailAccount(
        { ...tempAccount, lastSyncedAt: syncResult.syncedAt },
        creds
      );
      portalStore.replaceMessagesForAccount(saved.id, syncResult.messages);

      portalStore.addReceipt(
        buildActionReceipt({
          actionType: 'EMAIL_ACCOUNT_CONNECTED',
          actorDeviceId: device.deviceId,
          workOrderDigest: computeWorkOrderDigest({
            action: 'EMAIL_ACCOUNT_CONNECTED',
            recipient: saved.emailAddress,
            content: `${saved.provider}:${creds.imapHost}`,
            provider: saved.provider,
            idempotencyKey: saved.id,
          }),
          summary: `Connected ${saved.provider} account (${saved.emailAddress}) via IMAP/SMTP`,
          details: { provider: saved.provider, messageCount: syncResult.messages.length },
        })
      );

      broadcastToGroup(device.bridgeGroupId, 'email:updated', {
        accounts: portalStore.getEmailAccounts(device.bridgeGroupId),
        messages: portalStore.getEmailMessages(device.bridgeGroupId),
      });

      const { encryptedCredentials: _omit, ...pub } = saved;
      res.status(201).json({ account: pub, messageCount: syncResult.messages.length });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'IMAP connection failed.';
      res.status(400).json({ error: `Connection test failed: ${message}` });
    }
  });

  // Standard OAuth 2.0 popup URL builder for Gmail and Outlook
  app.get('/api/email/oauth/:provider/url', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const provider = String(req.params.provider) as 'gmail' | 'outlook';
    const originHint = String(req.query.origin || APP_URL).replace(/\/+$/, '');
    const redirectUri = `${originHint}/auth/oauth/callback`;
    const state = crypto.randomBytes(24).toString('hex');

    if (provider === 'gmail') {
      const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
      const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        res.status(400).json({
          error:
            'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are not configured on the server. Use Gmail App-Password IMAP/SMTP or set OAuth credentials in environment variables.',
        });
        return;
      }
      oauthPendingStates.set(state, {
        provider: 'gmail',
        bridgeGroupId: device.bridgeGroupId,
        deviceId: device.deviceId,
        createdAt: Date.now(),
      });
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        access_type: 'offline',
        prompt: 'consent',
        scope:
          'https://www.googleapis.com/auth/gmail.readonly https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/userinfo.email',
        state,
      });
      res.json({ url: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
      return;
    }

    if (provider === 'outlook') {
      const clientId = process.env.MICROSOFT_CLIENT_ID?.trim();
      const clientSecret = process.env.MICROSOFT_CLIENT_SECRET?.trim();
      if (!clientId || !clientSecret) {
        res.status(400).json({
          error:
            'MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET are not configured on the server. Use Outlook IMAP/SMTP or set Entra OAuth credentials in environment variables.',
        });
        return;
      }
      oauthPendingStates.set(state, {
        provider: 'outlook',
        bridgeGroupId: device.bridgeGroupId,
        deviceId: device.deviceId,
        createdAt: Date.now(),
      });
      const params = new URLSearchParams({
        client_id: clientId,
        redirect_uri: redirectUri,
        response_type: 'code',
        response_mode: 'query',
        scope: 'offline_access User.Read Mail.Read Mail.Send',
        state,
      });
      res.json({
        url: `https://login.microsoftonline.com/common/oauth2/v2.0/authorize?${params}`,
      });
      return;
    }

    res.status(400).json({ error: 'OAuth 2.0 is only supported for Gmail and Outlook.' });
  });

  // OAuth popup callback (handles optional trailing slash)
  app.get(['/auth/oauth/callback', '/auth/oauth/callback/'], async (req, res) => {
    const code = String(req.query.code || '');
    const state = String(req.query.state || '');
    const pending = oauthPendingStates.get(state);
    oauthPendingStates.delete(state);

    if (!code || !pending || Date.now() - pending.createdAt > 10 * 60 * 1000) {
      res.status(400).send('<html><body><p>Invalid or expired OAuth state.</p></body></html>');
      return;
    }

    const hostOrigin = `${req.protocol}://${req.get('host')}`;
    const redirectUri = `${(APP_URL || hostOrigin).replace(/\/+$/, '')}/auth/oauth/callback`;

    try {
      if (pending.provider === 'gmail') {
        const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            code,
            client_id: process.env.GOOGLE_CLIENT_ID || '',
            client_secret: process.env.GOOGLE_CLIENT_SECRET || '',
            redirect_uri: redirectUri,
            grant_type: 'authorization_code',
          }),
        });
        if (!tokenRes.ok) throw new Error('Google token exchange failed.');
        const tokens = (await tokenRes.json()) as {
          access_token: string;
          refresh_token?: string;
          expires_in?: number;
        };

        const profileRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        const profile = (await profileRes.json()) as { email?: string; name?: string };
        const account = portalStore.upsertEmailAccount(
          {
            id: `acc_${crypto.randomUUID()}`,
            bridgeGroupId: pending.bridgeGroupId,
            provider: 'gmail',
            authMode: 'oauth2',
            emailAddress: profile.email || 'gmail-user@gmail.com',
            displayName: profile.name || profile.email || 'Gmail Account',
            status: 'connected',
            statusDetail: 'Connected via Google OAuth 2.0',
            lastSyncedAt: null,
            isSandboxFixture: false,
          },
          {
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
          }
        );

        const synced = await syncAccountMessages(account);
        portalStore.replaceMessagesForAccount(account.id, synced.messages);
        portalStore.updateEmailAccountStatus(account.id, { lastSyncedAt: synced.syncedAt });
      } else {
        const tokenRes = await fetch(
          'https://login.microsoftonline.com/common/oauth2/v2.0/token',
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: new URLSearchParams({
              code,
              client_id: process.env.MICROSOFT_CLIENT_ID || '',
              client_secret: process.env.MICROSOFT_CLIENT_SECRET || '',
              redirect_uri: redirectUri,
              grant_type: 'authorization_code',
            }),
          }
        );
        if (!tokenRes.ok) throw new Error('Microsoft token exchange failed.');
        const tokens = (await tokenRes.json()) as {
          access_token: string;
          refresh_token?: string;
          expires_in?: number;
        };

        const profileRes = await fetch('https://graph.microsoft.com/v1.0/me', {
          headers: { Authorization: `Bearer ${tokens.access_token}` },
        });
        const profile = (await profileRes.json()) as {
          mail?: string;
          userPrincipalName?: string;
          displayName?: string;
        };
        const email = profile.mail || profile.userPrincipalName || 'outlook-user@outlook.com';
        const account = portalStore.upsertEmailAccount(
          {
            id: `acc_${crypto.randomUUID()}`,
            bridgeGroupId: pending.bridgeGroupId,
            provider: 'outlook',
            authMode: 'oauth2',
            emailAddress: email,
            displayName: profile.displayName || email,
            status: 'connected',
            statusDetail: 'Connected via Microsoft OAuth 2.0',
            lastSyncedAt: null,
            isSandboxFixture: false,
          },
          {
            accessToken: tokens.access_token,
            refreshToken: tokens.refresh_token,
            expiresAt: Date.now() + (tokens.expires_in ?? 3600) * 1000,
          }
        );

        const synced = await syncAccountMessages(account);
        portalStore.replaceMessagesForAccount(account.id, synced.messages);
        portalStore.updateEmailAccountStatus(account.id, { lastSyncedAt: synced.syncedAt });
      }

      broadcastToGroup(pending.bridgeGroupId, 'email:updated', {
        accounts: portalStore.getEmailAccounts(pending.bridgeGroupId),
        messages: portalStore.getEmailMessages(pending.bridgeGroupId),
      });

      res.send(`
        <html>
          <body style="font-family: sans-serif; padding: 24px;">
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'LEEWAY_OAUTH_SUCCESS', provider: '${pending.provider}' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
            <p>Account connected. You may close this window.</p>
          </body>
        </html>
      `);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'OAuth failure';
      res.status(500).send(`<html><body><p>OAuth error: ${msg}</p></body></html>`);
    }
  });

  // Sync a single email account
  app.post('/api/email/accounts/:accountId/sync', requireDeviceAuth, async (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const acc = portalStore.getStoredEmailAccount(
      String(req.params.accountId),
      device.bridgeGroupId
    );
    if (!acc) {
      res.status(404).json({ error: 'Email account not found.' });
      return;
    }

    try {
      const result = await syncAccountMessages(acc);
      if (acc.authMode !== 'sandbox-fixture') {
        portalStore.replaceMessagesForAccount(acc.id, result.messages);
      }
      portalStore.updateEmailAccountStatus(acc.id, {
        lastSyncedAt: result.syncedAt,
        status: acc.authMode === 'sandbox-fixture' ? 'sandbox' : 'connected',
      });
      broadcastToGroup(device.bridgeGroupId, 'email:updated', {
        accounts: portalStore.getEmailAccounts(device.bridgeGroupId),
        messages: portalStore.getEmailMessages(device.bridgeGroupId),
      });
      res.json({ syncedAt: result.syncedAt, messages: portalStore.getEmailMessages(device.bridgeGroupId) });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sync failed.';
      portalStore.updateEmailAccountStatus(acc.id, { status: 'error', statusDetail: msg });
      res.status(400).json({ error: msg });
    }
  });

  // Disconnect an email account
  app.delete('/api/email/accounts/:accountId', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const removed = portalStore.removeEmailAccount(
      String(req.params.accountId),
      device.bridgeGroupId
    );
    if (!removed) {
      res.status(404).json({ error: 'Email account not found.' });
      return;
    }
    broadcastToGroup(device.bridgeGroupId, 'email:updated', {
      accounts: portalStore.getEmailAccounts(device.bridgeGroupId),
      messages: portalStore.getEmailMessages(device.bridgeGroupId),
    });
    res.json({ snapshot: getSnapshot(device) });
  });

  // Toggle read / star flags
  app.patch('/api/email/messages/:messageId', requireDeviceAuth, (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const body = req.body as { unread?: boolean; starred?: boolean };
    let msg = null;
    if (typeof body.unread === 'boolean') {
      msg = portalStore.toggleMessageRead(
        String(req.params.messageId),
        device.bridgeGroupId,
        body.unread
      );
    }
    if (typeof body.starred === 'boolean') {
      msg = portalStore.toggleMessageStar(
        String(req.params.messageId),
        device.bridgeGroupId,
        body.starred
      );
    }
    if (!msg) {
      res.status(404).json({ error: 'Message not found.' });
      return;
    }
    res.json({ message: msg });
  });

  // Send email with explicit approval + idempotency + offline outbox queue fallback
  app.post('/api/email/send', requireDeviceAuth, async (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const body = req.body as {
      accountId?: string;
      toAddress?: string;
      subject?: string;
      bodyText?: string;
      idempotencyKey?: string;
      approvalConfirmed?: boolean;
      queueOffline?: boolean;
    };

    if (!body.accountId || !body.toAddress?.trim() || !body.subject?.trim()) {
      res.status(400).json({ error: 'Account, recipient address, and subject are required.' });
      return;
    }
    if (!body.approvalConfirmed) {
      res.status(400).json({ error: 'Human send approval confirmation is required.' });
      return;
    }

    const account = portalStore.getStoredEmailAccount(body.accountId, device.bridgeGroupId);
    if (!account) {
      res.status(404).json({ error: 'Email account not found.' });
      return;
    }

    const idempotencyKey = body.idempotencyKey?.trim() || `mail_${crypto.randomUUID()}`;
    const digest = computeWorkOrderDigest({
      action: 'communications.email.send',
      recipient: body.toAddress.trim(),
      content: `${body.subject}\n${body.bodyText || ''}`,
      provider: account.provider,
      idempotencyKey,
    });
    const approvalReference = `mail_approved_${device.deviceId.slice(0, 10)}_${Date.now()}`;

    if (body.queueOffline) {
      const queued = {
        id: `out_${crypto.randomUUID()}`,
        accountId: account.id,
        toAddress: body.toAddress.trim(),
        subject: body.subject.trim(),
        bodyText: body.bodyText || '',
        idempotencyKey,
        workOrderDigest: digest,
        approvalReference,
        state: 'QUEUED_OFFLINE' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      portalStore.addQueuedOutboxItem(queued);
      portalStore.addReceipt(
        buildActionReceipt({
          actionType: 'EMAIL_QUEUED_OFFLINE',
          actorDeviceId: device.deviceId,
          workOrderDigest: digest,
          summary: `Queued email to ${queued.toAddress} in offline outbox`,
          details: { provider: account.provider, outboxId: queued.id },
        })
      );
      res.status(202).json({ queued, outboxQueue: portalStore.getOutboxQueue(device.bridgeGroupId) });
      return;
    }

    try {
      const dispatched = await dispatchAccountSend(account, {
        toAddress: body.toAddress.trim(),
        subject: body.subject.trim(),
        bodyText: body.bodyText || '',
      });

      const sentRecord = {
        id: `sent_${crypto.randomUUID()}`,
        accountId: account.id,
        provider: account.provider,
        folder: 'sent' as const,
        fromName: account.displayName,
        fromAddress: account.emailAddress,
        toAddress: body.toAddress.trim(),
        subject: body.subject.trim(),
        snippet: (body.bodyText || '').slice(0, 110),
        bodyText: body.bodyText || '',
        receivedAt: new Date().toISOString(),
        unread: false,
        starred: false,
        isSandboxFixture: dispatched.isSandboxFixture,
        workOrderDigest: digest,
      };
      portalStore.addEmailMessage(sentRecord);
      portalStore.addReceipt(
        buildActionReceipt({
          actionType: 'EMAIL_SENT',
          actorDeviceId: device.deviceId,
          workOrderDigest: digest,
          summary: dispatched.isSandboxFixture
            ? `Recorded sandbox fixture send to ${sentRecord.toAddress}`
            : `Sent email via ${account.provider} to ${sentRecord.toAddress}`,
          details: {
            provider: account.provider,
            providerMessageId: dispatched.providerMessageId,
            sandbox: dispatched.isSandboxFixture,
          },
        })
      );

      broadcastToGroup(device.bridgeGroupId, 'email:updated', {
        accounts: portalStore.getEmailAccounts(device.bridgeGroupId),
        messages: portalStore.getEmailMessages(device.bridgeGroupId),
      });
      res.status(201).json({ sent: sentRecord, providerMessageId: dispatched.providerMessageId });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Send failed.';
      // Automatically preserve in outbox queue on transient delivery failure
      const queued = {
        id: `out_${crypto.randomUUID()}`,
        accountId: account.id,
        toAddress: body.toAddress.trim(),
        subject: body.subject.trim(),
        bodyText: body.bodyText || '',
        idempotencyKey,
        workOrderDigest: digest,
        approvalReference,
        state: 'FAILED' as const,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        errorMessage: msg,
      };
      portalStore.addQueuedOutboxItem(queued);
      res.status(502).json({ error: msg, queued });
    }
  });

  // Flush queued outbox items once online
  app.post('/api/email/outbox/flush', requireDeviceAuth, async (req, res) => {
    const device = (req as express.Request & { device: DevicePassport }).device;
    const queue = portalStore
      .getOutboxQueue(device.bridgeGroupId)
      .filter((q) => q.state === 'QUEUED_OFFLINE' || q.state === 'FAILED');

    let delivered = 0;
    for (const item of queue) {
      const acc = portalStore.getStoredEmailAccount(item.accountId, device.bridgeGroupId);
      if (!acc) continue;
      try {
        const sent = await dispatchAccountSend(acc, {
          toAddress: item.toAddress,
          subject: item.subject,
          bodyText: item.bodyText,
        });
        portalStore.updateOutboxItem(item.id, { state: 'PROVIDER_ACCEPTED', errorMessage: undefined });
        portalStore.addEmailMessage({
          id: `sent_${crypto.randomUUID()}`,
          accountId: acc.id,
          provider: acc.provider,
          folder: 'sent',
          fromName: acc.displayName,
          fromAddress: acc.emailAddress,
          toAddress: item.toAddress,
          subject: item.subject,
          snippet: item.bodyText.slice(0, 110),
          bodyText: item.bodyText,
          receivedAt: new Date().toISOString(),
          unread: false,
          starred: false,
          isSandboxFixture: sent.isSandboxFixture,
          workOrderDigest: item.workOrderDigest,
        });
        delivered += 1;
      } catch (err) {
        portalStore.updateOutboxItem(item.id, {
          state: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Flush failed',
        });
      }
    }

    res.json({ delivered, snapshot: getSnapshot(device) });
  });

  // Attach Vite in development or static dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws, req) => {
    let boundDeviceId: string | null = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          deviceId?: string;
          deviceToken?: string;
          capabilities?: Partial<DeviceCapabilities>;
        };

        if (msg.type === 'bridge:hello') {
          let device: DevicePassport | null = null;
          if (msg.deviceId && msg.deviceToken) {
            device = portalStore.authenticateDevice(msg.deviceId, msg.deviceToken);
          } else {
            device = resolveDeviceFromHeaders(req.headers);
          }
          if (!device) {
            ws.send(JSON.stringify({ event: 'bridge:auth_error', payload: { error: 'Invalid device credentials' } }));
            ws.close(4003, 'Unauthorized');
            return;
          }

          boundDeviceId = device.deviceId;
          const updated = portalStore.setDevicePresence(device.deviceId, true, msg.capabilities)!;
          activeSockets.set(device.deviceId, {
            ws,
            deviceId: device.deviceId,
            bridgeGroupId: updated.bridgeGroupId,
          });

          ws.send(JSON.stringify({ event: 'bridge:ready', payload: getSnapshot(updated) }));

          if (updated.role === 'phone-bridge') {
            flushQueuedDialOrdersToPhone(updated);
          }

          broadcastToGroup(updated.bridgeGroupId, 'devices:updated', {
            devices: portalStore.getDevicesInGroup(updated.bridgeGroupId),
            activePhoneBridge: portalStore.getActivePhoneBridge(updated.bridgeGroupId),
          });
          return;
        }

        if (!boundDeviceId) return;

        if (msg.type === 'bridge:heartbeat') {
          const updated = portalStore.setDevicePresence(boundDeviceId, true, msg.capabilities);
          if (updated) {
            broadcastToGroup(updated.bridgeGroupId, 'devices:updated', {
              devices: portalStore.getDevicesInGroup(updated.bridgeGroupId),
              activePhoneBridge: portalStore.getActivePhoneBridge(updated.bridgeGroupId),
            });
          }
        }
      } catch {
        // Ignore malformed frames
      }
    });

    ws.on('close', () => {
      if (!boundDeviceId) return;
      activeSockets.delete(boundDeviceId);
      const updated = portalStore.setDevicePresence(boundDeviceId, false);
      if (updated) {
        broadcastToGroup(updated.bridgeGroupId, 'devices:updated', {
          devices: portalStore.getDevicesInGroup(updated.bridgeGroupId),
          activePhoneBridge: portalStore.getActivePhoneBridge(updated.bridgeGroupId),
        });
      }
    });
  });

  return { app, server, wss };
}

const isEntrypoint =
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isEntrypoint) {
  createPortalServer().then(({ server }) => {
    server.listen(PORT, '0.0.0.0', () => {
      console.log(`LeeWay Portal listening on http://0.0.0.0:${PORT}`);
    });
  });
}

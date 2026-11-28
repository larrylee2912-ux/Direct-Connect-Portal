/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.STORAGE
 * TAG: LEEWAY.PORTAL.ENCRYPTED.STORE
 *
 * 5WH:
 * WHAT = File-backed persistent state store with AES-256-GCM encryption for account secrets and HMAC-SHA256 device token verification.
 * WHY = Maintain server-authoritative device pairing, offline dial/email queues, and encrypted multi-provider account credentials across restarts.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = server/store.ts
 * WHEN = 2026-11-27
 * HOW = Encrypts sensitive provider credentials using Node crypto AES-256-GCM derived from SESSION_SECRET and stores state atomically in ./data/portal-state.json.
 *
 * LICENSE = MIT
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  ActionReceipt,
  DeviceCapabilities,
  DevicePassport,
  DeviceRole,
  DialWorkOrder,
  EmailAccountPublic,
  EmailAuthMode,
  EmailMessageRecord,
  EmailProviderId,
  PairingCodeRecord,
  PlatformKind,
  QueuedEmailOutboxItem,
} from '../src/types/portal.ts';

export interface EncryptedSecretBlob {
  iv: string;
  tag: string;
  ciphertext: string;
}

export interface StoredEmailCredentials {
  accessToken?: string;
  refreshToken?: string;
  expiresAt?: number;
  imapHost?: string;
  imapPort?: number;
  imapSecure?: boolean;
  smtpHost?: string;
  smtpPort?: number;
  smtpSecure?: boolean;
  username?: string;
  password?: string;
}

export interface StoredEmailAccount extends EmailAccountPublic {
  encryptedCredentials?: EncryptedSecretBlob;
}

interface PersistedState {
  devices: Record<string, DevicePassport>;
  deviceTokenHashes: Record<string, string>;
  pairingCodes: Record<string, PairingCodeRecord>;
  dialOrders: DialWorkOrder[];
  emailAccounts: StoredEmailAccount[];
  emailMessages: EmailMessageRecord[];
  emailOutboxQueue: QueuedEmailOutboxItem[];
  receipts: ActionReceipt[];
}

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STATE_FILE = path.join(DATA_DIR, 'portal-state.json');

// Ephemeral fallback if SESSION_SECRET is unset; never written to disk or logged.
const EPHEMERAL_FALLBACK_KEY = crypto.randomBytes(32);

function getEncryptionKey(): Buffer {
  const raw = process.env.SESSION_SECRET?.trim();
  if (!raw) {
    return EPHEMERAL_FALLBACK_KEY;
  }
  return crypto.createHash('sha256').update(raw, 'utf8').digest();
}

export function encryptCredentials(creds: StoredEmailCredentials): EncryptedSecretBlob {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const json = JSON.stringify(creds);
  const encrypted = Buffer.concat([cipher.update(json, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    iv: iv.toString('base64'),
    tag: tag.toString('base64'),
    ciphertext: encrypted.toString('base64'),
  };
}

export function decryptCredentials(blob?: EncryptedSecretBlob): StoredEmailCredentials | null {
  if (!blob) return null;
  try {
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv(
      'aes-256-gcm',
      key,
      Buffer.from(blob.iv, 'base64')
    );
    decipher.setAuthTag(Buffer.from(blob.tag, 'base64'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(blob.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(decrypted.toString('utf8')) as StoredEmailCredentials;
  } catch {
    return null;
  }
}

export function hashDeviceToken(token: string): string {
  return crypto.createHmac('sha256', getEncryptionKey()).update(token, 'utf8').digest('hex');
}

function createInitialState(): PersistedState {
  return {
    devices: {},
    deviceTokenHashes: {},
    pairingCodes: {},
    dialOrders: [],
    emailAccounts: [],
    emailMessages: [],
    emailOutboxQueue: [],
    receipts: [],
  };
}

class PortalStore {
  private state: PersistedState;

  constructor() {
    this.state = this.loadState();
    // Reset transient online flags on fresh server boot until devices reconnect over WebSocket.
    for (const id of Object.keys(this.state.devices)) {
      this.state.devices[id].online = false;
    }
    this.saveState();
  }

  private loadState(): PersistedState {
    try {
      if (!fs.existsSync(STATE_FILE)) {
        return createInitialState();
      }
      const raw = fs.readFileSync(STATE_FILE, 'utf8');
      const parsed = JSON.parse(raw) as Partial<PersistedState>;
      return {
        devices: parsed.devices ?? {},
        deviceTokenHashes: parsed.deviceTokenHashes ?? {},
        pairingCodes: parsed.pairingCodes ?? {},
        dialOrders: parsed.dialOrders ?? [],
        emailAccounts: parsed.emailAccounts ?? [],
        emailMessages: parsed.emailMessages ?? [],
        emailOutboxQueue: parsed.emailOutboxQueue ?? [],
        receipts: parsed.receipts ?? [],
      };
    } catch {
      return createInitialState();
    }
  }

  private saveState(): void {
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      const tmpFile = `${STATE_FILE}.tmp`;
      fs.writeFileSync(tmpFile, JSON.stringify(this.state, null, 2), { encoding: 'utf8', mode: 0o600 });
      fs.renameSync(tmpFile, STATE_FILE);
    } catch (err) {
      console.error('Failed to persist portal state:', err);
    }
  }

  public registerDevice(params: {
    deviceName: string;
    role: DeviceRole;
    platform: PlatformKind;
    userAgentSummary: string;
    capabilities: DeviceCapabilities;
  }): { device: DevicePassport; deviceToken: string } {
    const deviceId = `dev_${crypto.randomUUID()}`;
    const deviceToken = crypto.randomBytes(32).toString('hex');
    const bridgeGroupId = `grp_${crypto.randomUUID().slice(0, 12)}`;
    const now = new Date().toISOString();

    const device: DevicePassport = {
      deviceId,
      deviceName: params.deviceName.trim().slice(0, 64) || 'LeeWay Device',
      role: params.role,
      platform: params.platform,
      userAgentSummary: params.userAgentSummary.slice(0, 140),
      bridgeGroupId,
      online: false,
      lastSeenAt: now,
      pairedAt: now,
      capabilities: params.capabilities,
    };

    this.state.devices[deviceId] = device;
    this.state.deviceTokenHashes[deviceId] = hashDeviceToken(deviceToken);
    this.saveState();
    return { device, deviceToken };
  }

  public authenticateDevice(deviceId: string, deviceToken: string): DevicePassport | null {
    const device = this.state.devices[deviceId];
    const expectedHash = this.state.deviceTokenHashes[deviceId];
    if (!device || !expectedHash || !deviceToken) {
      return null;
    }
    const providedHash = hashDeviceToken(deviceToken);
    const a = Buffer.from(expectedHash, 'hex');
    const b = Buffer.from(providedHash, 'hex');
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return null;
    }
    return device;
  }

  public getDevice(deviceId: string): DevicePassport | null {
    return this.state.devices[deviceId] ?? null;
  }

  public getDevicesInGroup(bridgeGroupId: string): DevicePassport[] {
    return Object.values(this.state.devices)
      .filter((d) => d.bridgeGroupId === bridgeGroupId)
      .sort((a, b) => (a.role === 'phone-bridge' ? -1 : b.role === 'phone-bridge' ? 1 : 0));
  }

  public getActivePhoneBridge(bridgeGroupId: string): DevicePassport | null {
    const phones = this.getDevicesInGroup(bridgeGroupId).filter((d) => d.role === 'phone-bridge');
    return phones.find((p) => p.online) ?? phones[0] ?? null;
  }

  public setDevicePresence(
    deviceId: string,
    online: boolean,
    capabilities?: Partial<DeviceCapabilities>
  ): DevicePassport | null {
    const dev = this.state.devices[deviceId];
    if (!dev) return null;
    dev.online = online;
    dev.lastSeenAt = new Date().toISOString();
    if (capabilities) {
      dev.capabilities = { ...dev.capabilities, ...capabilities };
    }
    this.saveState();
    return dev;
  }

  public updateDeviceProfile(
    deviceId: string,
    updates: { deviceName?: string; role?: DeviceRole; capabilities?: Partial<DeviceCapabilities> }
  ): DevicePassport | null {
    const dev = this.state.devices[deviceId];
    if (!dev) return null;
    if (updates.deviceName !== undefined) {
      dev.deviceName = updates.deviceName.trim().slice(0, 64) || dev.deviceName;
    }
    if (updates.role !== undefined) {
      dev.role = updates.role;
    }
    if (updates.capabilities) {
      dev.capabilities = { ...dev.capabilities, ...updates.capabilities };
    }
    dev.lastSeenAt = new Date().toISOString();
    this.saveState();
    return dev;
  }

  public createPairingCode(issuerDevice: DevicePassport): PairingCodeRecord {
    // Purge expired codes
    const nowMs = Date.now();
    for (const [k, rec] of Object.entries(this.state.pairingCodes)) {
      if (new Date(rec.expiresAt).getTime() <= nowMs) {
        delete this.state.pairingCodes[k];
      }
    }

    const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
    let code = '';
    const bytes = crypto.randomBytes(6);
    for (let i = 0; i < 6; i++) {
      code += alphabet[bytes[i] % alphabet.length];
    }

    const record: PairingCodeRecord = {
      code,
      issuerDeviceId: issuerDevice.deviceId,
      bridgeGroupId: issuerDevice.bridgeGroupId,
      createdAt: new Date().toISOString(),
      expiresAt: new Date(nowMs + 5 * 60 * 1000).toISOString(),
    };
    this.state.pairingCodes[code] = record;
    this.saveState();
    return record;
  }

  public claimPairingCode(
    claimingDeviceId: string,
    codeInput: string
  ): { device: DevicePassport; pairedGroupId: string } | { error: string } {
    const code = codeInput.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    const record = this.state.pairingCodes[code];
    if (!record) {
      return { error: 'Pairing code not found or already consumed.' };
    }
    if (new Date(record.expiresAt).getTime() <= Date.now()) {
      delete this.state.pairingCodes[code];
      this.saveState();
      return { error: 'Pairing code has expired. Generate a fresh code on the primary device.' };
    }
    const device = this.state.devices[claimingDeviceId];
    if (!device) {
      return { error: 'Claiming device is not registered.' };
    }

    device.bridgeGroupId = record.bridgeGroupId;
    device.pairedAt = new Date().toISOString();
    delete this.state.pairingCodes[code];
    this.saveState();
    return { device, pairedGroupId: record.bridgeGroupId };
  }

  public revokeDevice(actingDevice: DevicePassport, targetDeviceId: string): boolean {
    const target = this.state.devices[targetDeviceId];
    if (!target || target.bridgeGroupId !== actingDevice.bridgeGroupId) {
      return false;
    }
    delete this.state.devices[targetDeviceId];
    delete this.state.deviceTokenHashes[targetDeviceId];
    this.saveState();
    return true;
  }

  public addDialOrder(order: DialWorkOrder): void {
    this.state.dialOrders.unshift(order);
    this.state.dialOrders = this.state.dialOrders.slice(0, 100);
    this.saveState();
  }

  public updateDialOrder(
    orderId: string,
    bridgeGroupId: string,
    patch: Partial<DialWorkOrder>
  ): DialWorkOrder | null {
    const order = this.state.dialOrders.find(
      (o) => o.id === orderId && o.bridgeGroupId === bridgeGroupId
    );
    if (!order) return null;
    Object.assign(order, patch, { updatedAt: new Date().toISOString() });
    this.saveState();
    return order;
  }

  public getDialOrders(bridgeGroupId: string): DialWorkOrder[] {
    return this.state.dialOrders.filter((o) => o.bridgeGroupId === bridgeGroupId);
  }

  public getQueuedDialOrders(bridgeGroupId: string): DialWorkOrder[] {
    return this.state.dialOrders.filter(
      (o) => o.bridgeGroupId === bridgeGroupId && o.state === 'QUEUED_OFFLINE'
    );
  }

  public upsertEmailAccount(
    account: Omit<StoredEmailAccount, 'encryptedCredentials'>,
    credentials?: StoredEmailCredentials
  ): StoredEmailAccount {
    const existingIdx = this.state.emailAccounts.findIndex(
      (a) =>
        a.bridgeGroupId === account.bridgeGroupId &&
        a.provider === account.provider &&
        a.emailAddress.toLowerCase() === account.emailAddress.toLowerCase()
    );

    const record: StoredEmailAccount = {
      ...account,
      encryptedCredentials: credentials ? encryptCredentials(credentials) : undefined,
    };

    if (existingIdx >= 0) {
      this.state.emailAccounts[existingIdx] = {
        ...this.state.emailAccounts[existingIdx],
        ...record,
        encryptedCredentials:
          record.encryptedCredentials ??
          this.state.emailAccounts[existingIdx].encryptedCredentials,
      };
      this.saveState();
      return this.state.emailAccounts[existingIdx];
    }

    this.state.emailAccounts.push(record);
    this.saveState();
    return record;
  }

  public getEmailAccounts(bridgeGroupId: string): EmailAccountPublic[] {
    return this.state.emailAccounts
      .filter((a) => a.bridgeGroupId === bridgeGroupId)
      .map(({ encryptedCredentials: _omit, ...pub }) => pub);
  }

  public getStoredEmailAccount(accountId: string, bridgeGroupId: string): StoredEmailAccount | null {
    return (
      this.state.emailAccounts.find(
        (a) => a.id === accountId && a.bridgeGroupId === bridgeGroupId
      ) ?? null
    );
  }

  public updateEmailAccountStatus(
    accountId: string,
    patch: Partial<EmailAccountPublic>
  ): void {
    const acc = this.state.emailAccounts.find((a) => a.id === accountId);
    if (!acc) return;
    Object.assign(acc, patch);
    this.saveState();
  }

  public removeEmailAccount(accountId: string, bridgeGroupId: string): boolean {
    const before = this.state.emailAccounts.length;
    this.state.emailAccounts = this.state.emailAccounts.filter(
      (a) => !(a.id === accountId && a.bridgeGroupId === bridgeGroupId)
    );
    if (this.state.emailAccounts.length === before) return false;
    this.state.emailMessages = this.state.emailMessages.filter((m) => m.accountId !== accountId);
    this.state.emailOutboxQueue = this.state.emailOutboxQueue.filter(
      (q) => q.accountId !== accountId
    );
    this.saveState();
    return true;
  }

  public replaceMessagesForAccount(accountId: string, messages: EmailMessageRecord[]): void {
    this.state.emailMessages = [
      ...messages,
      ...this.state.emailMessages.filter((m) => m.accountId !== accountId),
    ].slice(0, 300);
    this.saveState();
  }

  public addEmailMessage(message: EmailMessageRecord): void {
    this.state.emailMessages.unshift(message);
    this.state.emailMessages = this.state.emailMessages.slice(0, 300);
    this.saveState();
  }

  public getEmailMessages(bridgeGroupId: string): EmailMessageRecord[] {
    const accountIds = new Set(
      this.state.emailAccounts
        .filter((a) => a.bridgeGroupId === bridgeGroupId)
        .map((a) => a.id)
    );
    return this.state.emailMessages
      .filter((m) => accountIds.has(m.accountId))
      .sort((a, b) => new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime());
  }

  public toggleMessageRead(
    messageId: string,
    bridgeGroupId: string,
    unread: boolean
  ): EmailMessageRecord | null {
    const accountIds = new Set(
      this.state.emailAccounts
        .filter((a) => a.bridgeGroupId === bridgeGroupId)
        .map((a) => a.id)
    );
    const msg = this.state.emailMessages.find(
      (m) => m.id === messageId && accountIds.has(m.accountId)
    );
    if (!msg) return null;
    msg.unread = unread;
    this.saveState();
    return msg;
  }

  public toggleMessageStar(
    messageId: string,
    bridgeGroupId: string,
    starred: boolean
  ): EmailMessageRecord | null {
    const accountIds = new Set(
      this.state.emailAccounts
        .filter((a) => a.bridgeGroupId === bridgeGroupId)
        .map((a) => a.id)
    );
    const msg = this.state.emailMessages.find(
      (m) => m.id === messageId && accountIds.has(m.accountId)
    );
    if (!msg) return null;
    msg.starred = starred;
    this.saveState();
    return msg;
  }

  public addQueuedOutboxItem(item: QueuedEmailOutboxItem): void {
    this.state.emailOutboxQueue.unshift(item);
    this.saveState();
  }

  public getOutboxQueue(bridgeGroupId: string): QueuedEmailOutboxItem[] {
    const accountIds = new Set(
      this.state.emailAccounts
        .filter((a) => a.bridgeGroupId === bridgeGroupId)
        .map((a) => a.id)
    );
    return this.state.emailOutboxQueue.filter((q) => accountIds.has(q.accountId));
  }

  public updateOutboxItem(
    itemId: string,
    patch: Partial<QueuedEmailOutboxItem>
  ): QueuedEmailOutboxItem | null {
    const item = this.state.emailOutboxQueue.find((q) => q.id === itemId);
    if (!item) return null;
    Object.assign(item, patch, { updatedAt: new Date().toISOString() });
    this.saveState();
    return item;
  }

  public addReceipt(receipt: ActionReceipt): void {
    this.state.receipts.unshift(receipt);
    this.state.receipts = this.state.receipts.slice(0, 200);
    this.saveState();
  }

  public getReceipts(bridgeGroupId: string): ActionReceipt[] {
    const groupDevices = new Set(
      this.getDevicesInGroup(bridgeGroupId).map((d) => d.deviceId)
    );
    return this.state.receipts.filter((r) => groupDevices.has(r.actorDeviceId));
  }

  public seedSandboxAccountsIfEmpty(
    bridgeGroupId: string,
    provider: EmailProviderId
  ): EmailAccountPublic {
    const now = new Date().toISOString();
    const presets: Record<
      EmailProviderId,
      { email: string; displayName: string; sender: string; subject: string; body: string }
    > = {
      gmail: {
        email: 'sandbox.gmail@example.test',
        displayName: 'Gmail (Sandbox Verification Fixture)',
        sender: 'Operations Desk',
        subject: '[Sandbox Fixture] Daily Bridge Routing Summary',
        body: 'This message is a clearly labeled verification fixture. Connect GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET or Gmail App-Password IMAP/SMTP to fetch live Gmail threads.',
      },
      outlook: {
        email: 'sandbox.outlook@example.test',
        displayName: 'Outlook (Sandbox Verification Fixture)',
        sender: 'Calendar Dispatch',
        subject: '[Sandbox Fixture] Tablet & Workstation Sync Ready',
        body: 'This message is a clearly labeled verification fixture. Connect MICROSOFT_CLIENT_ID / MICROSOFT_CLIENT_SECRET or Office365 IMAP/SMTP to read live Outlook mail.',
      },
      'proton-bridge': {
        email: 'sandbox.proton@example.test',
        displayName: 'Proton Mail (Sandbox Verification Fixture)',
        sender: 'Proton Bridge Notice',
        subject: '[Sandbox Fixture] Zero-Access E2EE Boundary Explanation',
        body: 'Proton Mail enforces zero-access encryption and provides no third-party public OAuth API. For live Proton Mail access, run Proton Mail Bridge locally and enter your Bridge IMAP (127.0.0.1:1143) and SMTP (127.0.0.1:1025) credentials.',
      },
      'custom-imap': {
        email: 'sandbox.imap@example.test',
        displayName: 'Custom IMAP (Sandbox Verification Fixture)',
        sender: 'Postmaster',
        subject: '[Sandbox Fixture] Standard IMAP/SMTP Channel',
        body: 'Verification fixture for custom IMAP/SMTP provider testing.',
      },
    };

    const p = presets[provider];
    const id = `acc_${crypto.randomUUID()}`;
    const authMode: EmailAuthMode = 'sandbox-fixture';
    const account = this.upsertEmailAccount({
      id,
      bridgeGroupId,
      provider,
      authMode,
      emailAddress: p.email,
      displayName: p.displayName,
      status: 'sandbox',
      statusDetail: 'Verification fixture only — not live provider traffic',
      lastSyncedAt: now,
      isSandboxFixture: true,
    });

    this.addEmailMessage({
      id: `msg_${crypto.randomUUID()}`,
      accountId: account.id,
      provider,
      folder: 'inbox',
      fromName: p.sender,
      fromAddress: `noreply+${provider}@example.test`,
      toAddress: p.email,
      subject: p.subject,
      snippet: p.body.slice(0, 96),
      bodyText: p.body,
      receivedAt: now,
      unread: true,
      starred: false,
      isSandboxFixture: true,
    });

    return account;
  }
}

export const portalStore = new PortalStore();

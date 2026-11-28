/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.CONTRACTS
 * TAG: LEEWAY.PORTAL.SHARED.TYPES
 *
 * 5WH:
 * WHAT = Shared TypeScript domain contracts for devices, pairing, dialer work orders, email providers, and governance receipts.
 * WHY = Enforce strict type parity across the Express/WebSocket backend and React PWA client.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/types/portal.ts
 * WHEN = 2026-11-27
 * HOW = Pure TypeScript interfaces and literal unions shared by server and client modules.
 *
 * LICENSE = MIT
 */

export type DeviceRole = 'phone-bridge' | 'companion';

export type PlatformKind = 'android' | 'ios' | 'ipados' | 'windows' | 'macos' | 'linux' | 'web';

export type PermissionStateLabel = 'granted' | 'prompt' | 'denied' | 'unsupported' | 'adapter-required';

export interface DeviceCapabilities {
  telUriHandoff: boolean;
  webNotifications: PermissionStateLabel;
  microphone: PermissionStateLabel;
  pwaInstalled: boolean;
  nativeBridgeAdapter: 'connected' | 'not-installed';
  browserOnline: boolean;
}

export interface DevicePassport {
  deviceId: string;
  deviceName: string;
  role: DeviceRole;
  platform: PlatformKind;
  userAgentSummary: string;
  bridgeGroupId: string;
  online: boolean;
  lastSeenAt: string;
  pairedAt: string;
  capabilities: DeviceCapabilities;
}

export interface PairingCodeRecord {
  code: string;
  issuerDeviceId: string;
  bridgeGroupId: string;
  createdAt: string;
  expiresAt: string;
}

export type DialTruthState =
  | 'DRAFTED'
  | 'WORK_ORDER_CREATED'
  | 'QUEUED_OFFLINE'
  | 'DISPATCHED_TO_PHONE'
  | 'AWAITING_OWNER_APPROVAL'
  | 'HANDOFF_LAUNCHED'
  | 'CALL_ACTIVE'
  | 'CALL_ENDED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'FAILED';

export interface DialWorkOrder {
  id: string;
  workOrderDigest: string;
  idempotencyKey: string;
  bridgeGroupId: string;
  requestedByDeviceId: string;
  requestedByDeviceName: string;
  targetPhoneDeviceId: string | null;
  phoneNumber: string;
  recipientLabel: string;
  note: string;
  state: DialTruthState;
  handoffMethod: 'web-tel-intent' | 'native-telecom-mcp' | 'pending';
  approvalReference: string;
  createdAt: string;
  updatedAt: string;
  queuedOffline: boolean;
  failureReason?: string;
}

export type EmailProviderId = 'gmail' | 'outlook' | 'proton-bridge' | 'custom-imap';

export type EmailAuthMode = 'oauth2' | 'imap-smtp' | 'sandbox-fixture';

export type EmailFolder = 'inbox' | 'sent' | 'starred' | 'outbox-queue';

export interface EmailAccountPublic {
  id: string;
  bridgeGroupId: string;
  provider: EmailProviderId;
  authMode: EmailAuthMode;
  emailAddress: string;
  displayName: string;
  status: 'connected' | 'auth-required' | 'error' | 'sandbox';
  statusDetail: string;
  imapHost?: string;
  imapPort?: number;
  smtpHost?: string;
  smtpPort?: number;
  lastSyncedAt: string | null;
  isSandboxFixture: boolean;
}

export interface EmailMessageRecord {
  id: string;
  accountId: string;
  provider: EmailProviderId;
  folder: EmailFolder;
  fromName: string;
  fromAddress: string;
  toAddress: string;
  subject: string;
  snippet: string;
  bodyText: string;
  receivedAt: string;
  unread: boolean;
  starred: boolean;
  isSandboxFixture: boolean;
  workOrderDigest?: string;
}

export interface QueuedEmailOutboxItem {
  id: string;
  accountId: string;
  toAddress: string;
  subject: string;
  bodyText: string;
  idempotencyKey: string;
  workOrderDigest: string;
  approvalReference: string;
  state: 'QUEUED_OFFLINE' | 'PROVIDER_ACCEPTED' | 'FAILED';
  createdAt: string;
  updatedAt: string;
  errorMessage?: string;
}

export interface ActionReceipt {
  id: string;
  actionType:
    | 'DEVICE_REGISTERED'
    | 'DEVICE_PAIRED'
    | 'ROLE_CHANGED'
    | 'DEVICE_REVOKED'
    | 'DIAL_WORK_ORDER'
    | 'DIAL_STATE_CHANGE'
    | 'EMAIL_ACCOUNT_CONNECTED'
    | 'EMAIL_SENT'
    | 'EMAIL_QUEUED_OFFLINE';
  actorDeviceId: string;
  workOrderDigest: string;
  truthStatus: 'LOCAL_UNVERIFIED_RECEIPT' | 'EXTERNAL_AUTHORITY_RECEIPTED';
  summary: string;
  createdAt: string;
  details: Record<string, string | boolean | number | null>;
}

export interface GovernanceStatusReport {
  productBranding: string;
  creatorAuthority: string;
  formulaFabricConfigured: boolean;
  formulaFabricStatus: 'CONNECTED' | 'BLOCKED_EXTERNAL_AUTHORITY_UNAVAILABLE';
  receiptAuthorityConfigured: boolean;
  receiptAuthorityStatus: 'CONNECTED' | 'LOCAL_UNVERIFIED_RECEIPT_ONLY';
  veritasStatus: 'BLOCKED_EXTERNAL_VERITAS_REQUIRED';
  deviceMcpGatewayConfigured: boolean;
  gmailOAuthConfigured: boolean;
  outlookOAuthConfigured: boolean;
  oauthCallbackUrl: string;
}

export interface PortalSnapshot {
  currentDevice: DevicePassport;
  pairedDevices: DevicePassport[];
  activePhoneBridge: DevicePassport | null;
  dialOrders: DialWorkOrder[];
  emailAccounts: EmailAccountPublic[];
  emailMessages: EmailMessageRecord[];
  emailOutboxQueue: QueuedEmailOutboxItem[];
  receipts: ActionReceipt[];
  governance: GovernanceStatusReport;
}

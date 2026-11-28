/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.UI
 * TAG: LEEWAY.PORTAL.ROOT.APP
 *
 * 5WH:
 * WHAT = Root React application shell coordinating role-aware device passports, live WebSocket bridge presence, remote dialer portal, and unified multi-provider email.
 * WHY = Provide one cohesive cross-device application across phone, tablet, and workstation with crisp solid panels and tactile button ergonomics.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/App.tsx
 * WHEN = 2026-11-27
 * HOW = Coordinates /api/devices/session bootstrap, /ws live presence heartbeats, and clean multi-view navigation.
 *
 * LICENSE = MIT
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mail,
  Moon,
  Phone,
  ShieldCheck,
  Smartphone,
  Sun,
  WifiOff,
} from 'lucide-react';
import { BoundariesAuditView } from './components/BoundariesAuditView';
import { DevicesPairingView } from './components/DevicesPairingView';
import { DialerPortalView } from './components/DialerPortalView';
import { UnifiedMailView } from './components/UnifiedMailView';
import { useOnlineStatus } from './hooks/usePWAInstall';
import type {
  DevicePassport,
  DeviceRole,
  DialTruthState,
  DialWorkOrder,
  EmailAccountPublic,
  EmailMessageRecord,
  EmailProviderId,
  PairingCodeRecord,
  PortalSnapshot,
} from './types/portal';
import {
  detectPlatform,
  probeDeviceCapabilities,
  suggestDeviceRole,
} from './utils/deviceIdentity';

const LEEWAY_API_ORIGIN = (
  (import.meta.env.VITE_LEEWAY_API_ORIGIN as string | undefined) || ''
).replace(/\/+$/, '');

const apiUrl = (path: string): string => `${LEEWAY_API_ORIGIN}${path}`;

const wsUrl = (): string => {
  if (LEEWAY_API_ORIGIN) {
    const parsed = new URL(LEEWAY_API_ORIGIN);
    return `${parsed.protocol === 'https:' ? 'wss:' : 'ws:'}//${parsed.host}/ws`;
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
};

type ActiveTab = 'dialer' | 'mail' | 'devices' | 'audit';

function staticPreviewSnapshot(): PortalSnapshot {
  const now = new Date().toISOString();
  const device: DevicePassport = {
    deviceId: 'static-preview-device',
    deviceName: 'Static Preview',
    role: 'companion',
    platform: 'web',
    userAgentSummary: 'GitHub Pages static preview',
    bridgeGroupId: 'STATIC_PREVIEW',
    online: false,
    lastSeenAt: now,
    pairedAt: now,
    capabilities: {
      telUriHandoff: false,
      webNotifications: 'unsupported',
      microphone: 'adapter-required',
      pwaInstalled: false,
      nativeBridgeAdapter: 'not-installed',
      browserOnline: false,
    },
  };
  return {
    currentDevice: device,
    pairedDevices: [],
    activePhoneBridge: null,
    dialOrders: [],
    emailAccounts: [],
    emailMessages: [],
    emailOutboxQueue: [],
    receipts: [],
    governance: {
      productBranding: 'LeeWay Direct Connect Portal',
      creatorAuthority: 'Creator / Leonard J. Lee',
      formulaFabricConfigured: false,
      formulaFabricStatus: 'BLOCKED_EXTERNAL_AUTHORITY_UNAVAILABLE',
      receiptAuthorityConfigured: false,
      receiptAuthorityStatus: 'LOCAL_UNVERIFIED_RECEIPT_ONLY',
      veritasStatus: 'BLOCKED_EXTERNAL_VERITAS_REQUIRED',
      deviceMcpGatewayConfigured: false,
      gmailOAuthConfigured: false,
      outlookOAuthConfigured: false,
      oauthCallbackUrl: '',
    },
  };
}

export default function App() {
  const [snapshot, setSnapshot] = useState<PortalSnapshot | null>(null);
  const [activeTab, setActiveTab] = useState<ActiveTab>('dialer');
  const [darkMode, setDarkMode] = useState<boolean>(true);
  const [wsConnected, setWsConnected] = useState(false);
  const [bootError, setBootError] = useState<string | null>(null);
  const browserOnline = useOnlineStatus();

  const authMemRef = useRef<{ deviceId: string; deviceToken: string } | null>(null);
  const wsRef = useRef<WebSocket | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [darkMode]);

  const apiFetch = useCallback(async (url: string, init: RequestInit = {}) => {
    const headers = new Headers(init.headers);
    if (!headers.has('Content-Type') && init.body) {
      headers.set('Content-Type', 'application/json');
    }
    if (authMemRef.current) {
      headers.set('Authorization', `Bearer ${authMemRef.current.deviceToken}`);
      headers.set('x-device-id', authMemRef.current.deviceId);
    }
    const res = await fetch(apiUrl(url), { ...init, headers, credentials: 'include' });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
    }
    return data;
  }, []);

  const refreshSnapshot = useCallback(async () => {
    const data = (await apiFetch('/api/portal/snapshot')) as PortalSnapshot;
    setSnapshot(data);
  }, [apiFetch]);

  useEffect(() => {
    let cancelled = false;

    async function bootstrap() {
      try {
        const sessionRes = await fetch(apiUrl('/api/devices/session'), { credentials: 'include' });
        const contentType = sessionRes.headers.get('content-type') || '';
        if (!contentType.includes('application/json')) {
          // Static Pages has no Express backend. Never parse its HTML fallback as JSON.
          if (!cancelled) {
            setBootError('BACKEND_NOT_BOUND_STATIC_PREVIEW');
            setSnapshot(staticPreviewSnapshot());
          }
          return;
        }
        if (sessionRes.ok) {
          const data = (await sessionRes.json()) as { snapshot: PortalSnapshot };
          if (!cancelled) {
            setSnapshot(data.snapshot);
          }
          return;
        }
        // A JSON 401 means the backend is live but this browser has no device
        // passport yet. Register one instead of falling back to static preview.
        if (sessionRes.status !== 401) {
          throw new Error(`Device session check failed (${sessionRes.status}).`);
        }

        const platform = detectPlatform();
        const { role, defaultName } = suggestDeviceRole(platform);
        const capabilities = await probeDeviceCapabilities();

        const regRes = await fetch(apiUrl('/api/devices/register'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({
            deviceName: defaultName,
            role,
            platform,
            userAgentSummary: navigator.userAgent.slice(0, 120),
            capabilities,
          }),
        });
        if (!regRes.ok) {
          throw new Error('Failed to register device passport.');
        }
        const regData = (await regRes.json()) as {
          deviceToken: string;
          snapshot: PortalSnapshot;
        };
        authMemRef.current = {
          deviceId: regData.snapshot.currentDevice.deviceId,
          deviceToken: regData.deviceToken,
        };
        if (!cancelled) {
          setSnapshot(regData.snapshot);
        }
      } catch (err) {
        if (!cancelled) {
          setBootError(err instanceof Error ? err.message : 'Initialization failed.');
        }
      }
    }

    void bootstrap();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!snapshot?.currentDevice.deviceId) return;

    let active = true;
    let reconnectTimer: number | undefined;
    let heartbeatTimer: number | undefined;

    const connect = () => {
      if (!active) return;
      const ws = new WebSocket(wsUrl());
      wsRef.current = ws;

      ws.onopen = async () => {
        setWsConnected(true);
        const caps = await probeDeviceCapabilities();
        ws.send(
          JSON.stringify({
            type: 'bridge:hello',
            deviceId: authMemRef.current?.deviceId,
            deviceToken: authMemRef.current?.deviceToken,
            capabilities: { ...caps, browserOnline: navigator.onLine },
          })
        );

        heartbeatTimer = window.setInterval(async () => {
          if (ws.readyState === WebSocket.OPEN) {
            const latestCaps = await probeDeviceCapabilities();
            ws.send(
              JSON.stringify({
                type: 'bridge:heartbeat',
                capabilities: { ...latestCaps, browserOnline: navigator.onLine },
              })
            );
          }
        }, 15000);
      };

      ws.onmessage = (evt) => {
        try {
          const msg = JSON.parse(evt.data as string) as { event: string; payload: unknown };
          if (msg.event === 'bridge:ready') {
            setSnapshot(msg.payload as PortalSnapshot);
          } else if (msg.event === 'devices:updated') {
            const p = msg.payload as {
              devices: DevicePassport[];
              activePhoneBridge: DevicePassport | null;
            };
            setSnapshot((prev) => {
              if (!prev) return prev;
              const me =
                p.devices.find((d) => d.deviceId === prev.currentDevice.deviceId) ??
                prev.currentDevice;
              return {
                ...prev,
                currentDevice: me,
                pairedDevices: p.devices,
                activePhoneBridge: p.activePhoneBridge,
              };
            });
          } else if (msg.event === 'dial:order_created') {
            const created = msg.payload as DialWorkOrder;
            setSnapshot((prev) => {
              if (!prev) return prev;
              if (prev.dialOrders.some((o) => o.id === created.id)) return prev;
              return { ...prev, dialOrders: [created, ...prev.dialOrders] };
            });
          } else if (msg.event === 'dial:order_updated') {
            const updated = msg.payload as DialWorkOrder;
            setSnapshot((prev) => {
              if (!prev) return prev;
              return {
                ...prev,
                dialOrders: prev.dialOrders.map((o) => (o.id === updated.id ? updated : o)),
              };
            });
          } else if (msg.event === 'email:updated') {
            const p = msg.payload as {
              accounts: EmailAccountPublic[];
              messages: EmailMessageRecord[];
            };
            setSnapshot((prev) =>
              prev ? { ...prev, emailAccounts: p.accounts, emailMessages: p.messages } : prev
            );
          }
        } catch {
          // Ignore invalid socket frames
        }
      };

      ws.onclose = () => {
        setWsConnected(false);
        if (heartbeatTimer) window.clearInterval(heartbeatTimer);
        if (active) {
          reconnectTimer = window.setTimeout(connect, 3000);
        }
      };
    };

    connect();

    return () => {
      active = false;
      if (heartbeatTimer) window.clearInterval(heartbeatTimer);
      if (reconnectTimer) window.clearTimeout(reconnectTimer);
      wsRef.current?.close();
    };
  }, [snapshot?.currentDevice.deviceId]);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        !event.origin.endsWith('.run.app') &&
        !event.origin.includes('localhost') &&
        event.origin !== window.location.origin
      ) {
        return;
      }
      if (event.data?.type === 'LEEWAY_OAUTH_SUCCESS') {
        void refreshSnapshot();
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [refreshSnapshot]);

  const handleCreateDialOrder = async (payload: {
    phoneNumber: string;
    recipientLabel: string;
    note: string;
  }) => {
    await apiFetch('/api/dial/orders', {
      method: 'POST',
      body: JSON.stringify({ ...payload, approvalConfirmed: true }),
    });
    await refreshSnapshot();
  };

  const handleUpdateDialState = async (orderId: string, state: DialTruthState) => {
    await apiFetch(`/api/dial/orders/${encodeURIComponent(orderId)}/state`, {
      method: 'PATCH',
      body: JSON.stringify({ state }),
    });
    await refreshSnapshot();
  };

  const handleUpdateMe = async (updates: { deviceName?: string; role?: DeviceRole }) => {
    const res = (await apiFetch('/api/devices/me', {
      method: 'PATCH',
      body: JSON.stringify(updates),
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  const handleCreatePairingCode = async (): Promise<PairingCodeRecord> => {
    return (await apiFetch('/api/pairing/create', { method: 'POST' })) as PairingCodeRecord;
  };

  const handleClaimPairingCode = async (code: string) => {
    const res = (await apiFetch('/api/pairing/claim', {
      method: 'POST',
      body: JSON.stringify({ code }),
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  const handleRevokeDevice = async (deviceId: string) => {
    const res = (await apiFetch(`/api/devices/${encodeURIComponent(deviceId)}`, {
      method: 'DELETE',
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  const handleRefreshCapabilities = async () => {
    const capabilities = await probeDeviceCapabilities();
    const res = (await apiFetch('/api/devices/me', {
      method: 'PATCH',
      body: JSON.stringify({ capabilities }),
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  const handleConnectImapOrSandbox = async (payload: {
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
  }) => {
    await apiFetch('/api/email/accounts/connect', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    await refreshSnapshot();
  };

  const handleStartOAuthPopup = async (provider: 'gmail' | 'outlook') => {
    const { url } = (await apiFetch(
      `/api/email/oauth/${provider}/url?origin=${encodeURIComponent(window.location.origin)}`
    )) as { url: string };
    const popup = window.open(url, 'leeway_oauth_popup', 'width=560,height=680');
    if (!popup) {
      throw new Error('Popup was blocked. Please allow popups for this site to sign in.');
    }
  };

  const handleSyncAccount = async (accountId: string) => {
    await apiFetch(`/api/email/accounts/${encodeURIComponent(accountId)}/sync`, {
      method: 'POST',
    });
    await refreshSnapshot();
  };

  const handleRemoveAccount = async (accountId: string) => {
    const res = (await apiFetch(`/api/email/accounts/${encodeURIComponent(accountId)}`, {
      method: 'DELETE',
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  const handleToggleMessageFlags = async (
    messageId: string,
    flags: { unread?: boolean; starred?: boolean }
  ) => {
    await apiFetch(`/api/email/messages/${encodeURIComponent(messageId)}`, {
      method: 'PATCH',
      body: JSON.stringify(flags),
    });
    await refreshSnapshot();
  };

  const handleSendEmail = async (payload: {
    accountId: string;
    toAddress: string;
    subject: string;
    bodyText: string;
    queueOffline: boolean;
  }) => {
    await apiFetch('/api/email/send', {
      method: 'POST',
      body: JSON.stringify({ ...payload, approvalConfirmed: true }),
    });
    await refreshSnapshot();
  };

  const handleFlushOutbox = async () => {
    const res = (await apiFetch('/api/email/outbox/flush', {
      method: 'POST',
    })) as { snapshot: PortalSnapshot };
    setSnapshot(res.snapshot);
  };

  if (!snapshot) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600 dark:text-slate-300">
        Initializing LeeWay Portal…
      </div>
    );
  }

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    shortLabel: string;
    icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'dialer', label: 'Dialer Portal', shortLabel: 'Dialer', icon: Phone },
    { id: 'mail', label: 'Unified Mail', shortLabel: 'Mail', icon: Mail },
    { id: 'devices', label: 'Paired Devices', shortLabel: 'Devices', icon: Smartphone },
    { id: 'audit', label: 'Boundaries & Audit', shortLabel: 'Audit', icon: ShieldCheck },
  ];

  return (
    <div className="portal-widget-shell">
      {bootError && (
        <div className="mx-auto mt-3 flex max-w-7xl items-start gap-3 rounded-xl border border-amber-400/40 bg-amber-100 px-4 py-3 text-amber-900 shadow-sm dark:border-amber-300/30 dark:bg-amber-950/40 dark:text-amber-100">
          <WifiOff size={18} className="mt-0.5 shrink-0" />
          <div className="min-w-0 text-xs leading-relaxed">
            <strong className="block font-black">Static Preview - backend not bound</strong>
            Dialer, email and pairing views are visible, but live actions require the owner-approved Express/WebSocket backend. No credentials or communications are active.
          </div>
        </div>
      )}
      <div className="portal-widget-card surface-panel">
      {/* Clean Solid 3-Zone Header */}
      <header className="surface-panel sticky top-0 z-30 shrink-0 border-x-0 border-t-0">
        <div className="mx-auto flex h-14 md:h-16 max-w-7xl items-center justify-between gap-6 px-4 sm:px-6">
          <button
            type="button"
            onClick={() => setActiveTab('dialer')}
            className="inline-flex items-center gap-2 text-base sm:text-lg font-bold tracking-tight text-slate-900 dark:text-white whitespace-nowrap shrink-0"
          >
            <img
              src={`${import.meta.env.BASE_URL}leeway-logo.png`}
              alt=""
              className="h-9 w-9 shrink-0 rounded-lg object-contain"
            />
            <span>LeeWay Portal</span>
          </button>

          <nav className="hidden md:flex items-center gap-2 text-sm font-medium">
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`whitespace-nowrap shrink-0 rounded-lg px-3.5 py-2 text-xs font-semibold ${
                  activeTab === item.id ? 'btn-hard-primary' : 'btn-hard'
                }`}
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab('devices')}
              className="btn-hard-primary min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Pair Device
            </button>
          </div>
        </div>
      </header>

      {/* Workspace Context Bar */}
      <div className="surface-subpanel border-x-0 border-t-0">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6 text-xs text-slate-700 dark:text-slate-300">
          <div className="flex flex-wrap items-center gap-2 tabular-nums">
            <span className="font-medium text-slate-900 dark:text-slate-100">
              {snapshot.currentDevice.deviceName}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {snapshot.currentDevice.role === 'phone-bridge'
                ? 'Primary Phone Bridge'
                : 'Companion Device'}
            </span>
            <span aria-hidden="true">·</span>
            <span
              className={
                wsConnected
                  ? 'text-emerald-600 dark:text-emerald-400 font-medium'
                  : 'text-amber-600 dark:text-amber-400 font-medium'
              }
            >
              {wsConnected ? 'Bridge Connected' : 'Bridge Reconnecting'}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            {!browserOnline && (
              <span className="inline-flex items-center gap-1.5 font-medium text-amber-600 dark:text-amber-400">
                <WifiOff className="h-3.5 w-3.5" aria-hidden="true" />
                Offline Queue
              </span>
            )}
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label="Toggle color theme"
              className="btn-hard inline-flex min-h-[34px] items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold whitespace-nowrap"
            >
              {darkMode ? (
                <>
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  Dark
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Viewport */}
      <main className="mx-auto min-h-0 w-full max-w-7xl flex-1 overflow-y-auto px-4 py-4 sm:px-6 sm:py-5">
        {activeTab === 'dialer' && (
          <DialerPortalView
            currentDevice={snapshot.currentDevice}
            activePhoneBridge={snapshot.activePhoneBridge}
            pairedDevices={snapshot.pairedDevices}
            dialOrders={snapshot.dialOrders}
            browserOnline={browserOnline}
            onCreateDialOrder={handleCreateDialOrder}
            onUpdateDialState={handleUpdateDialState}
            onOpenDevices={() => setActiveTab('devices')}
          />
        )}

        {activeTab === 'mail' && (
          <UnifiedMailView
            accounts={snapshot.emailAccounts}
            messages={snapshot.emailMessages}
            outboxQueue={snapshot.emailOutboxQueue}
            governance={snapshot.governance}
            browserOnline={browserOnline}
            onConnectImapOrSandbox={handleConnectImapOrSandbox}
            onStartOAuthPopup={handleStartOAuthPopup}
            onSyncAccount={handleSyncAccount}
            onRemoveAccount={handleRemoveAccount}
            onToggleMessageFlags={handleToggleMessageFlags}
            onSendEmail={handleSendEmail}
            onFlushOutbox={handleFlushOutbox}
          />
        )}

        {activeTab === 'devices' && (
          <DevicesPairingView
            currentDevice={snapshot.currentDevice}
            pairedDevices={snapshot.pairedDevices}
            onUpdateMe={handleUpdateMe}
            onCreatePairingCode={handleCreatePairingCode}
            onClaimPairingCode={handleClaimPairingCode}
            onRevokeDevice={handleRevokeDevice}
            onRefreshCapabilities={handleRefreshCapabilities}
          />
        )}

        {activeTab === 'audit' && (
          <BoundariesAuditView
            governance={snapshot.governance}
            receipts={snapshot.receipts}
          />
        )}
      </main>

      {/* Quiet Branded Footer */}
      <footer className="surface-panel mt-auto shrink-0 border-x-0 border-b-0 px-4 py-3 sm:px-6">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 sm:flex-row sm:items-center sm:justify-between text-xs text-slate-600 dark:text-slate-300">
          <div className="flex items-center gap-3">
            <img
              src={`${import.meta.env.BASE_URL}leeway-large-logo.webp`}
              alt="LeeWay Portal large emblem"
              className="h-20 w-20 shrink-0 rounded-lg object-cover"
            />
            <span className="font-medium text-slate-800 dark:text-slate-100">
              Powered by Leeway Innovations — A Leeway Industries Product
            </span>
          </div>
          <span>Creator Authority: Leonard J. Lee · LeeWay Standards</span>
        </div>
      </footer>

      {/* Mobile Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile Navigation"
        className="surface-panel md:hidden shrink-0 border-x-0 border-b-0"
      >
        <div className="grid grid-cols-4 h-16">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-semibold ${
                  active
                    ? 'text-blue-600 dark:text-sky-400'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="h-5 w-5" aria-hidden="true" />
                <span className="whitespace-nowrap">{item.shortLabel}</span>
              </button>
            );
          })}
        </div>
      </nav>
      </div>
    </div>
  );
}

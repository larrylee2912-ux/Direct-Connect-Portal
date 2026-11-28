/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.PAIRING
 * TAG: LEEWAY.PORTAL.DEVICES.PAIRING.VIEW
 *
 * 5WH:
 * WHAT = Role-aware device passport manager, 6-character pairing handshake, permission matrix, and paired device roster.
 * WHY = Allow phones, tablets, and desktops running LeeWay Portal to pair securely and monitor live connectivity.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/components/DevicesPairingView.tsx
 * WHEN = 2026-11-27
 * HOW = Uses crisp solid panels and physical hard-face tactile buttons for pairing, role selection, and device revocation.
 *
 * LICENSE = MIT
 */

import React, { useEffect, useState } from 'react';
import {
  Bell,
  Copy,
  KeyRound,
  Laptop,
  Link2,
  ShieldCheck,
  Smartphone,
  Tablet,
  Trash2,
} from 'lucide-react';
import type { DevicePassport, DeviceRole, PairingCodeRecord } from '../types/portal';
import { ConfirmActionModal } from './ConfirmActionModal';
import { PWAInstallButton } from './PWAInstallButton';

interface DevicesPairingViewProps {
  currentDevice: DevicePassport;
  pairedDevices: DevicePassport[];
  onUpdateMe: (updates: { deviceName?: string; role?: DeviceRole }) => Promise<void>;
  onCreatePairingCode: () => Promise<PairingCodeRecord>;
  onClaimPairingCode: (code: string) => Promise<void>;
  onRevokeDevice: (deviceId: string) => Promise<void>;
  onRefreshCapabilities: () => Promise<void>;
}

function deviceIcon(dev: DevicePassport) {
  if (dev.role === 'phone-bridge' || dev.platform === 'ios' || dev.platform === 'android') {
    return Smartphone;
  }
  if (dev.platform === 'ipados') {
    return Tablet;
  }
  return Laptop;
}

export const DevicesPairingView: React.FC<DevicesPairingViewProps> = ({
  currentDevice,
  pairedDevices,
  onUpdateMe,
  onCreatePairingCode,
  onClaimPairingCode,
  onRevokeDevice,
  onRefreshCapabilities,
}) => {
  const [deviceName, setDeviceName] = useState(currentDevice.deviceName);
  const [savingName, setSavingName] = useState(false);
  const [pairingCode, setPairingCode] = useState<PairingCodeRecord | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [claimInput, setClaimInput] = useState('');
  const [claimBusy, setClaimBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [revokeTarget, setRevokeTarget] = useState<DevicePassport | null>(null);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    setDeviceName(currentDevice.deviceName);
  }, [currentDevice.deviceName]);

  useEffect(() => {
    if (!pairingCode) {
      setSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(
        0,
        Math.floor((new Date(pairingCode.expiresAt).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(rem);
      if (rem === 0) setPairingCode(null);
    };
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, [pairingCode]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingName(true);
    setFeedback(null);
    try {
      await onUpdateMe({ deviceName: deviceName.trim() });
      setFeedback({ type: 'ok', text: 'Device passport updated.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Could not update device name.',
      });
    } finally {
      setSavingName(false);
    }
  };

  const handleGenerateCode = async () => {
    setFeedback(null);
    try {
      const rec = await onCreatePairingCode();
      setPairingCode(rec);
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Unable to generate pairing code.',
      });
    }
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimBusy(true);
    setFeedback(null);
    try {
      await onClaimPairingCode(claimInput.trim());
      setClaimInput('');
      setFeedback({ type: 'ok', text: 'Device securely paired into bridge group.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Pairing claim failed.',
      });
    } finally {
      setClaimBusy(false);
    }
  };

  const handleRequestNotifications = async () => {
    if (typeof Notification !== 'undefined' && Notification.requestPermission) {
      await Notification.requestPermission();
      await onRefreshCapabilities();
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    setRevoking(true);
    try {
      await onRevokeDevice(revokeTarget.deviceId);
      setRevokeTarget(null);
      setFeedback({ type: 'ok', text: 'Device access revoked.' });
    } catch (err) {
      setFeedback({
        type: 'err',
        text: err instanceof Error ? err.message : 'Failed to revoke device.',
      });
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Current Device Identity & Role Switcher */}
      <section className="surface-panel rounded-xl p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              This Device Passport
            </h2>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
              ID {currentDevice.deviceId} · Group {currentDevice.bridgeGroupId} · Platform{' '}
              {currentDevice.platform}
            </p>
          </div>
          <PWAInstallButton />
        </div>

        <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label
                htmlFor="device-name-input"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Device Name
              </label>
              <div className="flex items-center gap-2">
                <input
                  id="device-name-input"
                  type="text"
                  value={deviceName}
                  onChange={(e) => setDeviceName(e.target.value)}
                  className="surface-subpanel flex-1 min-h-[42px] rounded-lg px-3 text-sm text-slate-900 dark:text-slate-100"
                />
                <button
                  type="submit"
                  disabled={savingName || !deviceName.trim()}
                  className="btn-hard-dark min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  {savingName ? 'Saving…' : 'Save Name'}
                </button>
              </div>
            </div>

            <div>
              <span className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                Device Role in Bridge Group
              </span>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMe({ role: 'phone-bridge' });
                  }}
                  className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold ${
                    currentDevice.role === 'phone-bridge' ? 'btn-hard-primary' : 'btn-hard'
                  }`}
                >
                  Primary Phone Bridge
                </button>
                <button
                  type="button"
                  onClick={() => {
                    void onUpdateMe({ role: 'companion' });
                  }}
                  className={`min-h-[42px] rounded-lg px-3 py-2 text-xs font-semibold ${
                    currentDevice.role === 'companion' ? 'btn-hard-primary' : 'btn-hard'
                  }`}
                >
                  Companion Device
                </button>
              </div>
              <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
                Set your phone to Primary Phone Bridge so your tablet and workstation can route dial requests to it.
              </p>
            </div>
          </form>

          <div className="surface-subpanel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                Browser & Platform Permission Status
              </h3>
              <button
                type="button"
                onClick={() => {
                  void handleRequestNotifications();
                }}
                className="btn-hard inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-semibold"
              >
                <Bell className="h-3.5 w-3.5" aria-hidden="true" />
                Enable Alerts
              </button>
            </div>
            <dl className="divide-y divide-slate-200 dark:divide-slate-800 text-xs">
              <div className="flex justify-between py-2">
                <dt className="text-slate-600 dark:text-slate-400">OS tel: Dialer Handoff</dt>
                <dd className="font-medium text-emerald-600 dark:text-emerald-400">
                  Supported (Requires Tap)
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600 dark:text-slate-400">Web Notifications</dt>
                <dd className="font-mono capitalize text-slate-800 dark:text-slate-200">
                  {currentDevice.capabilities.webNotifications}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600 dark:text-slate-400">Microphone Permission</dt>
                <dd className="font-mono capitalize text-slate-800 dark:text-slate-200">
                  {currentDevice.capabilities.microphone}
                </dd>
              </div>
              <div className="flex justify-between py-2">
                <dt className="text-slate-600 dark:text-slate-400">Native Telecom Bridge Adapter</dt>
                <dd className="font-medium text-amber-600 dark:text-amber-400">
                  {currentDevice.capabilities.nativeBridgeAdapter === 'connected'
                    ? 'Connected'
                    : 'Not Installed (Browser Mode)'}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </section>

      {/* Pairing Handshake Workbench */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="surface-panel rounded-xl p-6">
          <div className="flex items-center gap-2.5">
            <KeyRound className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Pair a New Device (Issuer)
            </h3>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            Generate a single-use 6-character pairing code valid for 5 minutes and enter it on your phone or tablet.
          </p>

          {pairingCode ? (
            <div className="surface-subpanel mt-4 rounded-xl border-blue-500/50 p-4 flex items-center justify-between gap-4">
              <div>
                <span className="font-mono text-2xl font-bold tracking-widest text-slate-900 dark:text-white tabular-nums">
                  {pairingCode.code}
                </span>
                <p className="mt-1 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  Expires in {Math.floor(secondsLeft / 60)}:
                  {String(secondsLeft % 60).padStart(2, '0')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(pairingCode.code);
                }}
                className="btn-hard min-h-[42px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                Copy
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                void handleGenerateCode();
              }}
              className="btn-hard-primary mt-4 min-h-[44px] inline-flex items-center gap-2 rounded-lg px-5 py-2 text-xs font-semibold"
            >
              Generate Pairing Code
            </button>
          )}
        </section>

        <section className="surface-panel rounded-xl p-6">
          <div className="flex items-center gap-2.5">
            <Link2 className="h-5 w-5 text-blue-600 dark:text-sky-400" aria-hidden="true" />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Join Existing Bridge Group
            </h3>
          </div>
          <p className="mt-1.5 text-xs text-slate-600 dark:text-slate-400">
            Enter the 6-character code generated on your primary phone or paired workstation.
          </p>
          <form onSubmit={handleClaim} className="mt-4 flex items-center gap-2">
            <input
              type="text"
              maxLength={8}
              value={claimInput}
              onChange={(e) => setClaimInput(e.target.value.toUpperCase())}
              placeholder="e.g. K7M9P2"
              className="surface-subpanel flex-1 min-h-[44px] rounded-lg px-3.5 font-mono text-base font-semibold tracking-widest uppercase text-slate-900 dark:text-slate-100"
            />
            <button
              type="submit"
              disabled={claimBusy || claimInput.trim().length < 4}
              className="btn-hard-dark min-h-[44px] rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              {claimBusy ? 'Pairing…' : 'Pair Device'}
            </button>
          </form>
        </section>
      </div>

      {/* Paired Device Roster */}
      <section className="surface-panel rounded-xl p-6">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            Paired Devices ({pairedDevices.length})
          </h3>
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400">
            <ShieldCheck className="h-4 w-4 text-emerald-500" aria-hidden="true" />
            HMAC-SHA256 Token Authenticated
          </span>
        </div>

        <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
          {pairedDevices.map((dev) => {
            const Icon = deviceIcon(dev);
            const isSelf = dev.deviceId === currentDevice.deviceId;
            return (
              <div
                key={dev.deviceId}
                className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="flex items-start gap-3">
                  <div className="surface-subpanel flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-slate-700 dark:text-slate-200">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        {dev.deviceName}
                      </span>
                      {isSelf && (
                        <span className="text-xs font-medium text-blue-600 dark:text-sky-400">
                          This Device
                        </span>
                      )}
                      <span
                        className={`text-xs font-semibold ${
                          dev.online
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : 'text-slate-500 dark:text-slate-400'
                        }`}
                      >
                        {dev.online ? 'Online' : 'Offline'}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      Role: {dev.role === 'phone-bridge' ? 'Primary Phone Bridge' : 'Companion'}
                      <span aria-hidden="true"> · </span>
                      <span className="capitalize">{dev.platform}</span>
                      <span aria-hidden="true"> · </span>
                      <span>Last seen {new Date(dev.lastSeenAt).toLocaleTimeString()}</span>
                    </p>
                  </div>
                </div>

                {!isSelf && (
                  <button
                    type="button"
                    onClick={() => setRevokeTarget(dev)}
                    className="btn-hard-danger min-h-[40px] inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap self-start sm:self-auto"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Revoke Pairing
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <ConfirmActionModal
        open={Boolean(revokeTarget)}
        title="Revoke Paired Device Access"
        description="Revoking this device immediately terminates its WebSocket session and removes its access to your Phone Bridge and connected email mailboxes."
        details={[
          { label: 'Device Name', value: revokeTarget?.deviceName || '—' },
          { label: 'Device ID', value: revokeTarget?.deviceId || '—' },
          { label: 'Role', value: revokeTarget?.role || '—' },
        ]}
        confirmLabel="Revoke Device"
        danger
        busy={revoking}
        onConfirm={() => {
          void handleConfirmRevoke();
        }}
        onCancel={() => setRevokeTarget(null)}
      />
    </div>
  );
};

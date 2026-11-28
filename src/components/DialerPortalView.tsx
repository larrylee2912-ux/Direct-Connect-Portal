/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.DIALER
 * TAG: LEEWAY.PORTAL.REMOTE.DIALER.VIEW
 *
 * 5WH:
 * WHAT = Role-aware Remote Phone Dialer Portal with physical tactile keypad buttons, compact bridge connection indicator, and live dial work orders.
 * WHY = Allow paired tablets and desktops to dial cleanly through an online Phone Bridge with hard button ergonomics and minimal status clutter.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/components/DialerPortalView.tsx
 * WHEN = 2026-11-27
 * HOW = Uses crisp solid panels, raised hardware-style keypad keys, compact bridge indicator, and SHA-256 dial work order dispatch.
 *
 * LICENSE = MIT
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Clock,
  Delete,
  Phone,
  PhoneCall,
  PhoneOff,
  Smartphone,
  Square,
  Wifi,
  WifiOff,
  X,
  XCircle,
} from 'lucide-react';
import type {
  DevicePassport,
  DialTruthState,
  DialWorkOrder,
} from '../types/portal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface DialerPortalViewProps {
  currentDevice: DevicePassport;
  activePhoneBridge: DevicePassport | null;
  pairedDevices: DevicePassport[];
  dialOrders: DialWorkOrder[];
  browserOnline: boolean;
  onCreateDialOrder: (payload: {
    phoneNumber: string;
    recipientLabel: string;
    note: string;
  }) => Promise<void>;
  onUpdateDialState: (orderId: string, state: DialTruthState) => Promise<void>;
  onOpenDevices: () => void;
}

const KEYPAD_KEYS = [
  { digit: '1', sub: '' },
  { digit: '2', sub: 'ABC' },
  { digit: '3', sub: 'DEF' },
  { digit: '4', sub: 'GHI' },
  { digit: '5', sub: 'JKL' },
  { digit: '6', sub: 'MNO' },
  { digit: '7', sub: 'PQRS' },
  { digit: '8', sub: 'TUV' },
  { digit: '9', sub: 'WXYZ' },
  { digit: '*', sub: '' },
  { digit: '0', sub: '+' },
  { digit: '#', sub: '' },
];

function formatTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function stateLabel(state: DialTruthState): { text: string; tone: string } {
  switch (state) {
    case 'QUEUED_OFFLINE':
      return { text: 'Queued Offline', tone: 'text-amber-600 dark:text-amber-400' };
    case 'AWAITING_OWNER_APPROVAL':
      return { text: 'Awaiting Phone Approval', tone: 'text-blue-600 dark:text-sky-400' };
    case 'HANDOFF_LAUNCHED':
      return { text: 'Dialer Handoff Requested', tone: 'text-blue-600 dark:text-sky-400' };
    case 'CALL_ACTIVE':
      return { text: 'Owner Marked Active', tone: 'text-emerald-600 dark:text-emerald-400' };
    case 'CALL_ENDED':
      return { text: 'Owner Marked Ended', tone: 'text-slate-600 dark:text-slate-400' };
    case 'REJECTED':
    case 'CANCELLED':
      return {
        text: state === 'REJECTED' ? 'Rejected' : 'Stopped by Owner',
        tone: 'text-red-600 dark:text-red-400',
      };
    case 'FAILED':
      return { text: 'Failed', tone: 'text-red-600 dark:text-red-400' };
    default:
      return { text: state, tone: 'text-slate-600 dark:text-slate-400' };
  }
}

export const DialerPortalView: React.FC<DialerPortalViewProps> = ({
  currentDevice,
  activePhoneBridge,
  pairedDevices,
  dialOrders,
  browserOnline,
  onCreateDialOrder,
  onUpdateDialState,
  onOpenDevices,
}) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [recipientLabel, setRecipientLabel] = useState('');
  const [note, setNote] = useState('');
  const [filter, setFilter] = useState<'all' | 'queued' | 'active' | 'history'>('all');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [warningDismissed, setWarningDismissed] = useState(false);

  const phoneBridgeOnline = Boolean(activePhoneBridge && activePhoneBridge.online);
  const isPhoneBridge = currentDevice.role === 'phone-bridge';

  const pendingOnPhone = useMemo(
    () =>
      dialOrders.filter(
        (o) =>
          o.state === 'AWAITING_OWNER_APPROVAL' ||
          o.state === 'HANDOFF_LAUNCHED' ||
          o.state === 'CALL_ACTIVE'
      ),
    [dialOrders]
  );

  const filteredOrders = useMemo(() => {
    if (filter === 'queued') {
      return dialOrders.filter((o) => o.state === 'QUEUED_OFFLINE');
    }
    if (filter === 'active') {
      return dialOrders.filter(
        (o) =>
          o.state === 'AWAITING_OWNER_APPROVAL' ||
          o.state === 'HANDOFF_LAUNCHED' ||
          o.state === 'CALL_ACTIVE'
      );
    }
    if (filter === 'history') {
      return dialOrders.filter(
        (o) =>
          o.state === 'CALL_ENDED' ||
          o.state === 'CANCELLED' ||
          o.state === 'REJECTED' ||
          o.state === 'FAILED'
      );
    }
    return dialOrders;
  }, [dialOrders, filter]);

  const handleDigitPress = (digit: string) => {
    setPhoneNumber((prev) => `${prev}${digit}`);
  };

  const handleSubmitDial = async () => {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreateDialOrder({
        phoneNumber: phoneNumber.trim(),
        recipientLabel: recipientLabel.trim(),
        note: note.trim(),
      });
      setConfirmOpen(false);
      setPhoneNumber('');
      setRecipientLabel('');
      setNote('');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to dispatch dial work order.');
    } finally {
      setSubmitting(false);
    }
  };

  const launchNativeTelIntent = async (order: DialWorkOrder) => {
    const cleanTel = order.phoneNumber.replace(/[^\d+*#]/g, '');
    await onUpdateDialState(order.id, 'HANDOFF_LAUNCHED');
    if (cleanTel) {
      window.location.href = `tel:${cleanTel}`;
    }
  };

  const companionCount = pairedDevices.filter((d) => d.role === 'companion').length;

  return (
    <div className="space-y-4">
      <p
        role="note"
        className="rounded-lg border border-sky-500/30 bg-sky-500/10 px-3 py-2 text-xs text-sky-900 dark:text-sky-200"
      >
        This build forwards numbers to the paired phone's OS dialer only. It does not transfer call audio to this tablet or provide in-call controls.
      </p>
      {/* Compact Device Connection Line (No oversized warning block; warning disappears once connected/set up) */}
      {phoneBridgeOnline && activePhoneBridge ? (
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-slate-600 dark:text-slate-300 tabular-nums">
          <div className="flex items-center gap-2">
            <Wifi className="h-3.5 w-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
            <span>
              Connected to{' '}
              <strong className="font-semibold text-slate-900 dark:text-slate-100">
                {activePhoneBridge.deviceName}
              </strong>{' '}
              ({activePhoneBridge.platform})
              {companionCount > 0 ? ` · ${companionCount} paired companion(s)` : ''}
            </span>
          </div>
          <span className="text-slate-500 dark:text-slate-400">OS tel: Handoff</span>
        </div>
      ) : (
        !warningDismissed && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-800 dark:text-amber-300">
            <div className="flex items-center gap-2 min-w-0">
              <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {activePhoneBridge
                  ? `${activePhoneBridge.deviceName} offline — dial requests queue automatically.`
                  : 'No Phone Bridge connected yet.'}
              </span>
              {!activePhoneBridge && (
                <button
                  type="button"
                  onClick={onOpenDevices}
                  className="font-semibold underline underline-offset-2 hover:opacity-80 shrink-0"
                >
                  Set up device
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => setWarningDismissed(true)}
              aria-label="Dismiss notice"
              className="rounded p-0.5 hover:bg-amber-500/20 shrink-0"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )
      )}

      {/* Incoming & Active Call Controls */}
      {pendingOnPhone.length > 0 && (
        <section className="surface-panel rounded-xl border-blue-500/50 p-5">
          <div>
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {isPhoneBridge ? 'Incoming Remote Dial Work Orders' : 'Recorded Call Status'}
            </h3>
            <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
              {isPhoneBridge
                ? 'Approve and launch the OS dialer on this phone, or stop the request.'
                : 'Work-order status is shared with your Phone Bridge; call audio is not streamed here.'}
            </p>
          </div>

          <div className="mt-4 divide-y divide-slate-200 dark:divide-slate-800">
            {pendingOnPhone.map((order) => {
              const label = stateLabel(order.state);
              return (
                <div
                  key={order.id}
                  className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                        {order.phoneNumber}
                      </span>
                      {order.recipientLabel !== order.phoneNumber && (
                        <span className="text-xs text-slate-700 dark:text-slate-300">
                          {order.recipientLabel}
                        </span>
                      )}
                      <span className={`text-xs font-semibold ${label.tone}`}>{label.text}</span>
                    </div>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                      Requested by {order.requestedByDeviceName}
                      <span aria-hidden="true"> · </span>
                      {formatTime(order.createdAt)}
                      {order.note ? ` · ${order.note}` : ''}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    {isPhoneBridge && order.state === 'AWAITING_OWNER_APPROVAL' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            void launchNativeTelIntent(order);
                          }}
                          className="btn-hard-primary inline-flex min-h-[44px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                        >
                          <PhoneCall className="h-4 w-4" aria-hidden="true" />
                          Launch Phone Dialer
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            void onUpdateDialState(order.id, 'REJECTED');
                          }}
                          className="btn-hard inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                        >
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                          Decline
                        </button>
                      </>
                    )}
                    {isPhoneBridge && order.state === 'HANDOFF_LAUNCHED' && (
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateDialState(order.id, 'CALL_ACTIVE');
                        }}
                        className="btn-hard-emerald inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        Record Call Active
                      </button>
                    )}
                    {(order.state === 'HANDOFF_LAUNCHED' || order.state === 'CALL_ACTIVE') && (
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateDialState(order.id, 'CALL_ENDED');
                        }}
                        className="btn-hard-dark inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        <PhoneOff className="h-4 w-4" aria-hidden="true" />
                        Record Call Ended
                      </button>
                    )}
                    {!isPhoneBridge && order.state === 'AWAITING_OWNER_APPROVAL' && (
                      <button
                        type="button"
                        onClick={() => {
                          void onUpdateDialState(order.id, 'CANCELLED');
                        }}
                        className="btn-hard-danger inline-flex min-h-[44px] items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                      >
                        <Square className="h-3.5 w-3.5" aria-hidden="true" />
                        Owner Stop
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Main Split: Physical Hard-Face Keypad + Linked Work Orders */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-stretch">
        <section className="surface-panel lg:col-span-5 rounded-xl p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {isPhoneBridge ? 'Local & Bridge Dialer' : 'Remote Phone Dialer'}
              </h2>
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {phoneBridgeOnline ? 'Live Bridge Route' : 'Offline Queue Route'}
              </span>
            </div>

            {errorMsg && (
              <div className="mt-3 rounded-lg border border-red-400/50 bg-red-500/10 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div className="mt-4">
              <label htmlFor="dial-number-input" className="sr-only">
                Phone number
              </label>
              <div className="surface-subpanel flex items-center gap-2 rounded-xl px-3.5 py-2">
                <input
                  id="dial-number-input"
                  type="tel"
                  value={phoneNumber}
                  onChange={(e) => setPhoneNumber(e.target.value)}
                  placeholder="+1 (555) 234-5678"
                  className="w-full bg-transparent font-mono text-xl font-semibold tracking-tight text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none tabular-nums"
                />
                {phoneNumber && (
                  <button
                    type="button"
                    onClick={() => setPhoneNumber((prev) => prev.slice(0, -1))}
                    aria-label="Backspace digit"
                    className="btn-hard min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg"
                  >
                    <Delete className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>

            <div className="mt-4 grid grid-cols-3 gap-2.5">
              {KEYPAD_KEYS.map((k) => (
                <button
                  key={k.digit}
                  type="button"
                  onClick={() => handleDigitPress(k.digit)}
                  className="btn-hard-key min-h-[58px] rounded-xl flex flex-col items-center justify-center select-none"
                >
                  <span className="font-mono text-xl font-bold leading-none">{k.digit}</span>
                  {k.sub && (
                    <span className="mt-1 text-[10px] font-semibold tracking-wider text-slate-500 dark:text-slate-400">
                      {k.sub}
                    </span>
                  )}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="dial-recipient-label"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Contact Label (Optional)
                </label>
                <input
                  id="dial-recipient-label"
                  type="text"
                  value={recipientLabel}
                  onChange={(e) => setRecipientLabel(e.target.value)}
                  placeholder="Office Front Desk"
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
              <div>
                <label
                  htmlFor="dial-purpose-note"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
                >
                  Call Purpose Note
                </label>
                <input
                  id="dial-purpose-note"
                  type="text"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Follow-up on dispatch"
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-sm text-slate-900 dark:text-slate-100 focus:border-blue-500 focus:outline-none"
                />
              </div>
            </div>
          </div>

          <div className="mt-5 flex items-center gap-3">
            <button
              type="button"
              disabled={!phoneNumber.trim() || !browserOnline}
              onClick={() => setConfirmOpen(true)}
              className="btn-hard-primary flex-1 min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm font-semibold disabled:opacity-50 whitespace-nowrap"
            >
              <Phone className="h-4 w-4" aria-hidden="true" />
              {phoneBridgeOnline ? 'Dial via Phone Bridge' : 'Queue Offline Dial Order'}
            </button>
            {phoneNumber && (
              <button
                type="button"
                onClick={() => setPhoneNumber('')}
                className="btn-hard min-h-[48px] rounded-xl px-4 py-2 text-xs font-semibold whitespace-nowrap"
              >
                Clear
              </button>
            )}
          </div>
        </section>

        <section className="surface-panel lg:col-span-7 rounded-xl p-6 flex flex-col">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                Dial Work Orders & Queue
              </h2>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                Every dial request generates a SHA-256 content-addressed work order before handoff.
              </p>
            </div>

            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'All' },
                  { id: 'queued', label: 'Queued' },
                  { id: 'active', label: 'Active' },
                  { id: 'history', label: 'History' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilter(tab.id)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    filter === tab.id ? 'btn-hard-primary' : 'btn-hard'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 flex-1 divide-y divide-slate-200 dark:divide-slate-800">
            {filteredOrders.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-12 text-center">
                <Smartphone className="h-8 w-8 text-slate-400" aria-hidden="true" />
                <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                  No dial work orders in this view
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-600 dark:text-slate-400">
                  Enter a number on the keypad to dispatch a live call to your Phone Bridge or queue it for automatic replay when your phone reconnects.
                </p>
              </div>
            ) : (
              filteredOrders.map((order) => {
                const st = stateLabel(order.state);
                return (
                  <div
                    key={order.id}
                    className="flex flex-col gap-2.5 py-3.5 sm:flex-row sm:items-center sm:justify-between"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-semibold text-slate-900 dark:text-slate-100 tabular-nums">
                          {order.phoneNumber}
                        </span>
                        {order.recipientLabel !== order.phoneNumber && (
                          <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                            {order.recipientLabel}
                          </span>
                        )}
                        <span className={`text-xs font-semibold ${st.tone}`}>{st.text}</span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 tabular-nums">
                        <span>{formatTime(order.createdAt)}</span>
                        <span aria-hidden="true">·</span>
                        <span>From {order.requestedByDeviceName}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">SHA-256 {order.workOrderDigest.slice(0, 10)}</span>
                        {order.queuedOffline && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                              <Clock className="h-3 w-3" aria-hidden="true" />
                              Offline Queued
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {order.state === 'QUEUED_OFFLINE' && (
                        <button
                          type="button"
                          onClick={() => {
                            void onUpdateDialState(order.id, 'CANCELLED');
                          }}
                          className="btn-hard min-h-[38px] rounded-lg px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          Cancel Queued
                        </button>
                      )}
                      {isPhoneBridge && order.state === 'AWAITING_OWNER_APPROVAL' && (
                        <button
                          type="button"
                          onClick={() => {
                            void launchNativeTelIntent(order);
                          }}
                          className="btn-hard-primary min-h-[38px] rounded-lg px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap"
                        >
                          Launch Dialer
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>
      </div>

      <ConfirmActionModal
        open={confirmOpen}
        title={phoneBridgeOnline ? 'Confirm Remote Dial Work Order' : 'Queue Offline Dial Work Order'}
        description={
          phoneBridgeOnline
            ? 'Your paired Phone Bridge is online. Confirming creates a signed work order and sends it immediately to your phone for OS dialer handoff.'
            : 'Your Phone Bridge is currently offline. Confirming places this dial work order in the offline queue and dispatches it to your phone as soon as it comes online.'
        }
        details={[
          { label: 'Target Number', value: phoneNumber.trim() || '—' },
          { label: 'Contact', value: recipientLabel.trim() || 'Direct Dial' },
          {
            label: 'Phone Bridge',
            value: activePhoneBridge ? activePhoneBridge.deviceName : 'None assigned (Queued)',
          },
          {
            label: 'Handoff Boundary',
            value: phoneBridgeOnline ? 'WebSocket → Owner tel: Intent' : 'Server Offline Queue',
          },
        ]}
        confirmLabel={phoneBridgeOnline ? 'Send Dial Order' : 'Queue Dial Order'}
        busy={submitting}
        onConfirm={() => {
          void handleSubmitDial();
        }}
        onCancel={() => setConfirmOpen(false)}
      />
    </div>
  );
};

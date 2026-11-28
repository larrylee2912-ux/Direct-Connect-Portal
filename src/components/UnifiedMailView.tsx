/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.EMAIL
 * TAG: LEEWAY.PORTAL.UNIFIED.MAIL.VIEW
 *
 * 5WH:
 * WHAT = Unified Multi-Provider Email Client with solid surface panels, physical tactile action buttons, and explicit approval modals.
 * WHY = Consolidate Gmail, Outlook, Proton Mail Bridge, and Custom IMAP accounts in one clean cross-device interface.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/components/UnifiedMailView.tsx
 * WHEN = 2026-11-27
 * HOW = Uses crisp high-contrast panels, hard beveled buttons, and real backend IMAP/SMTP/OAuth routes.
 *
 * LICENSE = MIT
 */

import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Inbox,
  Lock,
  Mail,
  Plus,
  RefreshCw,
  Search,
  Send,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import type {
  EmailAccountPublic,
  EmailFolder,
  EmailMessageRecord,
  EmailProviderId,
  GovernanceStatusReport,
  QueuedEmailOutboxItem,
} from '../types/portal';
import { ConfirmActionModal } from './ConfirmActionModal';

interface UnifiedMailViewProps {
  accounts: EmailAccountPublic[];
  messages: EmailMessageRecord[];
  outboxQueue: QueuedEmailOutboxItem[];
  governance: GovernanceStatusReport;
  browserOnline: boolean;
  onConnectImapOrSandbox: (payload: {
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
  }) => Promise<void>;
  onStartOAuthPopup: (provider: 'gmail' | 'outlook') => Promise<void>;
  onSyncAccount: (accountId: string) => Promise<void>;
  onRemoveAccount: (accountId: string) => Promise<void>;
  onToggleMessageFlags: (
    messageId: string,
    flags: { unread?: boolean; starred?: boolean }
  ) => Promise<void>;
  onSendEmail: (payload: {
    accountId: string;
    toAddress: string;
    subject: string;
    bodyText: string;
    queueOffline: boolean;
  }) => Promise<void>;
  onFlushOutbox: () => Promise<void>;
}

const PROVIDER_META: Record<
  EmailProviderId,
  { label: string; imapDefault: string; imapPort: number; smtpDefault: string; smtpPort: number; secure: boolean }
> = {
  gmail: {
    label: 'Gmail',
    imapDefault: 'imap.gmail.com',
    imapPort: 993,
    smtpDefault: 'smtp.gmail.com',
    smtpPort: 465,
    secure: true,
  },
  outlook: {
    label: 'Outlook',
    imapDefault: 'outlook.office365.com',
    imapPort: 993,
    smtpDefault: 'smtp.office365.com',
    smtpPort: 587,
    secure: true,
  },
  'proton-bridge': {
    label: 'Proton Mail Bridge',
    imapDefault: '127.0.0.1',
    imapPort: 1143,
    smtpDefault: '127.0.0.1',
    smtpPort: 1025,
    secure: false,
  },
  'custom-imap': {
    label: 'Custom IMAP',
    imapDefault: '',
    imapPort: 993,
    smtpDefault: '',
    smtpPort: 465,
    secure: true,
  },
};

function formatDate(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export const UnifiedMailView: React.FC<UnifiedMailViewProps> = ({
  accounts,
  messages,
  outboxQueue,
  governance,
  browserOnline,
  onConnectImapOrSandbox,
  onStartOAuthPopup,
  onSyncAccount,
  onRemoveAccount,
  onToggleMessageFlags,
  onSendEmail,
  onFlushOutbox,
}) => {
  const [selectedAccountId, setSelectedAccountId] = useState<string>('all');
  const [folder, setFolder] = useState<EmailFolder>('inbox');
  const [search, setSearch] = useState('');
  const [selectedMessageId, setSelectedMessageId] = useState<string | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [confirmSendOpen, setConfirmSendOpen] = useState(false);

  const [connectProvider, setConnectProvider] = useState<EmailProviderId>('gmail');
  const [emailAddress, setEmailAddress] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [imapHost, setImapHost] = useState(PROVIDER_META.gmail.imapDefault);
  const [imapPort, setImapPort] = useState(String(PROVIDER_META.gmail.imapPort));
  const [smtpHost, setSmtpHost] = useState(PROVIDER_META.gmail.smtpDefault);
  const [smtpPort, setSmtpPort] = useState(String(PROVIDER_META.gmail.smtpPort));
  const [password, setPassword] = useState('');
  const [connectError, setConnectError] = useState<string | null>(null);
  const [connecting, setConnecting] = useState(false);

  const [composeAccountId, setComposeAccountId] = useState<string>('');
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const switchConnectProvider = (p: EmailProviderId) => {
    setConnectProvider(p);
    setConnectError(null);
    setImapHost(PROVIDER_META[p].imapDefault);
    setImapPort(String(PROVIDER_META[p].imapPort));
    setSmtpHost(PROVIDER_META[p].smtpDefault);
    setSmtpPort(String(PROVIDER_META[p].smtpPort));
  };

  const filteredMessages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return messages.filter((m) => {
      if (selectedAccountId !== 'all' && m.accountId !== selectedAccountId) return false;
      if (folder === 'starred') {
        if (!m.starred) return false;
      } else if (folder !== 'outbox-queue' && m.folder !== folder) {
        return false;
      }
      if (!q) return true;
      return (
        m.subject.toLowerCase().includes(q) ||
        m.fromName.toLowerCase().includes(q) ||
        m.fromAddress.toLowerCase().includes(q) ||
        m.snippet.toLowerCase().includes(q)
      );
    });
  }, [messages, selectedAccountId, folder, search]);

  const selectedMessage = useMemo(
    () => messages.find((m) => m.id === selectedMessageId) ?? null,
    [messages, selectedMessageId]
  );

  const openComposer = (replyTarget?: EmailMessageRecord) => {
    const defaultAcc =
      (selectedAccountId !== 'all'
        ? accounts.find((a) => a.id === selectedAccountId)
        : accounts[0]) ?? null;
    setComposeAccountId(replyTarget?.accountId || defaultAcc?.id || '');
    setComposeTo(replyTarget ? replyTarget.fromAddress : '');
    setComposeSubject(
      replyTarget
        ? replyTarget.subject.startsWith('Re:')
          ? replyTarget.subject
          : `Re: ${replyTarget.subject}`
        : ''
    );
    setComposeBody(
      replyTarget
        ? `\n\n--- Original Message ---\nFrom: ${replyTarget.fromName} <${replyTarget.fromAddress}>\n${replyTarget.bodyText}`
        : ''
    );
    setSendError(null);
    setComposeOpen(true);
  };

  const handleConnectImap = async (e: React.FormEvent) => {
    e.preventDefault();
    setConnecting(true);
    setConnectError(null);
    try {
      await onConnectImapOrSandbox({
        provider: connectProvider,
        mode: 'imap-smtp',
        emailAddress,
        displayName,
        imapHost,
        imapPort: Number(imapPort),
        imapSecure: connectProvider !== 'proton-bridge',
        smtpHost,
        smtpPort: Number(smtpPort),
        smtpSecure: Number(smtpPort) === 465,
        username: emailAddress,
        password,
      });
      setConnectModalOpen(false);
      setPassword('');
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Unable to verify mail connection.');
    } finally {
      setConnecting(false);
    }
  };

  const handleLoadSandbox = async (provider: EmailProviderId) => {
    setConnecting(true);
    setConnectError(null);
    try {
      await onConnectImapOrSandbox({ provider, mode: 'sandbox-fixture' });
      setConnectModalOpen(false);
    } catch (err) {
      setConnectError(err instanceof Error ? err.message : 'Failed to load sandbox fixture.');
    } finally {
      setConnecting(false);
    }
  };

  const handleConfirmedSend = async () => {
    setSending(true);
    setSendError(null);
    try {
      await onSendEmail({
        accountId: composeAccountId,
        toAddress: composeTo,
        subject: composeSubject,
        bodyText: composeBody,
        queueOffline: !browserOnline,
      });
      setConfirmSendOpen(false);
      setComposeOpen(false);
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Email send failed.');
      setConfirmSendOpen(false);
    } finally {
      setSending(false);
    }
  };

  const composeAccount = accounts.find((a) => a.id === composeAccountId) ?? null;

  return (
    <div className="space-y-4">
      {/* Unified Mail Top Toolbar */}
      <div className="surface-panel flex flex-col gap-3 rounded-xl p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="btn-hard inline-flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            Connect Account
          </button>

          <button
            type="button"
            disabled={accounts.length === 0}
            onClick={() => openComposer()}
            className="btn-hard-primary inline-flex min-h-[42px] items-center gap-2 rounded-lg px-4 py-2 text-xs font-semibold disabled:opacity-50 whitespace-nowrap"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Compose Email
          </button>

          {outboxQueue.some((q) => q.state !== 'PROVIDER_ACCEPTED') && (
            <button
              type="button"
              disabled={!browserOnline}
              onClick={() => {
                void onFlushOutbox();
              }}
              className="btn-hard inline-flex min-h-[42px] items-center gap-2 rounded-lg px-3.5 py-2 text-xs font-semibold text-amber-700 dark:text-amber-300 disabled:opacity-50 whitespace-nowrap"
            >
              <UploadCloud className="h-4 w-4" aria-hidden="true" />
              Flush Outbox ({outboxQueue.filter((q) => q.state !== 'PROVIDER_ACCEPTED').length})
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-72">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search across all mailboxes…"
            className="surface-subpanel w-full min-h-[40px] rounded-lg pl-9 pr-3 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {/* 3-Pane Responsive Mailbox */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <aside className="surface-panel lg:col-span-3 rounded-xl p-4 space-y-5">
          <div>
            <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400 mb-2">
              Folders
            </h3>
            <div className="space-y-1.5">
              {(
                [
                  { id: 'inbox', label: 'Unified Inbox', icon: Inbox },
                  { id: 'starred', label: 'Starred', icon: Star },
                  { id: 'sent', label: 'Sent', icon: Send },
                  { id: 'outbox-queue', label: 'Offline Outbox', icon: UploadCloud },
                ] as const
              ).map((f) => {
                const Icon = f.icon;
                const active = folder === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setFolder(f.id);
                      setSelectedMessageId(null);
                    }}
                    className={`w-full min-h-[40px] flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold ${
                      active ? 'btn-hard-primary' : 'btn-hard'
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-4 w-4" aria-hidden="true" />
                      {f.label}
                    </span>
                    {f.id === 'outbox-queue' && outboxQueue.length > 0 && (
                      <span className="font-mono tabular-nums text-xs">{outboxQueue.length}</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="border-t border-slate-200 dark:border-slate-800 pt-4">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-xs font-semibold text-slate-600 dark:text-slate-400">
                Connected Accounts ({accounts.length})
              </h3>
            </div>

            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setSelectedAccountId('all')}
                className={`w-full min-h-[40px] flex items-center justify-between rounded-lg px-3 py-2 text-xs font-semibold ${
                  selectedAccountId === 'all' ? 'btn-hard-primary' : 'btn-hard'
                }`}
              >
                <span>All Accounts</span>
                <span className="font-mono tabular-nums">{messages.length}</span>
              </button>

              {accounts.map((acc) => (
                <div
                  key={acc.id}
                  className={`surface-subpanel rounded-lg p-2.5 ${
                    selectedAccountId === acc.id ? 'border-blue-500 ring-1 ring-blue-500/40' : ''
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedAccountId(acc.id)}
                    className="w-full text-left"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {PROVIDER_META[acc.provider].label}
                      </span>
                      <span
                        className={`text-[11px] font-medium ${
                          acc.isSandboxFixture
                            ? 'text-amber-600 dark:text-amber-400'
                            : acc.status === 'error'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {acc.isSandboxFixture ? 'Sandbox' : acc.status}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400 truncate">
                      {acc.emailAddress}
                    </p>
                  </button>
                  <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-200 dark:border-slate-800 pt-2">
                    <button
                      type="button"
                      disabled={syncingId === acc.id}
                      onClick={() => {
                        setSyncingId(acc.id);
                        void onSyncAccount(acc.id).finally(() => setSyncingId(null));
                      }}
                      className="btn-hard inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold"
                    >
                      <RefreshCw
                        className={`h-3 w-3 ${syncingId === acc.id ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      Sync
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void onRemoveAccount(acc.id);
                      }}
                      className="btn-hard inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-semibold text-red-600 dark:text-red-400"
                    >
                      <Trash2 className="h-3 w-3" aria-hidden="true" />
                      Remove
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Message List */}
        <section
          className={`surface-panel lg:col-span-4 rounded-xl overflow-hidden ${
            selectedMessage ? 'hidden lg:block' : 'block'
          }`}
        >
          <div className="border-b border-slate-200 dark:border-slate-800 px-4 py-3 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {folder === 'outbox-queue'
                ? 'Offline Outbox Queue'
                : `${folder.charAt(0).toUpperCase() + folder.slice(1)}`}
            </h3>
            <span className="text-xs text-slate-600 dark:text-slate-400 tabular-nums">
              {folder === 'outbox-queue'
                ? `${outboxQueue.length} queued`
                : `${filteredMessages.length} messages`}
            </span>
          </div>

          {folder === 'outbox-queue' ? (
            <div className="divide-y divide-slate-200 dark:divide-slate-800">
              {outboxQueue.length === 0 ? (
                <div className="p-8 text-center text-xs text-slate-600 dark:text-slate-400">
                  No queued outbound emails. Messages composed while offline appear here until flushed.
                </div>
              ) : (
                outboxQueue.map((item) => (
                  <div key={item.id} className="p-4">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">
                        To: {item.toAddress}
                      </span>
                      <span
                        className={`text-xs font-semibold ${
                          item.state === 'PROVIDER_ACCEPTED'
                            ? 'text-emerald-600 dark:text-emerald-400'
                            : item.state === 'FAILED'
                            ? 'text-red-600 dark:text-red-400'
                            : 'text-amber-600 dark:text-amber-400'
                        }`}
                      >
                        {item.state}
                      </span>
                    </div>
                    <p className="mt-1 text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                      {item.subject}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      SHA-256 {item.workOrderDigest.slice(0, 12)} · {formatDate(item.createdAt)}
                    </p>
                    {item.errorMessage && (
                      <p className="mt-1 text-xs text-red-500">{item.errorMessage}</p>
                    )}
                  </div>
                ))
              )}
            </div>
          ) : filteredMessages.length === 0 ? (
            <div className="flex flex-col items-center justify-center p-10 text-center">
              <Mail className="h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-800 dark:text-slate-200">
                {accounts.length === 0 ? 'No email accounts connected yet' : 'No messages match this view'}
              </p>
              <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 max-w-xs">
                Connect Gmail, Outlook, or Proton Mail Bridge (IMAP/SMTP), or load labeled Sandbox Fixtures to test multi-account mail.
              </p>
              {accounts.length === 0 && (
                <button
                  type="button"
                  onClick={() => setConnectModalOpen(true)}
                  className="btn-hard-primary mt-4 min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Connect First Mailbox
                </button>
              )}
            </div>
          ) : (
            <div className="divide-y divide-slate-200 dark:divide-slate-800 max-h-[580px] overflow-y-auto">
              {filteredMessages.map((msg) => {
                const active = selectedMessageId === msg.id;
                return (
                  <button
                    key={msg.id}
                    type="button"
                    onClick={() => {
                      setSelectedMessageId(msg.id);
                      if (msg.unread) {
                        void onToggleMessageFlags(msg.id, { unread: false });
                      }
                    }}
                    className={`w-full text-left p-4 transition-colors ${
                      active
                        ? 'bg-blue-50 dark:bg-blue-950/40'
                        : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`text-xs truncate ${
                          msg.unread
                            ? 'font-bold text-slate-900 dark:text-white'
                            : 'font-medium text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {msg.fromName}
                      </span>
                      <span className="text-[11px] text-slate-600 dark:text-slate-400 tabular-nums shrink-0">
                        {formatDate(msg.receivedAt)}
                      </span>
                    </div>
                    <p
                      className={`mt-1 text-sm truncate ${
                        msg.unread
                          ? 'font-semibold text-slate-900 dark:text-white'
                          : 'font-medium text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      {msg.subject}
                    </p>
                    <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">
                      {PROVIDER_META[msg.provider].label}
                      <span aria-hidden="true"> · </span>
                      {msg.isSandboxFixture ? 'Sandbox Fixture · ' : ''}
                      {msg.snippet}
                    </p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Reading Pane */}
        <section
          className={`surface-panel lg:col-span-5 rounded-xl p-6 ${
            selectedMessage ? 'block' : 'hidden lg:flex lg:flex-col lg:items-center lg:justify-center'
          }`}
        >
          {selectedMessage ? (
            <div className="space-y-4 w-full">
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => setSelectedMessageId(null)}
                  className="btn-hard lg:hidden inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-semibold"
                >
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                  Back to Inbox
                </button>
                <div className="flex items-center gap-2 ml-auto">
                  <button
                    type="button"
                    onClick={() => {
                      void onToggleMessageFlags(selectedMessage.id, {
                        starred: !selectedMessage.starred,
                      });
                    }}
                    className="btn-hard min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg"
                    aria-label="Toggle star"
                  >
                    <Star
                      className={`h-4 w-4 ${
                        selectedMessage.starred ? 'fill-amber-500 text-amber-500' : ''
                      }`}
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => openComposer(selectedMessage)}
                    className="btn-hard-primary min-h-[40px] rounded-lg px-4 py-2 text-xs font-semibold"
                  >
                    Reply
                  </button>
                </div>
              </div>

              <div className="border-b border-slate-200 dark:border-slate-800 pb-4">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  {selectedMessage.subject}
                </h2>
                <p className="mt-2 text-xs text-slate-700 dark:text-slate-300 tabular-nums">
                  <span className="font-semibold">{selectedMessage.fromName}</span>{' '}
                  &lt;{selectedMessage.fromAddress}&gt;
                  <span aria-hidden="true"> · </span>
                  <span>To {selectedMessage.toAddress}</span>
                  <span aria-hidden="true"> · </span>
                  <span>{formatDate(selectedMessage.receivedAt)}</span>
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Provider: {PROVIDER_META[selectedMessage.provider].label}
                  {selectedMessage.isSandboxFixture && ' · Verification Sandbox Fixture'}
                </p>
              </div>

              <div className="whitespace-pre-wrap text-sm leading-relaxed text-slate-800 dark:text-slate-200">
                {selectedMessage.bodyText}
              </div>
            </div>
          ) : (
            <div className="text-center py-12">
              <Mail className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
              <p className="mt-3 text-sm font-medium text-slate-700 dark:text-slate-300">
                Select a message to read
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Unified threads from Gmail, Outlook, and Proton Mail Bridge open here.
              </p>
            </div>
          )}
        </section>
      </div>

      {/* Connect Email Account Modal */}
      {connectModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="connect-mail-title"
        >
          <div className="surface-panel w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3
                  id="connect-mail-title"
                  className="text-base font-semibold text-slate-900 dark:text-slate-100"
                >
                  Connect Email Provider
                </h3>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
                  Credentials are encrypted at rest with AES-256-GCM on the portal server.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConnectModalOpen(false)}
                aria-label="Close modal"
                className="btn-hard min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {(
                [
                  { id: 'gmail', label: 'Gmail' },
                  { id: 'outlook', label: 'Outlook' },
                  { id: 'proton-bridge', label: 'Proton Mail' },
                  { id: 'custom-imap', label: 'Custom IMAP' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => switchConnectProvider(tab.id)}
                  className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-semibold whitespace-nowrap ${
                    connectProvider === tab.id ? 'btn-hard-primary' : 'btn-hard'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {connectError && (
              <div className="mt-4 rounded-lg border border-red-400/50 bg-red-500/15 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {connectError}
              </div>
            )}

            {connectProvider === 'gmail' && (
              <div className="surface-subpanel mt-4 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Google OAuth 2.0 (Gmail REST API)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {governance.gmailOAuthConfigured ? 'Configured' : 'Env Vars Unset'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => {
                    setConnectError(null);
                    void onStartOAuthPopup('gmail').catch((err) =>
                      setConnectError(err instanceof Error ? err.message : 'OAuth error')
                    );
                  }}
                  className="btn-hard-dark w-full min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Sign in with Google OAuth 2.0
                </button>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Callback URI: <span className="font-mono">{governance.oauthCallbackUrl}</span>. Or connect below with a Google App Password via IMAP/SMTP.
                </p>
              </div>
            )}

            {connectProvider === 'outlook' && (
              <div className="surface-subpanel mt-4 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                    Microsoft Entra OAuth 2.0 (Graph Mail API)
                  </span>
                  <span className="text-[11px] text-slate-500 dark:text-slate-400">
                    {governance.outlookOAuthConfigured ? 'Configured' : 'Env Vars Unset'}
                  </span>
                </div>
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => {
                    setConnectError(null);
                    void onStartOAuthPopup('outlook').catch((err) =>
                      setConnectError(err instanceof Error ? err.message : 'OAuth error')
                    );
                  }}
                  className="btn-hard-dark w-full min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold"
                >
                  Sign in with Microsoft OAuth 2.0
                </button>
                <p className="text-[11px] text-slate-600 dark:text-slate-400">
                  Callback URI: <span className="font-mono">{governance.oauthCallbackUrl}</span>. Or connect below via Office365 IMAP/SMTP.
                </p>
              </div>
            )}

            {connectProvider === 'proton-bridge' && (
              <div className="surface-subpanel mt-4 rounded-xl p-4">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900 dark:text-slate-100">
                  <Lock className="h-4 w-4 text-blue-600 dark:text-sky-400" aria-hidden="true" />
                  Proton Mail Zero-Access Encryption Boundary
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  Proton Mail does not offer a public third-party OAuth REST API. Run Proton Mail Bridge on your host and enter your Bridge-generated password below (defaults: IMAP 127.0.0.1:1143, SMTP 127.0.0.1:1025).
                </p>
              </div>
            )}

            <form onSubmit={handleConnectImap} className="mt-4 space-y-3">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    required
                    value={emailAddress}
                    onChange={(e) => setEmailAddress(e.target.value)}
                    placeholder="user@domain.com"
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    Display Name
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Primary Inbox"
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    IMAP Host
                  </label>
                  <input
                    type="text"
                    required
                    value={imapHost}
                    onChange={(e) => setImapHost(e.target.value)}
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    IMAP Port
                  </label>
                  <input
                    type="number"
                    required
                    value={imapPort}
                    onChange={(e) => setImapPort(e.target.value)}
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    SMTP Host
                  </label>
                  <input
                    type="text"
                    required
                    value={smtpHost}
                    onChange={(e) => setSmtpHost(e.target.value)}
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 font-mono text-xs text-slate-900 dark:text-slate-100"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    SMTP Port
                  </label>
                  <input
                    type="number"
                    required
                    value={smtpPort}
                    onChange={(e) => setSmtpPort(e.target.value)}
                    className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 font-mono text-xs text-slate-900 dark:text-slate-100 tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  {connectProvider === 'proton-bridge'
                    ? 'Proton Mail Bridge Password'
                    : 'App Password / Account Password'}
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  disabled={connecting}
                  onClick={() => {
                    void handleLoadSandbox(connectProvider);
                  }}
                  className="btn-hard min-h-[42px] rounded-lg px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
                >
                  Load Labeled Sandbox Fixture
                </button>
                <button
                  type="submit"
                  disabled={connecting}
                  className="btn-hard-primary min-h-[42px] rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-60 whitespace-nowrap"
                >
                  {connecting ? 'Verifying IMAP…' : 'Verify & Connect IMAP'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Compose Email Modal */}
      {composeOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="compose-mail-title"
        >
          <div className="surface-panel w-full max-w-lg rounded-2xl p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3
                id="compose-mail-title"
                className="text-base font-semibold text-slate-900 dark:text-slate-100"
              >
                Compose Email
              </h3>
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                aria-label="Close composer"
                className="btn-hard min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {sendError && (
              <div className="rounded-lg border border-red-400/50 bg-red-500/15 px-3 py-2 text-xs text-red-700 dark:text-red-300">
                {sendError}
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  From Account
                </label>
                <select
                  value={composeAccountId}
                  onChange={(e) => setComposeAccountId(e.target.value)}
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                >
                  {accounts.map((a) => (
                    <option key={a.id} value={a.id}>
                      {PROVIDER_META[a.provider].label} — {a.emailAddress}
                      {a.isSandboxFixture ? ' (Sandbox)' : ''}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  To
                </label>
                <input
                  type="email"
                  required
                  value={composeTo}
                  onChange={(e) => setComposeTo(e.target.value)}
                  placeholder="recipient@example.com"
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Subject
                </label>
                <input
                  type="text"
                  required
                  value={composeSubject}
                  onChange={(e) => setComposeSubject(e.target.value)}
                  placeholder="Subject line"
                  className="surface-subpanel w-full min-h-[40px] rounded-lg px-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Message Body
                </label>
                <textarea
                  rows={6}
                  value={composeBody}
                  onChange={(e) => setComposeBody(e.target.value)}
                  className="surface-subpanel w-full rounded-lg p-3 text-xs text-slate-900 dark:text-slate-100"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setComposeOpen(false)}
                className="btn-hard min-h-[42px] rounded-lg px-4 py-2 text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!composeAccountId || !composeTo.trim() || !composeSubject.trim()}
                onClick={() => setConfirmSendOpen(true)}
                className="btn-hard-primary min-h-[42px] rounded-lg px-5 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {browserOnline ? 'Review & Send' : 'Review & Queue Offline'}
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmActionModal
        open={confirmSendOpen}
        title={browserOnline ? 'Confirm Outbound Email' : 'Queue Email in Offline Outbox'}
        description={
          browserOnline
            ? 'Review the sending account and recipient carefully before dispatching this email.'
            : 'Network connectivity is currently offline. Confirming places this email in the Offline Outbox Queue until connectivity returns.'
        }
        details={[
          {
            label: 'From Account',
            value: composeAccount
              ? `${PROVIDER_META[composeAccount.provider].label} (${composeAccount.emailAddress})`
              : '—',
          },
          { label: 'Recipient', value: composeTo.trim() || '—' },
          { label: 'Subject', value: composeSubject.trim() || '—' },
          {
            label: 'Mode',
            value: composeAccount?.isSandboxFixture
              ? 'Sandbox Verification Fixture'
              : browserOnline
              ? 'Live Provider Dispatch'
              : 'Offline Outbox Queue',
          },
        ]}
        confirmLabel={browserOnline ? 'Confirm & Send' : 'Queue Offline'}
        busy={sending}
        onConfirm={() => {
          void handleConfirmedSend();
        }}
        onCancel={() => setConfirmSendOpen(false)}
      />
    </div>
  );
};

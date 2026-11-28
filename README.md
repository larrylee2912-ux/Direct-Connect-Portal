<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.README

5WH:
WHAT = Authoritative project README covering architecture, installation, interfaces, security, testing, and LeeWay compliance for LeeWay Portal.
WHY = Satisfy LeeWay Standards Section 13 mandatory documentation requirements.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = README.md
WHEN = 2026-11-27
HOW = Standard Markdown aligned strictly with implemented files, scripts, and endpoints.

LICENSE = MIT
-->

# LeeWay Portal

**Powered by Leeway Innovations — A Leeway Industries Product**

---

## 1. Official Project Name

**LeeWay Portal** (`leeway-portal`)

## 2. Project Purpose and Operational Responsibilities

LeeWay Portal is a single, installable Progressive Web App (PWA) and Node.js Express/WebSocket application designed to run cohesively across a user's phone, tablet, and workstation as one unified system:

1. **Role-Aware Device Pairing**: Devices register cryptographic passports, assume either the `phone-bridge` or `companion` role, and pair into a shared bridge group using single-use 6-character pairing codes with a 5-minute TTL.
2. **Remote Phone Dialer Portal**: Companion tablets and desktops inspect Phone Bridge WebSocket presence, create SHA-256 content-addressed dial work orders, and queue orders while the phone is offline. The current implementation forwards numbers to the paired phone's OS `tel:` dialer; it does not transfer call audio or provide in-call controls.
3. **Unified Multi-Provider Email Client**: Connects multiple email accounts—**Gmail** (Google OAuth 2.0 REST API or App-Password IMAP/SMTP), **Outlook** (Microsoft Graph OAuth 2.0 or IMAP/SMTP), **Proton Mail** (via local/host Proton Mail Bridge IMAP/SMTP), and **Custom IMAP/SMTP**—plus explicitly labeled Sandbox Verification Fixtures and an offline outbox queue.

## 3. Creator and Organizational Authority

- **Creator Authority**: Leonard J. Lee
- **Organization**: Leeway Innovations — A Leeway Industries Product
- **Governing Hierarchy**: Creator/Human Authority → LeeWay Standards → Root of Trust → LeeWay Runtime → Agent Lee → LeeWay Harness → LeeWay Formula → Authorized Tools/Adapters → Execution → Veritas → Receipt Authority → Learning Ledger.

## 4. LeeWay Standards Compliance Requirements

This repository complies with LeeWay Standards laws (`AGENTS.md`, `PERMANENT-ENGINEERING-RULES.md` R01–R25, `LEEWAY-CANONICAL-ENGINEERING-LAWS.md`) inspected from `https://github.com/4citeB4U/LeeWay-Standards`, `https://github.com/4citeB4U/LeeWay-Agent-Skills`, and `https://github.com/4citeB4U/LEEWAY-DEVICE-BRIDGE`:

- Every authored source file carries a `LEEWAY HEADER — DO NOT REMOVE` block with `REGION`, `TAG`, `5WH`, and `LICENSE`.
- Zero unauthorized external AI SDKs or platform watermarks.
- Explicit human approval dialogs guard external dialing, email sending, and device revocation (R24).
- External authority integrations (`LEEWAY_FORMULA_FABRIC_URL`, `LEEWAY_RECEIPT_AUTHORITY_URL`, independent Veritas) are never fabricated and report `BLOCKED_EXTERNAL_*` / `LOCAL_UNVERIFIED_RECEIPT_ONLY` when unconfigured.

## 5. Application Architecture

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 + `vite-plugin-pwa`, featuring a compact, centered widget-style app panel, solid high-contrast surface panels, physical beveled tactile buttons, tablet viewports, and mobile thumb-zone navigation.
- **Backend (`server.ts`, `server/*.ts`)**: Express HTTP server + `ws` WebSocket server sharing port `3000`, hosting device passport authentication (`HttpOnly` cookie + in-memory Bearer token), real-time presence heartbeats, offline queue replay, AES-256-GCM credential encryption, and multi-provider IMAP/SMTP/OAuth adapters.

## 6. Actual Directory Structure

```text
.
├── .env.example
├── .gitignore
├── ARCHITECTURE.md
├── CHANGELOG.md
├── INTEGRATION.md
├── README.md
├── SECURITY.md
├── TESTING.md
├── index.html
├── metadata.json
├── package.json
├── public/
│   ├── apple-touch-icon.png
│   ├── icon.svg
│   ├── leeway-logo.png
│   ├── pwa-192x192.png
│   ├── pwa-512x512.png
│   └── pwa-maskable-512x512.png
├── server/
│   ├── email-adapters.ts
│   ├── leeway-governance.ts
│   └── store.ts
├── server.ts
├── src/
│   ├── App.tsx
│   ├── components/
│   │   ├── BoundariesAuditView.tsx
│   │   ├── ConfirmActionModal.tsx
│   │   ├── DevicesPairingView.tsx
│   │   ├── DialerPortalView.tsx
│   │   ├── PWAInstallButton.tsx
│   │   └── UnifiedMailView.tsx
│   ├── hooks/
│   │   └── usePWAInstall.ts
│   ├── index.css
│   ├── main.tsx
│   ├── types/
│   │   └── portal.ts
│   └── utils/
│       └── deviceIdentity.ts
├── tests/
│   └── portal.test.ts
├── tsconfig.json
└── vite.config.ts
```

## 7. Installation Prerequisites

- Node.js `>= 20.x` (tested on Node `v22`)
- `npm` `>= 10.x`
- Optional for live OAuth: Google Cloud OAuth 2.0 Web Client (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and/or Microsoft Entra ID App (`MICROSOFT_CLIENT_ID`, `MICROSOFT_CLIENT_SECRET`).
- Optional for live Proton Mail: Proton Mail Bridge running on the host or reachable bridge endpoint (`127.0.0.1:1143` IMAP / `127.0.0.1:1025` SMTP).

## 8. Complete Installation Instructions

```bash
npm install
cp .env.example .env
```

## 9. Configuration Instructions

Edit `.env` and configure `APP_URL`, `SESSION_SECRET`, and any optional OAuth or external LeeWay authority endpoints you intend to enable. Leave OAuth keys blank if using IMAP/SMTP App Passwords, Proton Mail Bridge, or Sandbox Verification Fixtures.

## 10. Environment Variable Documentation

| Variable | Purpose | Required |
| :--- | :--- | :--- |
| `APP_URL` | Public origin used to build OAuth callback URLs (`<APP_URL>/auth/oauth/callback`) | Yes |
| `PORT` | HTTP and WebSocket listen port (defaults to `3000`) | No |
| `SESSION_SECRET` | Key material for AES-256-GCM credential encryption and HMAC-SHA256 device tokens (falls back to ephemeral in-memory random bytes if unset) | Recommended in production |
| `GOOGLE_CLIENT_ID` | Google OAuth 2.0 client ID for Gmail REST API | Optional |
| `GOOGLE_CLIENT_SECRET` | Google OAuth 2.0 client secret for Gmail REST API | Optional |
| `MICROSOFT_CLIENT_ID` | Microsoft Entra client ID for Outlook Graph API | Optional |
| `MICROSOFT_CLIENT_SECRET` | Microsoft Entra client secret for Outlook Graph API | Optional |
| `LEEWAY_DEVICE_MCP_GATEWAY_URL` | External native Device Bridge MCP gateway endpoint | Optional |
| `LEEWAY_DEVICE_MCP_BEARER_TOKEN` | Bearer token for Device Bridge MCP gateway | Optional |
| `LEEWAY_FORMULA_FABRIC_URL` | External LeeWay Formula Fabric endpoint | Optional |
| `LEEWAY_RECEIPT_AUTHORITY_URL` | External LeeWay Receipt Authority custody endpoint | Optional |

## 11. Local Development Commands

```bash
npm run dev
```

Starts `tsx server.ts` on `http://localhost:3000` with Express API routes, WebSocket `/ws`, and Vite HMR-free dev middleware.

## 12. Production Build Commands

```bash
npm run build
npm start
```

`npm run build` outputs the compiled frontend and PWA service worker assets to `dist/`. `npm start` runs `NODE_ENV=production tsx server.ts`.

## 13. Deployment Instructions

1. Provision a Node.js `>= 20` runtime with persistent writable disk for `./data/portal-state.json` (or configure volume mount).
2. Set `NODE_ENV=production`, `PORT=3000`, `APP_URL=https://your-domain.example`, and a 32+ character `SESSION_SECRET`.
3. Register `https://your-domain.example/auth/oauth/callback` in Google Cloud and/or Microsoft Entra if using OAuth 2.0.
4. Build with `npm run build` and launch with `npm start` behind an HTTPS reverse proxy supporting WebSocket `Upgrade` on `/ws`.

### GitHub Pages

The `main` branch deploys the static frontend to `https://larrylee2912-ux.github.io/Direct-Connect-Portal/`. GitHub Pages does not run this project's Express API or WebSocket server; features that require `/api/*` or `/ws` need a separate backend.

## 14. Supported Operating Systems

- **Desktop / Workstation Browsers**: Windows, macOS, Linux (Chromium, Edge, Firefox, Safari)
- **Mobile / Tablet Browsers & PWAs**: Android (Chrome/Edge PWA installable), iOS & iPadOS (Safari Add to Home Screen PWA)
- **Server Runtime**: Linux, macOS, Windows with Node.js `>= 20`

## 15. Actual API and Interface Contracts

- `GET /api/health` — Server health check.
- `GET /api/devices/session` — Hydrate active `HttpOnly` device passport session.
- `POST /api/devices/register` — Register device passport and issue token + `HttpOnly` cookie.
- `PATCH /api/devices/me` — Update device name, role (`phone-bridge` | `companion`), or capabilities.
- `DELETE /api/devices/:targetDeviceId` — Revoke paired device access (Owner STOP).
- `POST /api/pairing/create` — Create 6-character pairing code (5-minute TTL).
- `POST /api/pairing/claim` — Claim pairing code and join bridge group.
- `GET /api/portal/snapshot` — Retrieve full group snapshot (devices, dial orders, mail, receipts, governance status).
- `POST /api/dial/orders` — Create SHA-256 content-addressed dial work order (queues offline if Phone Bridge offline).
- `PATCH /api/dial/orders/:orderId/state` — Transition dial work order (`HANDOFF_LAUNCHED`, `CALL_ACTIVE`, `CALL_ENDED`, `REJECTED`, `CANCELLED`, `FAILED`).
- `POST /api/email/accounts/connect` — Test and connect IMAP/SMTP account (Gmail, Outlook, Proton Mail Bridge, Custom) or load labeled Sandbox Fixture.
- `GET /api/email/oauth/:provider/url` — Generate Gmail or Outlook OAuth 2.0 popup authorization URL.
- `GET /auth/oauth/callback` — Complete OAuth 2.0 exchange and notify opener via `postMessage`.
- `POST /api/email/accounts/:accountId/sync` — Sync latest mailbox messages.
- `DELETE /api/email/accounts/:accountId` — Disconnect email account.
- `PATCH /api/email/messages/:messageId` — Update `unread` or `starred` flags.
- `POST /api/email/send` — Send email after explicit approval (or queue in Offline Outbox).
- `POST /api/email/outbox/flush` — Flush queued offline outbound emails.
- `WS /ws` — Real-time WebSocket channel (`bridge:hello`, `bridge:heartbeat`, `bridge:ready`, `devices:updated`, `dial:order_created`, `dial:order_updated`, `email:updated`).

## 16. LeeWay Formula Integration

`server/leeway-governance.ts` computes deterministic SHA-256 content-addressed work-order digests (`computeWorkOrderDigest`) over action, recipient, content, provider, and idempotency key. External Formula Fabric integration is bound via `LEEWAY_FORMULA_FABRIC_URL`. When unset, `governance.formulaFabricStatus` explicitly reports `BLOCKED_EXTERNAL_AUTHORITY_UNAVAILABLE`; no counterfeit Formula outputs are generated.

## 17. Agent Lee and Runtime Integration

LeeWay Portal implements dial work-order and owner-reported status transitions plus its own device-pairing handshake. A configured `LEEWAY_DEVICE_MCP_GATEWAY_URL` is not invoked by this application and does not enable call execution or audio transfer.

## 18. Data Storage and Continuum Integration

Server state persists in `./data/portal-state.json` (`0600` permissions, excluded in `.gitignore`). Account credentials and OAuth tokens are encrypted at rest with AES-256-GCM. External Continuum federation is not mounted in this standalone web package and is documented as a future adapter target in `INTEGRATION.md`.

## 19. Authentication and Authorization

- Device requests require a valid `deviceId` + `deviceToken` authenticated via HMAC-SHA256 (`crypto.timingSafeEqual`) either via `Authorization: Bearer` + `x-device-id` headers or the `HttpOnly` `leeway_device_session` cookie (`SameSite=None; Secure; Partitioned` over HTTPS).
- No bearer tokens are persisted in `localStorage` or `sessionStorage`.
- Every dial work order, outbound email, and device revocation enforces explicit owner confirmation before execution.

## 20. Security and Privacy Boundaries

- **Dialer Handoff**: The phone's OS dialer is launched after owner interaction. Call audio and in-call controls remain on the phone; this portal currently has no Leeway call/audio adapter.
- **Widget Scope**: The compact dialer is a platform-agnostic panel inside the installable PWA. Browsers do not provide a cross-platform API for native home-screen widgets or app-overlays; those require separate platform-specific native apps.
- **Proton Mail**: Enforces Proton Mail Bridge IMAP/SMTP because Proton zero-access encryption exposes no public third-party OAuth REST API.
- **SSRF Protection**: Loopback IMAP hosts are restricted strictly to `proton-bridge`, and cloud metadata endpoints (`169.254.169.254`) are blocked.

## 21. Testing and Validation Instructions

```bash
npm run lint
npm test
npm run build
```

## 22. Troubleshooting Procedures

- **Phone Bridge shows Offline on Tablet**: Ensure the phone tab/PWA is open and its role is set to `Primary Phone Bridge` in `Paired Devices`.
- **Gmail/Outlook OAuth button reports Env Vars Unset**: Set `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` or `MICROSOFT_CLIENT_ID`/`MICROSOFT_CLIENT_SECRET` in `.env`, or use the App-Password IMAP/SMTP form directly below it.
- **Proton Mail connection refused**: Confirm Proton Mail Bridge is running locally on the host and listening on `127.0.0.1:1143` (IMAP) and `127.0.0.1:1025` (SMTP) with your Bridge-generated password.

## 23. Known Limitations and Incomplete Integrations

- `https://github.com/4citeB4U/LeeWay-Engineering` and `https://github.com/4citeB4U/Receipt-Authority` returned HTTP `404` during canonical repository inspection (`SOURCE_NOT_READ`).
- External Formula Fabric (`LEEWAY_FORMULA_FABRIC_URL`), external Receipt Authority (`LEEWAY_RECEIPT_AUTHORITY_URL`), native Android/iOS Device Bridge MCP (`LEEWAY_DEVICE_MCP_GATEWAY_URL`), and independent Veritas verification are unconfigured in standalone deployments and explicitly reported as `BLOCKED` / `LOCAL_UNVERIFIED_RECEIPT_ONLY`.

## 24. Evidence and Verification Status

- Type check (`npm run lint`), integration suite (`npm test`), and production Vite/PWA build (`npm run build`) must be executed and verified after every change.
- Independent Veritas verification status: `BLOCKED_EXTERNAL_VERITAS_REQUIRED`.

## 25. Applicable Licensing and Ownership Information

- **License**: MIT (application source code); official LeeWay logo assets (`public/leeway-logo.png`) remain property of Leeway Innovations / Leonard J. Lee under canonical `4citeB4U/LeeWay-Standards` terms.
- **Ownership**: Powered by Leeway Innovations — A Leeway Industries Product.

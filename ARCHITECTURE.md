<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.ARCHITECTURE

5WH:
WHAT = System architecture specification for LeeWay Portal cross-device Phone Bridge and multi-provider mail.
WHY = Document component boundaries, WebSocket relay flows, and platform adapters per LeeWay Standards.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = ARCHITECTURE.md
WHEN = 2026-11-27
HOW = Maps client SPA/PWA modules, Express/WebSocket server, and storage/adapter boundaries.

LICENSE = MIT
-->

# Architecture — LeeWay Portal

## Overview

LeeWay Portal is structured as a single-codebase full-stack TypeScript application running an Express + WebSocket (`ws`) server on port `3000` with a Vite-bundled React 19 Progressive Web App client using solid surface panels and physical beveled tactile buttons.

## Role-Aware Device Topology

1. **Primary Phone Bridge (`role: 'phone-bridge'`)**: Maintains a persistent WebSocket heartbeat (`/ws`), surfaces incoming remote dial work orders from paired companions, receives flushed offline dial orders upon reconnection, and requests an owner-approved OS `tel:` handoff. Call audio is not transferred by this implementation.
2. **Companion Device (`role: 'companion'`)**: Tablets, laptops, and desktops paired into the same `bridgeGroupId`. Displays real-time Phone Bridge reachability, builds SHA-256 content-addressed dial work orders, queues dial orders if the phone is offline, and accesses the unified multi-provider mailbox.

## Data & Sync Flows

```text
Companion UI ──POST /api/dial/orders──► Express Server ──(Phone Online?)──► WS Broadcast to Phone Bridge
                                              │                                     │
                                       (Phone Offline)                     Owner Tap → tel:<number> on phone
                                              ▼                                     │
                                      QUEUED_OFFLINE ──(Phone WS Reconnect)─────────┘
```

The WebSocket channel carries work-order and status JSON only; it does not stream call media or provide active-call controls.

## Multi-Provider Email Layer

- **Gmail**: Standard OAuth 2.0 Authorization Code popup (`/api/email/oauth/gmail/url` → `/auth/oauth/callback`) calling `gmail.googleapis.com/gmail/v1/users/me/messages`, or Gmail App-Password IMAP/SMTP (`imap.gmail.com:993`).
- **Outlook**: Microsoft Entra OAuth 2.0 popup calling `graph.microsoft.com/v1.0/me/messages`, or Office365 IMAP/SMTP.
- **Proton Mail**: Connected exclusively via Proton Mail Bridge IMAP/SMTP (`127.0.0.1:1143` / `1025`) due to Proton's zero-access E2EE model.
- **Sandbox Verification Fixtures**: Explicitly labeled non-production fixtures (`isSandboxFixture: true`) for verifying multi-account UI, approval gates, and offline outbox queuing without live credentials.

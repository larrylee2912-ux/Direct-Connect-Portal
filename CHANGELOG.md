<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.CHANGELOG

5WH:
WHAT = Chronological change log for LeeWay Portal releases and engineering checkpoints.
WHY = Maintain traceable version history aligned with LeeWay Standards.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = CHANGELOG.md
WHEN = 2026-11-27
HOW = Structured Keep-a-Changelog format.

LICENSE = MIT
-->

# Changelog

## [1.0.0] — 2026-11-27

### Added
- Role-aware device passport registration (`phone-bridge` and `companion`) with `HttpOnly` session cookies and HMAC-SHA256 Bearer authentication.
- 6-character single-use device pairing handshake with 5-minute TTL and owner device revocation.
- Live WebSocket (`/ws`) Phone Bridge presence heartbeat and automatic offline dial queue flush upon phone reconnection.
- Remote Phone Dialer Portal with SHA-256 content-addressed work orders, owner approval modal, and OS `tel:` handoff.
- Unified Multi-Provider Email Client supporting Gmail (OAuth 2.0 / IMAP), Outlook (Microsoft Graph OAuth 2.0 / IMAP), Proton Mail Bridge (IMAP/SMTP), Custom IMAP/SMTP, labeled Sandbox Verification Fixtures, and an Offline Outbox Queue.
- Installable PWA manifest, service worker (`vite-plugin-pwa`), PNG icon set generated from official `LeeWayStandardslogo.png`, and in-app install button.
- Clean solid high-contrast interface (`surface-panel`), physical beveled tactile keypad and action buttons (`.btn-hard*`), and compact connected-device indicator that dismisses or hides offline warnings once paired.
- LeeWay governance adapter (`server/leeway-governance.ts`), Boundaries & Audit view, and integration test suite (`tests/portal.test.ts`).

### Removed
- Removed unauthorized starter AI SDK dependencies and template API key placeholders.

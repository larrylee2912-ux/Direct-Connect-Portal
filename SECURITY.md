<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.SECURITY

5WH:
WHAT = Security model, cryptographic boundaries, SSRF protections, and platform permission limits for LeeWay Portal.
WHY = Document trust boundaries and verify compliance with LeeWay Standards R12 and R24.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = SECURITY.md
WHEN = 2026-11-27
HOW = Details AES-256-GCM credential encryption, HMAC-SHA256 device authentication, and confirmation gates.

LICENSE = MIT
-->

# Security Model — LeeWay Portal

## 1. Device Authentication & Session Isolation

- Each browser/device receives a unique `deviceId` and 256-bit `deviceToken` upon registration (`POST /api/devices/register`).
- The server never stores raw `deviceToken` values on disk; it stores an HMAC-SHA256 digest (`hashDeviceToken`) and verifies incoming requests using `crypto.timingSafeEqual`.
- Clients retain session continuity across reloads via an `HttpOnly` `leeway_device_session` cookie (`SameSite=None; Secure; Partitioned` on HTTPS, `SameSite=Lax` on local HTTP) and in-memory Bearer headers. No secret tokens are written to `localStorage` or `sessionStorage`.

## 2. Credential Encryption at Rest

- IMAP/SMTP passwords and OAuth access/refresh tokens are encrypted at rest inside `./data/portal-state.json` using **AES-256-GCM** with a 256-bit key derived from `SESSION_SECRET` (or an ephemeral CSPRNG fallback in memory when `SESSION_SECRET` is unset).
- `getEmailAccounts()` strips `encryptedCredentials` before returning any account record to the browser.

## 3. Human Approval Gates (R24)

- Outbound dial work orders require `approvalConfirmed: true` via the UI confirmation modal (`ConfirmActionModal`).
- Outbound emails require explicit confirmation of sender account, recipient, and subject.
- Device revocation (`DELETE /api/devices/:id`) immediately closes any active WebSocket session for the revoked device and deletes its token hash.

## 4. Network & SSRF Protections

- `validateImapHost` blocks cloud metadata addresses (`169.254.169.254`, `*.internal`) and restricts loopback (`127.0.0.1` / `localhost`) strictly to `proton-bridge` accounts.
- `postMessage` OAuth popup listeners validate `event.origin` against the application origin, `.run.app`, and `localhost`.

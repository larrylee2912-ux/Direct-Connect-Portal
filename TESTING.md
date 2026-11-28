<!--
LEEWAY HEADER — DO NOT REMOVE

REGION: LEEWAY.PORTAL.DOCUMENTATION
TAG: LEEWAY.PORTAL.TESTING

5WH:
WHAT = Verification, automated test coverage, and manual cross-device testing guide for LeeWay Portal.
WHY = Document reproducible verification steps and negative test cases per LeeWay Standards R14 and R17.
WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
WHERE = TESTING.md
WHEN = 2026-11-27
HOW = Lists TypeScript checks, Node/tsx integration suite, production build commands, and browser verification steps.

LICENSE = MIT
-->

# Testing & Validation Guide — LeeWay Portal

## Automated Checks

1. **TypeScript Static Analysis**
   ```bash
   npm run lint
   ```
2. **Backend & WebSocket Integration Suite** (`tests/portal.test.ts`)
   ```bash
   npm test
   ```
   Verifies:
   - AES-256-GCM encryption/decryption roundtrip and SHA-256 work-order digest determinism.
   - IMAP SSRF validation (blocking `169.254.169.254`, permitting `127.0.0.1` only for Proton Mail Bridge).
   - Device registration, 401 rejection on unauthenticated requests, 6-character pairing handshake, offline dial work-order queuing (`QUEUED_OFFLINE`), live WebSocket flush to `AWAITING_OWNER_APPROVAL` when Phone Bridge connects, state transition to `HANDOFF_LAUNCHED`, multi-provider sandbox fixture + offline outbox queuing, and device revocation (401 post-revocation).
3. **Production Build & PWA Generation**
   ```bash
   npm run build
   ```

## Two-Device Manual Verification (Phone + Tablet / Two Browser Sessions)

1. Open `http://localhost:3000` in Browser A (Phone role) and go to **Paired Devices** → set role to **Primary Phone Bridge** → click **Generate Pairing Code**.
2. Open `http://localhost:3000` in an incognito/separate Browser B (Tablet role) → go to **Paired Devices** → enter the 6-character code and click **Pair Device**.
3. On Browser B (**Dialer Portal**), verify **Phone Bridge Presence** shows **Online & Reachable**, dial a number, confirm the work order, and observe the incoming request appear immediately on Browser A.
4. Close Browser A to verify Browser B switches to **Offline — Queuing Mode**, submit a dial order (`QUEUED_OFFLINE`), then reopen Browser A to confirm automatic replay to **Awaiting Phone Approval**.

/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.TESTS
 * TAG: LEEWAY.PORTAL.INTEGRATION.SUITE
 *
 * 5WH:
 * WHAT = Real HTTP and WebSocket integration tests covering device registration, pairing, live Phone Bridge presence, offline dial queue replay, multi-provider mail fixtures, and security boundaries.
 * WHY = Enforce LeeWay Standards R14 and R17 by verifying real inputs, outputs, and negative authorization cases.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = tests/portal.test.ts
 * WHEN = 2026-11-27
 * HOW = Uses Node built-in test runner with tsx against an isolated live Express + WebSocket instance.
 *
 * LICENSE = MIT
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { WebSocket } from 'ws';
import { createPortalServer } from '../server.ts';
import { computeWorkOrderDigest } from '../server/leeway-governance.ts';
import { decryptCredentials, encryptCredentials } from '../server/store.ts';
import { validateImapHost } from '../server/email-adapters.ts';

test('AES-256-GCM credential encryption roundtrip and SHA-256 digest determinism', () => {
  const secret = {
    imapHost: '127.0.0.1',
    imapPort: 1143,
    username: 'bridge@proton.me',
    password: 'bridge-generated-secret-password',
  };
  const blob = encryptCredentials(secret);
  assert.notEqual(blob.ciphertext, secret.password);
  const restored = decryptCredentials(blob);
  assert.deepEqual(restored, secret);

  const d1 = computeWorkOrderDigest({
    action: 'communications.phone.call',
    recipient: '+15551234567',
    content: 'Check status',
    provider: 'leeway-phone-bridge',
    idempotencyKey: 'idem-1',
  });
  const d2 = computeWorkOrderDigest({
    action: 'communications.phone.call',
    recipient: ' +15551234567 ',
    content: 'Check status',
    provider: 'leeway-phone-bridge',
    idempotencyKey: 'idem-1',
  });
  assert.equal(d1, d2);
  assert.equal(d1.length, 64);
});

test('IMAP host validation blocks metadata SSRF and allows Proton Mail Bridge loopback', () => {
  assert.equal(validateImapHost('proton-bridge', '127.0.0.1').valid, true);
  assert.equal(validateImapHost('gmail', '127.0.0.1').valid, false);
  assert.equal(validateImapHost('proton-bridge', '169.254.169.254').valid, false);
});

test('End-to-end pairing, offline dial queue replay on Phone Bridge connect, and revocation', async () => {
  const prevEnv = process.env.NODE_ENV;
  const prevDeviceMcpGatewayUrl = process.env.LEEWAY_DEVICE_MCP_GATEWAY_URL;
  process.env.NODE_ENV = 'production';
  process.env.LEEWAY_DEVICE_MCP_GATEWAY_URL = 'configured-but-not-dispatched';
  const { server } = await createPortalServer();

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === 'object');
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  const wsUrl = `ws://127.0.0.1:${addr.port}/ws`;

  try {
    // 1. Register Phone Bridge & Companion Tablet
    const phoneRegRes = await fetch(`${baseUrl}/api/devices/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName: 'Galaxy Fold Phone', role: 'phone-bridge', platform: 'android' }),
    });
    assert.equal(phoneRegRes.status, 201);
    const phoneReg = (await phoneRegRes.json()) as {
      deviceToken: string;
      snapshot: { currentDevice: { deviceId: string } };
    };
    const phoneId = phoneReg.snapshot.currentDevice.deviceId;
    const phoneToken = phoneReg.deviceToken;

    const tabletRegRes = await fetch(`${baseUrl}/api/devices/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deviceName: 'iPad Pro Tablet', role: 'companion', platform: 'ipados' }),
    });
    assert.equal(tabletRegRes.status, 201);
    const tabletReg = (await tabletRegRes.json()) as {
      deviceToken: string;
      snapshot: { currentDevice: { deviceId: string } };
    };
    const tabletId = tabletReg.snapshot.currentDevice.deviceId;
    const tabletToken = tabletReg.deviceToken;

    // Negative check: unauthorized snapshot must return 401
    const unauthRes = await fetch(`${baseUrl}/api/portal/snapshot`);
    assert.equal(unauthRes.status, 401);

    // 2. Phone creates pairing code; Tablet claims it
    const codeRes = await fetch(`${baseUrl}/api/pairing/create`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${phoneToken}`, 'x-device-id': phoneId },
    });
    assert.equal(codeRes.status, 201);
    const { code } = (await codeRes.json()) as { code: string };
    assert.equal(code.length, 6);

    const claimRes = await fetch(`${baseUrl}/api/pairing/claim`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tabletToken}`,
        'x-device-id': tabletId,
      },
      body: JSON.stringify({ code }),
    });
    assert.equal(claimRes.status, 200);

    // 3. Tablet queues a dial work order while Phone is offline
    const unapprovedDial = await fetch(`${baseUrl}/api/dial/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tabletToken}`,
        'x-device-id': tabletId,
      },
      body: JSON.stringify({ phoneNumber: '+1 555-867-5309', approvalConfirmed: false }),
    });
    assert.equal(unapprovedDial.status, 400);

    const dialRes = await fetch(`${baseUrl}/api/dial/orders`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tabletToken}`,
        'x-device-id': tabletId,
      },
      body: JSON.stringify({
        phoneNumber: '+1 555-867-5309',
        recipientLabel: 'Studio Line',
        approvalConfirmed: true,
      }),
    });
    assert.equal(dialRes.status, 201);
    const { order } = (await dialRes.json()) as {
      order: { id: string; state: string; handoffMethod: string };
    };
    assert.equal(order.state, 'QUEUED_OFFLINE');
    assert.equal(order.handoffMethod, 'web-tel-intent');

    // 4. Phone connects over WebSocket -> queued order must flush to AWAITING_OWNER_APPROVAL
    const phoneWs = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      phoneWs.on('open', () => {
        phoneWs.send(
          JSON.stringify({
            type: 'bridge:hello',
            deviceId: phoneId,
            deviceToken: phoneToken,
          })
        );
      });
      phoneWs.on('message', (raw) => {
        const msg = JSON.parse(raw.toString()) as { event: string; payload: { state?: string } };
        if (msg.event === 'dial:order_updated' && msg.payload.state === 'AWAITING_OWNER_APPROVAL') {
          resolve();
        }
      });
      phoneWs.on('error', reject);
    });

    // 5. Phone transitions call to HANDOFF_LAUNCHED
    const stateRes = await fetch(`${baseUrl}/api/dial/orders/${order.id}/state`, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${phoneToken}`,
        'x-device-id': phoneId,
      },
      body: JSON.stringify({ state: 'HANDOFF_LAUNCHED' }),
    });
    assert.equal(stateRes.status, 200);
    const updatedOrder = (await stateRes.json()) as { order: { state: string } };
    assert.equal(updatedOrder.order.state, 'HANDOFF_LAUNCHED');

    // 6. Multi-provider sandbox fixture connect + offline outbox queue
    const sandboxRes = await fetch(`${baseUrl}/api/email/accounts/connect`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tabletToken}`,
        'x-device-id': tabletId,
      },
      body: JSON.stringify({ provider: 'proton-bridge', mode: 'sandbox-fixture' }),
    });
    assert.equal(sandboxRes.status, 201);
    const sandboxJson = (await sandboxRes.json()) as { account: { id: string; isSandboxFixture: boolean } };
    assert.equal(sandboxJson.account.isSandboxFixture, true);

    const queueMailRes = await fetch(`${baseUrl}/api/email/send`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${tabletToken}`,
        'x-device-id': tabletId,
      },
      body: JSON.stringify({
        accountId: sandboxJson.account.id,
        toAddress: 'test@example.test',
        subject: 'Offline Queue Check',
        bodyText: 'Testing offline outbox queue.',
        approvalConfirmed: true,
        queueOffline: true,
      }),
    });
    assert.equal(queueMailRes.status, 202);

    // 7. Phone revokes tablet access
    const revokeRes = await fetch(`${baseUrl}/api/devices/${tabletId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${phoneToken}`, 'x-device-id': phoneId },
    });
    assert.equal(revokeRes.status, 200);

    const postRevokeRes = await fetch(`${baseUrl}/api/portal/snapshot`, {
      headers: { Authorization: `Bearer ${tabletToken}`, 'x-device-id': tabletId },
    });
    assert.equal(postRevokeRes.status, 401);

    phoneWs.close();
  } finally {
    process.env.NODE_ENV = prevEnv;
    if (prevDeviceMcpGatewayUrl === undefined) {
      delete process.env.LEEWAY_DEVICE_MCP_GATEWAY_URL;
    } else {
      process.env.LEEWAY_DEVICE_MCP_GATEWAY_URL = prevDeviceMcpGatewayUrl;
    }
    server.close();
  }
});

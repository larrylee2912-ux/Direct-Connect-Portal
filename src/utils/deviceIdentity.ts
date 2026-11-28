/**
 * LEEWAY HEADER — DO NOT REMOVE
 *
 * REGION: LEEWAY.PORTAL.DEVICE
 * TAG: LEEWAY.PORTAL.PLATFORM.DETECTOR
 *
 * 5WH:
 * WHAT = Browser platform, form-factor role suggestion, and OS permission capability probing utilities.
 * WHY = Allow the unified app to detect phone vs tablet/desktop context and report true browser permission boundaries.
 * WHO = Leonard J. Lee / Leeway Innovations — A Leeway Industries Product
 * WHERE = src/utils/deviceIdentity.ts
 * WHEN = 2026-11-27
 * HOW = Inspects navigator.userAgent, viewport/touch capabilities, Notification API, and Permissions API safely.
 *
 * LICENSE = MIT
 */

import type {
  DeviceCapabilities,
  DeviceRole,
  PermissionStateLabel,
  PlatformKind,
} from '../types/portal';

export function detectPlatform(): PlatformKind {
  if (typeof navigator === 'undefined') return 'web';
  const ua = navigator.userAgent.toLowerCase();
  const maxTouchPoints = navigator.maxTouchPoints || 0;

  if (/android/.test(ua)) return 'android';
  if (/ipad/.test(ua) || (/macintosh/.test(ua) && maxTouchPoints > 1)) return 'ipados';
  if (/iphone|ipod/.test(ua)) return 'ios';
  if (/windows/.test(ua)) return 'windows';
  if (/macintosh|mac os x/.test(ua)) return 'macos';
  if (/linux/.test(ua)) return 'linux';
  return 'web';
}

export function suggestDeviceRole(platform: PlatformKind): {
  role: DeviceRole;
  defaultName: string;
} {
  if (platform === 'ios') {
    return { role: 'phone-bridge', defaultName: 'iPhone Primary Bridge' };
  }
  if (platform === 'android') {
    const isTabletLike =
      typeof window !== 'undefined' &&
      Math.min(window.screen.width, window.screen.height) >= 600;
    return isTabletLike
      ? { role: 'companion', defaultName: 'Android Tablet Companion' }
      : { role: 'phone-bridge', defaultName: 'Android Phone Bridge' };
  }
  if (platform === 'ipados') {
    return { role: 'companion', defaultName: 'iPad Companion' };
  }
  if (platform === 'macos') {
    return { role: 'companion', defaultName: 'Mac Workstation' };
  }
  if (platform === 'windows') {
    return { role: 'companion', defaultName: 'Windows Workstation' };
  }
  if (platform === 'linux') {
    return { role: 'companion', defaultName: 'Linux Workstation' };
  }
  return { role: 'companion', defaultName: 'Web Companion' };
}

export async function probeDeviceCapabilities(): Promise<DeviceCapabilities> {
  const isStandalone =
    typeof window !== 'undefined' &&
    (window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  let webNotifications: PermissionStateLabel = 'unsupported';
  if (typeof Notification !== 'undefined') {
    const perm = Notification.permission;
    webNotifications = perm === 'default' ? 'prompt' : perm;
  }

  let microphone: PermissionStateLabel = 'prompt';
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const micStatus = await navigator.permissions.query({
        name: 'microphone' as PermissionName,
      });
      microphone = micStatus.state;
    } catch {
      microphone = 'prompt';
    }
  } else {
    microphone = 'unsupported';
  }

  return {
    telUriHandoff: true,
    webNotifications,
    microphone,
    pwaInstalled: isStandalone,
    nativeBridgeAdapter: 'not-installed',
    browserOnline: typeof navigator !== 'undefined' ? navigator.onLine : true,
  };
}

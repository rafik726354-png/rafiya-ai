import type { AndroidNativeState } from '../types/agent.ts';

interface RafiyaAndroidBridgeApi {
  getStatusJson: () => string;
  startService: (summary: string) => void;
  pauseService: () => void;
  stopService: () => void;
  requestPermissions: () => void;
  requestBatteryExemption: () => void;
  openAssistantSettings: () => void;
}

declare global {
  interface Window {
    RafiyaAndroid?: RafiyaAndroidBridgeApi;
  }
}

export function getAndroidNativeState(): AndroidNativeState {
  const bridge = typeof window !== 'undefined' ? window.RafiyaAndroid : undefined;
  if (!bridge) {
    return {
      isNativeAndroid: false,
      serviceState: 'unavailable',
      voiceInteractionSupported: false,
      isDefaultAssistant: false,
      batteryOptimizationIgnored: false,
      micPermissionGranted: false,
      notificationPermissionGranted: false,
    };
  }
  try {
    const parsed = JSON.parse(bridge.getStatusJson()) as Partial<AndroidNativeState>;
    return {
      isNativeAndroid: Boolean(parsed.isNativeAndroid),
      serviceState: parsed.serviceState || 'stopped',
      voiceInteractionSupported: Boolean(parsed.voiceInteractionSupported),
      isDefaultAssistant: Boolean(parsed.isDefaultAssistant),
      batteryOptimizationIgnored: Boolean(parsed.batteryOptimizationIgnored),
      micPermissionGranted: Boolean(parsed.micPermissionGranted),
      notificationPermissionGranted: Boolean(parsed.notificationPermissionGranted),
    };
  } catch {
    return {
      isNativeAndroid: false,
      serviceState: 'unavailable',
      voiceInteractionSupported: false,
      isDefaultAssistant: false,
      batteryOptimizationIgnored: false,
      micPermissionGranted: false,
      notificationPermissionGranted: false,
    };
  }
}

export function controlAndroidService(action: 'start' | 'pause' | 'stop', summary = ''): boolean {
  const bridge = typeof window !== 'undefined' ? window.RafiyaAndroid : undefined;
  if (!bridge) return false;
  if (action === 'start') bridge.startService(summary);
  else if (action === 'pause') bridge.pauseService();
  else bridge.stopService();
  return true;
}

export function triggerAndroidBatteryExemption(): boolean {
  const bridge = typeof window !== 'undefined' ? window.RafiyaAndroid : undefined;
  if (!bridge) return false;
  bridge.requestBatteryExemption();
  return true;
}

export function openAndroidAssistantSettings(): boolean {
  const bridge = typeof window !== 'undefined' ? window.RafiyaAndroid : undefined;
  if (!bridge) return false;
  bridge.openAssistantSettings();
  return true;
}

export function requestAndroidRuntimePermissions(): boolean {
  const bridge = typeof window !== 'undefined' ? window.RafiyaAndroid : undefined;
  if (!bridge) return false;
  bridge.requestPermissions();
  return true;
}

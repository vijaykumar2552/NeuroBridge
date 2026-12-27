import { version } from '../../package.json';

interface NavigatorHints {
  userAgentData?: { brands: Array<{ brand: string; version: string }>; platform: string };
  bluetooth?: { getAvailability?: () => Promise<boolean> };
  serial?: unknown;
}

const nav = () => navigator as unknown as NavigatorHints;

/** What this browser reports about itself. A reported ability is not proof that it works. */
export function systemInfo() {
  const { userAgentData: hints } = nav();
  const brand = hints?.brands.find((b) => !/not.?a.?brand|^chromium$/i.test(b.brand)) ?? hints?.brands.find((b) => /chromium/i.test(b.brand));
  return {
    // 0.0.0 is the placeholder of a project that never set a version.
    appVersion: version === '0.0.0' ? null : version,
    build: import.meta.env.DEV ? 'Development server' : 'Production build',
    browser: brand ? `${brand.brand} ${brand.version}` : null,
    system: hints?.platform || null,
    userAgent: navigator.userAgent,
    language: navigator.language,
    secureContext: window.isSecureContext,
    bluetoothApi: Boolean(nav().bluetooth),
    serialApi: Boolean(nav().serial),
    speechApi: 'speechSynthesis' in window,
    storage: storageWorks(),
  };
}

function storageWorks(): boolean {
  try {
    window.localStorage.getItem('neurobridge.settings.v1');
    return true;
  } catch {
    return false;
  }
}

/** Whether the computer has a usable Bluetooth adapter. Null when the browser does not say. */
export async function bluetoothAdapter(): Promise<boolean | null> {
  try {
    return (await nav().bluetooth?.getAvailability?.()) ?? null;
  } catch {
    return null;
  }
}

import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DeviceController } from '../../device/useNpgLite';
import type { EogEngine } from '../../engine/engine';
import { useEngine, useEngineSnapshot } from '../../engine/react';
import { STEADY_MS, Step, connectionSteps } from '../../hardware/connectionSteps';
import { HardwareState, hardwareStatus } from '../../hardware/hardwareStatus';
import { QualityWatch, SignalQuality, judgeSignal } from '../../hardware/signalQuality';
import { Discovery, UsbDiscovery } from '../../hardware/usbDiscovery';
import { isUsbSupported } from '../../device/npgLiteConnection';
import type { DiagnosticEvent } from '../../utils/diagnostics';
import { unitText } from '../visualizer/canvasKit';
import { useSampled } from '../visualizer/Controls';
import { useSignalView } from '../visualizer/useSignalView';

/** One look at the computer for the whole page. Its log outlives the screen, the look itself does not. */
export const discovery = new UsbDiscovery();

const watch = new QualityWatch();
let watched: DiagnosticEvent[] = [];

/** Samples of so many seconds are judged. */
export const JUDGED_S = 5;

/** Length of the newest stretch without a missing sample, as far as it matters. */
function cleanStretchMs(engine: EogEngine): number {
  const h = engine.history;
  let n = h.end - 1;
  const least = h.end - Math.ceil(STEADY_MS / h.periodMs) - 1;
  while (n > h.first && n > least && !h.isBreakBefore(n)) n--;
  return h.length ? (h.end - n) * h.periodMs : 0;
}

export interface Hardware {
  discovery: Discovery;
  quality: SignalQuality;
  status: { state: HardwareState; text: string };
  steps: Step[];
  /** The source is the board itself, not a recording and not the simulator. */
  live: boolean;
  /** What the checks of the signal have found while this page was open. Only for a real device. */
  findings: DiagnosticEvent[];
  clearFindings: () => void;
}

export function useHardware(device: DeviceController): Hardware {
  const engine = useEngine();
  const { source, silent } = useEngineSnapshot();
  const [view] = useSignalView();
  const seen = useSyncExternalStore(discovery.subscribe, discovery.get);
  useEffect(() => {
    discovery.start();
    return discovery.stop;
  }, []);

  const live = source.kind === 'LIVE';
  const { interruptions } = device.history;
  // The counters move twice a second; the look below reads the newest ones.
  const traffic = useRef(device.traffic);
  useEffect(() => {
    traffic.current = device.traffic;
  });
  // Read at a steady pace of its own. Neither the samples nor the pictures wait for it.
  const { quality, cleanMs } = useSampled(
    () => {
      const h = engine.history;
      const to = h.end;
      const from = h.length ? Math.max(h.first, h.at(h.timeAt(to - 1) - JUDGED_S * 1000 + h.periodMs / 2)) : to;
      return {
        cleanMs: live ? cleanStretchMs(engine) : 0,
        quality: judgeSignal({
          kind: source.kind,
          silent,
          unit: unitText(source.unit),
          nominalHz: source.sampleRateHz,
          offset: source.offset,
          rails: source.rails,
          mainsHz: view.standard.notchHz === 60 ? 60 : 50,
          history: h,
          from,
          to,
          measured: live ? engine.clockRate() : null,
          traffic: live ? traffic.current : null,
          interruptions,
        }),
      };
    },
    500,
    `${source.kind}|${source.label}|${silent}|${interruptions}|${device.phase}`
  );
  const [findings, setFindings] = useState(watched);
  useEffect(() => {
    const fresh = live ? watch.look(quality, Date.now()) : [];
    if (fresh.length) setFindings((watched = [...watched, ...fresh].slice(-200)));
  }, [live, quality]);
  const attempt = device.attempts().at(-1) ?? null;
  const steps = connectionSteps({ discovery: seen, device, attempt, serial: isUsbSupported(), cleanMs });
  return { discovery: seen, quality, steps, live, findings, clearFindings: () => setFindings((watched = [])), status: hardwareStatus(device, seen, live ? quality.verdict : 'none') };
}

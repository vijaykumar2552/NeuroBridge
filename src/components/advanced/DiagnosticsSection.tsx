import { Activity, Cpu, Download, FileClock, Play, ScrollText, Square, Trash2 } from 'lucide-react';
import { DeviceController } from '../../device/useNpgLite';
import { useEngineSnapshot } from '../../engine/react';
import { DiagnosticsController } from '../../hooks/useDiagnostics';
import { diagnosticReport } from '../../utils/diagnostics';
import { systemInfo } from '../../utils/systemInfo';
import { duration, reception, usbNumbers } from '../NpgLitePanel';
import { connectionStatus } from '../connectionStatus';
import { toast } from '../Toaster';
import { Card, EmptyState, Notice, SourceBadge, Stat, downloadText, StatusLight } from '../ui';
import { unitText } from '../visualizer/canvasKit';
import { EventList, Facts } from './parts';

const NOTE = {
  SIMULATED: ['warn', 'These are diagnostics of the built-in simulator. They say nothing about a device.'],
  RECORDED: ['info', 'These are diagnostics of a replayed recording, not of a connected device.'],
  LIVE: ['ok', 'These are diagnostics of the connected device.'],
  DISCONNECTED: ['bad', 'There is no signal source to check.'],
} as const;

export function DiagnosticsSection({ device, diagnostics }: { device: DeviceController; diagnostics: DiagnosticsController }) {
  const s = useEngineSnapshot();
  const { run, running } = diagnostics;
  const kind = run?.source.kind ?? s.source.kind;
  const live = kind === 'LIVE';
  const [tone, text] = NOTE[kind];
  const status = connectionStatus(device);
  const unit = unitText(run?.source.unit ?? 'counts');
  const time = (ms: number | null) => (ms === null ? '–' : `${(ms / 1000).toFixed(3)} s`);

  const save = () => {
    if (!run) return;
    const { info, batteryPercent, stats, events } = device;
    const report = diagnosticReport(
      run,
      {
        device: live && info ? { ...info, batteryPercent, ...stats, firmware: 'not reported by the board' } : null,
        connection: {
          state: status.title,
          dataReception: reception(device),
          connectedForMs: device.connectedForMs,
          ...device.history,
          lastError: device.error,
        },
        connectionAttempts: device.attempts(),
        connectionLog: events.map((e) => ({ ...e, at: new Date(e.at).toISOString() })),
        system: systemInfo(),
      },
      Date.now()
    );
    downloadText(`neurobridge-diagnostics-${kind.toLowerCase()}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.json`, report, 'application/json');
    toast('Diagnostic report downloaded.');
  };

  return (
    <>
      <section aria-label="Diagnostics controls" className="nb-card flex flex-wrap items-center gap-3 p-5">
        <StatusLight tone={running ? (run!.silent ? 'bad' : 'ok') : 'idle'} />
        <p className="min-w-0 flex-1 basis-44 text-sm">
          <span role="status" className="block text-lg leading-tight font-bold">
            {running ? (run!.silent ? 'Running, stream interrupted' : 'Running') : run ? 'Stopped' : 'Not started'}
          </span>
          <span className="nb-muted">{run ? `Since ${new Date(run.startedAt).toLocaleTimeString()}${run.stoppedAt ? ` until ${new Date(run.stoppedAt).toLocaleTimeString()}` : ''}` : 'Counts what arrives. The signal itself is not changed.'}</span>
        </p>
        <button type="button" className={`nb-btn ${running ? '' : 'nb-btn-primary'}`} onClick={running ? diagnostics.stop : diagnostics.start}>
          {running ? <Square className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
          {running ? 'Stop diagnostics' : 'Start diagnostics'}
        </button>
        <button type="button" className="nb-btn" disabled={!run} onClick={diagnostics.clear}>
          <Trash2 className="h-4 w-4" aria-hidden="true" />
          Clear display
        </button>
        <button type="button" className="nb-btn" disabled={!run} onClick={save}>
          <Download className="h-4 w-4" aria-hidden="true" />
          Export report
        </button>
      </section>

      <Notice tone={tone}>{text}</Notice>

      <div data-testid="diagnostics" data-origin={kind}>
        <Card title="Signal stream" icon={Activity} aside={<SourceBadge kind={kind} />}>
          {!run ? (
            <EmptyState icon={Activity} title="No values yet">
              Start diagnostics to count samples, gaps and interruptions of the current source.
            </EmptyState>
          ) : (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-3">
              <Stat label="Samples received" value={run.samples.toLocaleString()} note={run.source.label} />
              <Stat label="Samples missing" value={run.missing.toLocaleString()} note="found by time stamp" />
              <Stat label="Interruptions" value={run.interruptions} note="longer than 1.5 s" />
              <Stat label="First sample at" value={time(run.firstSampleMs)} note="time stamp in the signal" />
              <Stat label="Newest sample at" value={time(run.lastSampleMs)} note="time stamp in the signal" />
              <Stat label="Newest sample seen" value={run.lastArrivedAt === null ? '–' : new Date(run.lastArrivedAt).toLocaleTimeString()} note="clock of this computer" />
              <Stat label="Horizontal, unfiltered" value={run.last ? `${run.last.h.toFixed(1)} ${unit}` : '–'} />
              <Stat label="Vertical, unfiltered" value={run.last ? `${run.last.v.toFixed(1)} ${unit}` : '–'} />
              <Stat label="Nominal sample rate" value={`${run.source.sampleRateHz} Hz`} note={live ? 'assumed; the board does not report it' : undefined} />
            </dl>
          )}
        </Card>
      </div>

      <div className="grid items-start gap-5 2xl:grid-cols-2">
        <Card title="Event history" icon={FileClock}>
          <EventList events={run?.events ?? []} label="Diagnostic events, newest first" empty="Events appear here while diagnostics run." />
        </Card>
        <Card
          title="Connection log"
          icon={ScrollText}
          aside={
            device.events.length > 0 && (
              <button type="button" className="nb-btn nb-btn-quiet nb-btn-small" onClick={device.clearEvents}>
                Clear log
              </button>
            )
          }
        >
          <EventList events={device.events} label="Connection events, newest first" empty="No connection was attempted since this page was opened." />
        </Card>
      </div>

      <Card title="Device" icon={Cpu}>
        <Facts
          rows={[
            ['Connection', status.title],
            ['Name', device.info?.name ?? '–'],
            ['Connected by', device.info ? { bluetooth: 'Bluetooth', usb: `USB, chip ${usbNumbers(device)}` }[device.info.transport] : '–'],
            ['Data reception', reception(device)],
            ['Last sample', device.lastSampleAt === null ? '–' : new Date(device.lastSampleAt).toLocaleTimeString()],
            ['Connected for', duration(device.connectedForMs)],
            ['Reconnection attempts', device.history.reconnections],
            ['Interruptions', device.history.interruptions],
            ['Channels, latest values', device.channels.length > 0 ? device.channels.map((v, i) => `${i + 1}: ${v}`).join('   ') : 'No device data'],
            ['Samples received', device.stats ? device.stats.received.toLocaleString() : '–'],
            ['Lost on the way', device.stats ? `${device.stats.lost}, found by the sample counter` : '–'],
            [device.info?.transport === 'usb' ? 'Unreadable bytes' : 'Unreadable packets', device.stats ? device.stats.malformed : '–'],
            ['Last error', device.error ?? 'None'],
          ]}
        />
      </Card>
    </>
  );
}

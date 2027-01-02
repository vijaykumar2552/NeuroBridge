import { useRef } from 'react';
import { Activity, Cable, History, RefreshCw, Usb } from 'lucide-react';
import { NPG_LITE } from '../../device/npgLiteProtocol';
import type { ConnectionAttempt, DeviceController } from '../../device/useNpgLite';
import { clock } from '../../hardware/hardwareLog';
import { Socket, chipKind, comName } from '../../hardware/windowsUsb';
import { duration } from '../NpgLitePanel';
import { Card, EmptyState, Fact } from '../ui';
import { Brush, decimals, mono, niceStep, strokeLine, useBrush } from '../visualizer/canvasKit';
import { LogTerminal } from './LogTerminal';
import { bytesText, whole } from './parts';
import { Hardware, discovery } from './useHardware';

export function UsbDiagnostics({ hw, device, theme }: { hw: Hardware; device: DeviceController; theme: string }) {
  const { traffic, stats, history } = device;
  const attempts = device.attempts();
  return (
    <div className="space-y-6">
      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Card
          title="USB sockets and serial ports"
          icon={Usb}
          aside={
            <button type="button" className="nb-btn nb-btn-small" disabled={hw.discovery.helper === 'starting'} onClick={discovery.start}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              Look again
            </button>
          }
        >
          <Sockets hw={hw} />
        </Card>

        <Card title="What arrives" icon={Activity}>
          <Throughput device={device} theme={theme} />
          <dl className="nb-readout mt-4" data-testid="hw-traffic">
            <Fact label="Connected for">{device.phase === 'streaming' ? duration(device.connectedForMs) : '–'}</Fact>
            <Fact label="Bytes received">{traffic ? bytesText(traffic.bytes) : '–'}</Fact>
            <Fact label="Valid packets">{traffic ? whole(traffic.packets) : '–'}</Fact>
            <Fact label="Repeated packets" tone={traffic?.repeated ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.repeated) : '–'}</Fact>
            <Fact label="Of them out of order" tone={traffic?.late ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.late) : '–'}</Fact>
            <Fact label="Unreadable bytes" tone={traffic?.unreadable ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.unreadable) : '–'}</Fact>
            <Fact label="Samples lost" tone={stats?.lost ? 'var(--nb-warn)' : undefined}>{stats ? whole(stats.lost) : '–'}</Fact>
            <Fact label="Jumps of the counter" tone={traffic?.jumps ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.jumps) : '–'}</Fact>
            <Fact label="Pauses, loss not known" tone={traffic?.pauses ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.pauses) : '–'}</Fact>
            <Fact label="Faults of the stream" tone={traffic?.faults ? 'var(--nb-warn)' : undefined}>{traffic ? whole(traffic.faults) : '–'}</Fact>
            <Fact label="Attempts">{attempts.length}</Fact>
            <Fact label="Connected again">{history.reconnections}</Fact>
            <Fact label="Interruptions" tone={history.interruptions ? 'var(--nb-warn)' : undefined}>{history.interruptions}</Fact>
          </dl>
          <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">
            {traffic && traffic.beforeFirst > 0 ? `${whole(traffic.beforeFirst)} bytes before the first packet belong to the start of the board and are not counted as unreadable. ` : ''}
            The counter shows losses of up to 255 samples. It cannot show whole turns of 256, nor samples the board itself left out, so “0 lost” is no proof that none are missing. Attempts and interruptions are counted since this page was opened.
          </p>
        </Card>
      </div>

      <Card title="Attempts to connect" icon={History}>
        <Attempts attempts={attempts} />
      </Card>
      <LogTerminal hw={hw} device={device} />
    </div>
  );
}

function Sockets({ hw }: { hw: Hardware }) {
  const { helper, snapshot, why, granted, heardAt } = hw.discovery;
  if (helper === 'starting') return <EmptyState icon={Usb} title="Asking Windows">This takes about 5 seconds.</EmptyState>;
  if (!snapshot)
    return (
      <EmptyState icon={Cable} title="The sockets cannot be seen from here">
        {why} {granted?.length ? `The browser may use ${granted.length} connected serial ${granted.length === 1 ? 'port' : 'ports'}: ${granted.map((g) => g ?? 'without a USB number').join(', ')}.` : 'For a look without this page, run “npm.cmd run usb” in the project folder.'}
      </EmptyState>
    );
  const hubs = [...new Set(snapshot.sockets.map((s) => s.hub))];
  const ports = snapshot.devices.filter((d) => d.present && d.class === 'Ports');
  return (
    <div className="space-y-4" data-testid="hw-sockets">
      {hubs.map((hub, i) => {
        const all = snapshot.sockets.filter((s) => s.hub === hub);
        const shown = all.filter((s) => s.outside !== false || s.usb);
        return (
          <div key={hub}>
            <p className="nb-muted mb-2 text-xs font-medium">
              {hubs.length > 1 ? `USB hub ${i + 1}` : 'USB sockets of this computer'}
              {all.length > shown.length ? `, ${all.length - shown.length} unused inside not shown` : ''}
            </p>
            <ul className="nb-sockets">
              {shown.map((s) => (
                <SocketTile key={s.port} socket={s} />
              ))}
            </ul>
          </div>
        );
      })}
      <div>
        <p className="nb-muted mb-1.5 text-xs font-medium">Serial ports</p>
        {snapshot.ports.length === 0 ? (
          <p className="text-sm">None. A connected board would add one.</p>
        ) : (
          <ul className="space-y-1 text-sm">
            {snapshot.ports.map((p) => {
              const d = ports.find((x) => comName(x) === p);
              const kind = d && chipKind(d.id);
              return (
                <li key={p}>
                  <span className="font-mono font-semibold">{p}</span>{' '}
                  <span className="nb-muted">{kind === 'possible' ? `could be an NPG Lite, driver ${d!.driver}` : kind === 'espressif' || kind === 'bridge' ? 'another microcontroller board' : d ? 'not an NPG Lite' : 'its device is not known yet'}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="nb-muted text-[0.8125rem]">Watched while this page is open. Last word from Windows: {heardAt ? clock(heardAt).slice(0, 8) : '–'}. Looking opens no port and sends nothing.</p>
    </div>
  );
}

function SocketTile({ socket: s }: { socket: Socket }) {
  const kind = s.usb ? chipKind(s.usb) : null;
  const tone = s.code < 0 || (s.code >= 2 && s.code <= 8) ? 'bad' : kind === 'possible' ? 'board' : s.usb ? 'other' : s.code === 0 ? 'free' : 'busy';
  const text = s.code < 0 ? 'could not be asked' : tone === 'free' ? 'nothing connected' : tone === 'board' ? 'the board’s chip' : tone === 'other' ? 'another device' : s.state;
  return (
    <li data-tone={tone}>
      <svg viewBox="0 0 44 30" aria-hidden="true">
        {s.typeC ? (
          <>
            <rect x="5" y="9" width="34" height="12" rx="6" className="nb-socket-rim" />
            <rect x="12" y="14" width="20" height="2" rx="1" className="nb-socket-tongue" />
          </>
        ) : (
          <>
            <rect x="4" y="5" width="36" height="20" rx="2" className="nb-socket-rim" />
            <rect x="8" y="9" width="28" height="6" className="nb-socket-tongue" />
          </>
        )}
      </svg>
      <span>
        <b>
          {s.outside === false ? 'Inside' : s.typeC ? 'USB-C' : 'Socket'} {s.port}
        </b>
        <span className="block">{text}</span>
        {s.usb && <span className="block font-mono">{s.usb}</span>}
      </span>
    </li>
  );
}

const MINUTE = 60_000;
/** Bytes per second over the last minute, as counted twice a second. */
function Throughput({ device, theme }: { device: DeviceController; theme: string }) {
  const { flow, info, phase } = device;
  const last = flow.at(-1) ?? null;
  // Two marks, a counter, two bytes for every input and an end mark.
  const expected = phase === 'streaming' && info?.transport === 'usb' ? (4 + 2 * info.channelCount) * NPG_LITE.sampleRateHz : null;
  const drawn = useRef<unknown[]>([]);
  const canvas = useBrush(theme, ({ ctx, w, h, color, k, glow }: Brush) => {
    const seen = [flow, w, h, k, expected];
    if (seen.every((v, i) => v === drawn.current[i])) return;
    drawn.current = seen;
    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    const left = 48 * k;
    const right = w - 8;
    const top = 10;
    const bottom = h - 22 * k;
    ctx.fillStyle = color('--nb-plot');
    ctx.fillRect(left, top, right - left, bottom - top);
    const end = flow.at(-1)?.at ?? 0;
    const most = Math.max(1000, expected ?? 0, ...flow.map((p) => p.bytesPerSecond)) * 1.15;
    const x = (at: number) => right - ((end - at) / MINUTE) * (right - left);
    const y = (v: number) => bottom - (v / most) * (bottom - top);
    ctx.font = mono(k);
    ctx.textBaseline = 'middle';
    ctx.lineWidth = 1;
    const step = niceStep((most * 30 * k) / (bottom - top));
    for (let v = 0; v <= most; v += step) {
      ctx.strokeStyle = color('--nb-line');
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y(v)) + 0.5);
      ctx.lineTo(right, Math.round(y(v)) + 0.5);
      ctx.stroke();
      ctx.fillStyle = color('--nb-muted');
      ctx.textAlign = 'right';
      ctx.fillText((v / 1000).toFixed(decimals(step / 1000)), left - 7, Math.max(top + 5, y(v)));
    }
    ctx.textAlign = 'center';
    for (const s of [60, 45, 30, 15, 0]) {
      ctx.textAlign = s === 60 ? 'left' : s === 0 ? 'right' : 'center';
      ctx.fillText(s === 0 ? 'now' : `−${s} s`, x(end - s * 1000), h - 9 * k);
    }
    if (expected) {
      ctx.strokeStyle = color('--nb-line-strong');
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(left, y(expected));
      ctx.lineTo(right, y(expected));
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (flow.length < 2) return;
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, right - left, bottom + 1);
    ctx.clip();
    ctx.beginPath();
    flow.forEach((p, i) => (i ? ctx.lineTo(x(p.at), y(p.bytesPerSecond)) : ctx.moveTo(x(p.at), y(p.bytesPerSecond))));
    strokeLine(ctx, color('--nb-in-1'), 2, glow);
    ctx.restore();
  });
  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-sm">
        <span className="font-mono text-lg font-semibold tabular-nums">{last && phase === 'streaming' ? `${(last.bytesPerSecond / 1000).toFixed(2)} kB/s` : 'No data flow'}</span>
        <span className="nb-muted text-xs">kB per second, last minute{expected ? `. Dashed: ${(expected / 1000).toFixed(1)} expected (${4 + 2 * info!.channelCount} bytes × ${NPG_LITE.sampleRateHz})` : ''}</span>
      </figcaption>
      <canvas ref={canvas} role="img" aria-label={`Bytes received per second during the last minute. ${last && phase === 'streaming' ? `Now ${Math.round(last.bytesPerSecond)}.` : 'Nothing arrives now.'}`} data-testid="hw-flow" className="block h-40 w-full rounded-lg" />
    </figure>
  );
}

const STAGES = ['Port opened', 'Board identified', 'Started', 'Data read'] as const;
const reachedCount = (a: ConnectionAttempt) => (a.firstSampleAt !== null ? 4 : a.reached === 'started' ? 3 : a.reached === 'identified' ? 2 : a.reached === 'open' ? 1 : 0);

function Attempts({ attempts }: { attempts: ConnectionAttempt[] }) {
  if (!attempts.length) return <p className="nb-muted text-sm">None yet. Every attempt since this page was opened is kept here, with the step it reached.</p>;
  return (
    <ol className="nb-attempts" data-testid="hw-attempts">
      {attempts
        .map((a, i) => {
          const done = reachedCount(a);
          const running = a.endedAt === null && a.outcome !== 'cancelled';
          const bad = a.outcome === 'failed' || a.endedBy === 'interruption';
          const lasted = a.connectedAt === null ? null : (a.endedAt ?? Date.now()) - a.connectedAt;
          return (
            <li key={a.startedAt} className="nb-rise">
              <p className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                <span>
                  <strong className="font-semibold">Attempt {i + 1}</strong> <span className="nb-muted">by {a.transport === 'usb' ? 'USB' : 'Bluetooth'}</span>
                </span>
                <span className="nb-muted font-mono text-xs tabular-nums">
                  {clock(a.startedAt).slice(0, 8)}
                  {lasted !== null && `, ${duration(lasted)} long`}
                </span>
              </p>
              <ol className="nb-stages" aria-label="Steps reached">
                {STAGES.map((stage, n) => (
                  <li key={stage} data-done={n < done} data-failed={bad && n === done}>
                    {stage}
                    <span className="sr-only">{n < done ? ', reached' : ', not reached'}</span>
                  </li>
                ))}
              </ol>
              <p className="text-[0.8125rem]" style={{ color: bad ? 'var(--nb-bad)' : undefined }}>
                {a.error ?? (running ? (done === 4 ? 'Data is being received.' : 'Under way.') : a.outcome === 'cancelled' ? 'Cancelled.' : 'Ended on request.')}
                {a.traffic && a.traffic.packets > 0 && (
                  <span className="nb-muted">
                    {' '}
                    {whole(a.traffic.packets)} packets, {bytesText(a.traffic.bytes)}
                    {a.samplesPerSecond !== null && `, ${a.samplesPerSecond} samples per second`}.
                  </span>
                )}
              </p>
            </li>
          );
        })
        .reverse()}
    </ol>
  );
}

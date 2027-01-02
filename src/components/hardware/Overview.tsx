import { useRef } from 'react';
import { ClipboardList, Gauge, SlidersVertical } from 'lucide-react';
import { NPG_LITE } from '../../device/npgLiteProtocol';
import type { DeviceController } from '../../device/useNpgLite';
import { inputName } from '../../dsp/signalView';
import { useEngine, useEngineSnapshot } from '../../engine/react';
import { chipKind, comName } from '../../hardware/windowsUsb';
import type { LastConnection } from '../../utils/storage';
import { Card, EmptyState } from '../ui';
import { Brush, inputColor, mono, sans, useBrush } from '../visualizer/canvasKit';
import { useSampled } from '../visualizer/Controls';
import { Reading, whole } from './parts';
import type { Hardware } from './useHardware';

export function Overview({ hw, device, lastConnection, theme }: { hw: Hardware; device: DeviceController; lastConnection: LastConnection | null; theme: string }) {
  const engine = useEngine();
  const { snapshot } = hw.discovery;
  const usb = device.transport === 'usb';
  const streaming = device.phase === 'streaming';
  const attempt = device.attempts().at(-1) ?? null;
  const port = snapshot?.devices.find((d) => d.present && d.class === 'Ports' && chipKind(d.id) === 'possible') ?? null;
  const socket = snapshot?.sockets.find((s) => s.usb && chipKind(s.usb) === 'possible') ?? null;
  const rate = useSampled(() => (hw.live ? engine.clockRate() : null), 500, hw.live);
  const { info, flow } = device;
  const perSecond = flow.at(-1)?.packetsPerSecond ?? null;
  const reply = streaming ? attempt?.reply : null;

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <Card title="Board" icon={ClipboardList}>
        <dl className="nb-fact-list" data-testid="hw-facts">
          <Reading label="Identification" from={streaming ? 'board' : 'none'}>{streaming ? info?.name : 'Not identified'}</Reading>
          <Reading label="Device present" from={snapshot ? 'windows' : hw.discovery.granted?.length ? 'browser' : streaming ? 'measured' : 'none'}>
            {streaming ? 'Yes, connected' : socket || port ? 'A possible board' : snapshot ? 'No' : 'Cannot be seen from here'}
          </Reading>
          <Reading label="USB number" from={socket ? 'windows' : usb && attempt?.usbChip ? 'browser' : 'none'} note={socket || (usb && attempt?.usbChip) ? 'names the chip, not the board' : undefined}>
            {socket?.usb ?? (usb && streaming ? attempt?.usbChip : null) ?? '–'}
          </Reading>
          <Reading label="Serial port" from={port ? 'windows' : usb && streaming ? 'measured' : 'none'} note={port?.driver ? `driver ${port.driver}` : usb && streaming ? 'the browser does not tell its number' : undefined}>
            {(port && comName(port)) ?? (usb && streaming ? 'Open' : '–')}
          </Reading>
          <Reading label="Link" from={streaming ? 'measured' : 'none'}>{streaming ? (usb ? 'USB, 230400 baud' : 'Bluetooth') : 'None'}</Reading>
          <Reading label="Firmware" from={reply ? 'board' : 'none'} note={streaming ? 'it does not report its version' : undefined}>{reply ?? '–'}</Reading>
          <Reading label="Inputs" from={!streaming || !info ? 'none' : info.channelsReported ? 'board' : 'protocol'} note={streaming && info && !info.channelsReported ? 'not reported, assumed as for older firmware' : undefined}>
            {streaming ? info?.channelCount : '–'}
          </Reading>
          <Reading label="Converter" from="protocol" note="counts; the amplification is not reported, so no microvolts">12 bit, {NPG_LITE.adcMin} to {NPG_LITE.adcMax}</Reading>
          <Reading label="Sample rate, expected" from="protocol">{NPG_LITE.sampleRateHz} Hz</Reading>
          <Reading label="Sample rate, measured" from={rate ? 'measured' : 'none'} note={rate ? `over ${Math.round(rate.spanMs / 1000)} s, against the clock of this computer` : undefined}>
            {rate ? `${rate.hz.toFixed(1)} ± ${Math.max(0.1, rate.errorHz).toFixed(1)} Hz` : hw.live ? 'Measuring, needs 5 s' : '–'}
          </Reading>
          <Reading label="Incoming data" from={streaming ? 'measured' : 'none'}>
            {!streaming ? 'None' : device.unreadable ? 'Cannot be read' : device.receiving ? (perSecond === null ? 'Arriving' : `${whole(Math.round(perSecond))} packets per second`) : 'Nothing arrives'}
          </Reading>
          <Reading label="Last data received" from={lastConnection ? 'kept' : 'none'} note={lastConnection ? `${lastConnection.name}, by ${lastConnection.transport === 'usb' ? 'USB' : 'Bluetooth'}` : undefined}>
            {lastConnection ? new Date(lastConnection.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : 'Never in this browser'}
          </Reading>
        </dl>
      </Card>

      <div className="space-y-6">
        <Card title="Sample rate" icon={Gauge}>
          <RateScale hz={rate?.hz ?? null} errorHz={rate?.errorHz ?? 0} />
        </Card>
        <Card title="Inputs at the converter" icon={SlidersVertical}>
          {hw.live ? (
            <Levels theme={theme} count={info?.channelCount ?? engine.history.channelCount} />
          ) : (
            <EmptyState icon={SlidersVertical} title="No board sends data">
              This place only ever shows values of a connected board. The simulator is not shown here.
            </EmptyState>
          )}
        </Card>
      </div>
    </div>
  );
}

const SPAN = 0.04;
/** The measured rate on a scale around the nominal one, with its uncertainty. One percent off is a warning. */
function RateScale({ hz, errorHz }: { hz: number | null; errorHz: number }) {
  const nominal = NPG_LITE.sampleRateHz;
  const at = (v: number) => `${Math.min(100, Math.max(0, 50 + ((v / nominal - 1) / SPAN) * 50))}%`;
  const off = hz === null ? 0 : Math.abs(hz / nominal - 1);
  const words = hz === null ? 'Not measured. A rate can only be measured while a board sends data.' : `${hz.toFixed(1)} Hz, ${(off * 100).toFixed(2)} % ${hz < nominal ? 'below' : 'above'} the nominal rate.`;
  return (
    <div>
      <div className="nb-rate" aria-hidden="true" data-on={hz !== null}>
        <span className="nb-rate-good" style={{ left: at(nominal * 0.99), right: `calc(100% - ${at(nominal * 1.01)})` }} />
        {[-4, -3, -2, -1, 0, 1, 2, 3, 4].map((p) => (
          <i key={p} style={{ left: at(nominal * (1 + p / 100)) }} data-major={p % 2 === 0}>
            {p % 2 === 0 && <span>{nominal * (1 + p / 100)}</span>}
          </i>
        ))}
        {hz !== null && (
          <>
            <span className="nb-rate-error" style={{ left: at(hz - errorHz), right: `calc(100% - ${at(hz + errorHz)})` }} />
            <span className="nb-rate-needle" style={{ left: at(hz) }} data-off={off > 0.01} />
          </>
        )}
      </div>
      <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed" data-testid="hw-rate">
        <span className="font-semibold" style={{ color: 'var(--nb-ink)' }}>{words}</span> Shaded: within one percent of {nominal} Hz.
      </p>
    </div>
  );
}

const SECONDS = 2;
/** Where each input lies in the range of the converter: lowest to highest of the last two seconds, and the value now. */
function Levels({ theme, count }: { theme: string; count: number }) {
  const engine = useEngine();
  const { source } = useEngineSnapshot();
  const read = useRef('');
  const canvas = useBrush(theme, ({ ctx, w, h, color, k }: Brush) => {
    const { history } = engine;
    const key = `${history.end}|${w}|${h}|${k}`;
    if (key === read.current) return;
    read.current = key;
    const { min, max } = source.rails ?? { min: 0, max: 1 };
    ctx.fillStyle = color('--nb-surface');
    ctx.fillRect(0, 0, w, h);
    const left = 44 * k;
    const right = w - 104 * k;
    const rowH = (h - 20 * k) / count;
    const x = (v: number) => left + ((Math.min(max, Math.max(min, v)) - min) / (max - min)) * (right - left);
    const from = history.length ? Math.max(history.first, history.at(history.timeAt(history.end - 1) - SECONDS * 1000)) : 0;
    for (let c = 0; c < count; c++) {
      const y = c * rowH + rowH / 2;
      ctx.fillStyle = color('--nb-plot');
      ctx.fillRect(left, y - 7, right - left, 14);
      ctx.strokeStyle = color('--nb-line-strong');
      ctx.lineWidth = 1;
      ctx.strokeRect(left + 0.5, y - 6.5, right - left - 1, 13);
      const middle = Math.round(x(source.offset)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(middle, y - 10);
      ctx.lineTo(middle, y + 10);
      ctx.stroke();
      ctx.font = sans(k);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.fillStyle = color('--nb-ink');
      ctx.fillText(inputName(source, c).id, 0, y);
      if (c >= history.channelCount || !history.length) continue;
      let lo = Infinity;
      let hi = -Infinity;
      for (let n = from; n < history.end; n++) {
        const v = history.valueAt(c, n);
        if (v < lo) lo = v;
        if (v > hi) hi = v;
      }
      const now = history.valueAt(c, history.end - 1);
      const own = color(inputColor(c));
      if (lo <= hi) {
        ctx.fillStyle = own;
        ctx.globalAlpha = 0.45;
        ctx.fillRect(x(lo), y - 6, Math.max(1.5, x(hi) - x(lo)), 12);
        ctx.globalAlpha = 1;
      }
      if (!Number.isFinite(now)) continue;
      ctx.fillStyle = color('--nb-ink');
      ctx.fillRect(x(now) - 1, y - 10, 2.5, 20);
      ctx.font = mono(k, 500);
      ctx.textAlign = 'right';
      ctx.fillText(String(Math.round(now)), right + 46 * k, y);
      ctx.fillText(String(Math.round(hi - lo)), w, y);
    }
    ctx.font = mono(k);
    ctx.fillStyle = color('--nb-muted');
    ctx.textAlign = 'right';
    ctx.fillText('now', right + 46 * k, h - 8 * k);
    ctx.fillText('p-p', w, h - 8 * k);
    ctx.textAlign = 'left';
    ctx.fillText(String(min), left, h - 8 * k);
    ctx.textAlign = 'right';
    ctx.fillText(String(max), right, h - 8 * k);
    ctx.textAlign = 'center';
    ctx.fillText(String(source.offset), x(source.offset), h - 8 * k);
  });
  return (
    <div>
      <canvas ref={canvas} role="img" aria-label={`Range of ${count} inputs at the converter during the last ${SECONDS} seconds. The numbers are in the area Signal quality.`} data-testid="hw-levels" className="block w-full" style={{ height: `${count * 2.125 + 1.25}rem` }} />
      <p className="nb-muted mt-3 text-[0.8125rem] leading-relaxed">Bar: lowest to highest value of the last {SECONDS} seconds, in counts; p-p is their distance. Line: the newest value. A bar that touches an end is cut off there.</p>
    </div>
  );
}

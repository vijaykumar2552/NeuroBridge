import { useEffect, useMemo, useState } from 'react';
import { Check, CircleHelp, Cpu, Info, Minus, Monitor } from 'lucide-react';
import { DeviceController } from '../../device/useNpgLite';
import { useEngineSnapshot } from '../../engine/react';
import { DiagnosticsController } from '../../hooks/useDiagnostics';
import { bluetoothAdapter, systemInfo } from '../../utils/systemInfo';
import { Card, Notice, SOURCE_TEXT } from '../ui';
import { Facts } from './parts';

const MODE = {
  SIMULATED: 'Simulator. No device is involved',
  RECORDED: 'Replay. Eye control is off',
  LIVE: 'Connected device',
  DISCONNECTED: 'No signal source',
} as const;

type Mark = 'yes' | 'no' | 'unknown';
const MARK = { yes: Check, no: Minus, unknown: CircleHelp } as const;

function Cell({ mark, text }: { mark: Mark; text: string }) {
  const Icon = MARK[mark];
  return (
    <span className="flex items-start gap-1.5">
      <Icon className="mt-0.5 h-4 w-4 shrink-0" style={{ color: mark === 'yes' ? 'var(--nb-ok)' : 'var(--nb-muted)' }} aria-hidden="true" />
      {text}
    </span>
  );
}

export function SystemSection({ device, diagnostics, speechProven }: { device: DeviceController; diagnostics: DiagnosticsController; speechProven: boolean }) {
  const s = useEngineSnapshot();
  const info = useMemo(systemInfo, []);
  const [adapter, setAdapter] = useState<boolean | null>(null);
  useEffect(() => {
    let open = true;
    void bluetoothAdapter().then((a) => open && setAdapter(a));
    return () => {
      open = false;
    };
  }, []);

  const found = (ok: boolean): [Mark, string] => (ok ? ['yes', 'Available'] : ['no', 'Not available']);
  const proven = (ok: boolean, yes: string): [Mark, string] => (ok ? ['yes', yes] : ['unknown', 'Not yet']);
  const rows: Array<[string, [Mark, string], [Mark, string]]> = [
    ['Web Bluetooth', found(info.bluetoothApi), proven(device.proven.bluetooth, 'Data was received')],
    ['Bluetooth adapter', adapter === null ? ['unknown', 'Not reported'] : found(adapter), proven(device.proven.bluetooth, 'Data was received')],
    ['Web Serial (USB)', found(info.serialApi), proven(device.proven.usb, 'Data was received')],
    ['Speech', found(info.speechApi), proven(speechProven, 'The browser reported speech')],
    ['Saving in this browser', found(info.storage), info.storage ? ['yes', 'Can be read'] : ['no', 'Failed']],
    ['Secure page', found(info.secureContext), ['yes', 'Checked by the browser']],
  ];

  return (
    <>
      <Card title="NeuroBridge" icon={Info}>
        <Facts
          rows={[
            ['Version', info.appVersion ?? 'No version number has been set'],
            ['Build', info.build],
            ['Signal source', SOURCE_TEXT[s.source.kind]],
            ['Mode', MODE[s.source.kind]],
            ['Diagnostics', diagnostics.running ? 'Running' : diagnostics.run ? 'Stopped' : 'Not started'],
            ['Purpose', 'Research software. Not a medical device'],
          ]}
        />
      </Card>

      <Card title="Abilities of this browser" icon={Cpu}>
        <p className="nb-muted mb-3 max-w-[72ch] text-sm leading-relaxed">
          “Reported” is what the browser says it can do. “Proven” means it really worked since you opened this page.
        </p>
        <div>
          <table className="w-full text-left text-sm max-sm:text-[0.8125rem]">
            <thead>
              <tr className="nb-muted text-xs">
                <th scope="col" className="py-2 pr-4 font-semibold">Ability</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Reported</th>
                <th scope="col" className="py-2 font-semibold">Proven</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(([name, a, b]) => (
                <tr key={name} className="border-t" style={{ borderColor: 'var(--nb-line)' }}>
                  <th scope="row" className="py-2.5 pr-3 align-top font-medium">
                    {name}
                  </th>
                  <td className="py-2.5 pr-3 align-top">
                    <Cell mark={a[0]} text={a[1]} />
                  </td>
                  <td className="py-2.5 align-top">
                    <Cell mark={b[0]} text={b[1]} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {(!info.bluetoothApi || !info.serialApi) && (
          <div className="mt-4">
            <Notice tone="warn">
              {!info.bluetoothApi && !info.serialApi ? 'This browser can connect to no device.' : `This browser cannot connect by ${info.bluetoothApi ? 'USB' : 'Bluetooth'}.`} Chrome and Edge on a computer offer both. Everything
              else keeps working.
            </Notice>
          </div>
        )}
      </Card>

      <Card title="Computer" icon={Monitor}>
        <Facts
          rows={[
            ['Browser', info.browser ?? 'Not reported by name'],
            ['Operating system', info.system ?? 'Not reported by name'],
            ['Language', info.language],
            ['Browser identification', <span className="font-mono text-xs break-all">{info.userAgent}</span>],
          ]}
        />
      </Card>
    </>
  );
}

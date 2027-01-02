import { Accessibility, Eye, Hand, Keyboard } from 'lucide-react';
import { AppSettings, TextScale } from '../../utils/storage';
import { Card, Segmented } from '../ui';
import { Setting, SettingList, SettingsProps, SwitchControl, resetOf } from './parts';

export const ACCESSIBILITY_KEYS: Array<keyof AppSettings> = [
  'theme', 'contrast', 'textScale', 'motion', 'effects', 'density', 'controlSize', 'highContrastFocus', 'scanHighlight', 'announceScan',
];

const KEYS: Array<[string, string]> = [
  ['1  2  3', 'Open Read, Write or Help'],
  ['Tab', 'Next control. The first press after opening the page offers “Skip to main content”'],
  ['Space  Enter', 'Press the selected control. While scanning: choose'],
  ['Arrow keys', 'While scanning in Write: move the marker'],
  ['Esc', 'Close a question or menu. While scanning: pause, then stop'],
];

export function AccessibilitySection(p: SettingsProps) {
  const { settings: v, update } = p;
  return (
    <>
      <Card title="Seeing" icon={Eye}>
        <SettingList>
          <Setting name="Theme" help="“System” follows the setting of this computer." reset={resetOf(p, 'theme')}>
            <Segmented label="Theme" value={v.theme} onChange={(theme) => update({ theme })} options={[['light', 'Light'], ['dark', 'Dark'], ['system', 'System']]} />
          </Setting>
          <Setting name="Contrast" help="High contrast uses stronger text and borders." reset={resetOf(p, 'contrast')}>
            <Segmented label="Contrast" value={v.contrast} onChange={(contrast) => update({ contrast })} options={[['standard', 'Standard'], ['high', 'High']]} />
          </Setting>
          <Setting name="Text size" help="For the whole app. The text in Read has its own size." reset={resetOf(p, 'textScale')}>
            <Segmented label="Text size" value={v.textScale} onChange={(textScale: TextScale) => update({ textScale })} options={[['standard', 'Normal'], ['large', 'Large'], ['xlarge', 'Very large']]} />
          </Setting>
          <Setting name="Spacing" help="Compact shows more at once. Buttons stay at least as large as before." reset={resetOf(p, 'density')}>
            <Segmented label="Spacing" value={v.density} onChange={(density) => update({ density })} options={[['comfortable', 'Comfortable'], ['compact', 'Compact']]} />
          </Setting>
          <Setting name="Motion" help="Reduced stops animations and slows the signal picture to two updates per second." reset={resetOf(p, 'motion')}>
            <Segmented label="Motion" value={v.motion} onChange={(motion) => update({ motion })} options={[['system', 'System'], ['reduced', 'Reduced']]} />
          </Setting>
          <Setting name="3D and light effects" help="Automatic leaves out 3D pictures on computers that would struggle. Reduced motion and high contrast leave them out too." reset={resetOf(p, 'effects')}>
            <Segmented label="3D and light effects" value={v.effects} onChange={(effects) => update({ effects })} options={[['auto', 'Automatic'], ['full', 'Always'], ['off', 'Off']]} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Reaching" icon={Hand}>
        <SettingList>
          <Setting name="Size of buttons" help="Large makes buttons, keys and lists easier to hit." reset={resetOf(p, 'controlSize')}>
            <Segmented label="Size of buttons" value={v.controlSize} onChange={(controlSize) => update({ controlSize })} options={[['standard', 'Standard'], ['large', 'Large']]} />
          </Setting>
          <Setting name="Stronger keyboard focus" help="Draws a wider frame around the control that the keyboard has selected." reset={resetOf(p, 'highContrastFocus')}>
            <SwitchControl name="Stronger keyboard focus" checked={v.highContrastFocus} onChange={(highContrastFocus) => update({ highContrastFocus })} />
          </Setting>
          <Setting
            name="Scanning highlight"
            help={
              <>
                Strong uses a thicker frame around the row or key.
                <span aria-hidden="true" className="mt-3 flex gap-3 p-1">
                  {['A', 'B', 'C'].map((k) => (
                    <span key={k} className={`nb-key flex !min-h-11 w-11 items-center justify-center ${k === 'B' ? 'nb-scan-key' : ''}`}>
                      {k}
                    </span>
                  ))}
                </span>
              </>
            }
            reset={resetOf(p, 'scanHighlight')}
          >
            <Segmented label="Scanning highlight" value={v.scanHighlight} onChange={(scanHighlight) => update({ scanHighlight })} options={[['standard', 'Standard'], ['strong', 'Strong']]} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Hearing the screen" icon={Accessibility}>
        <SettingList>
          <Setting
            name="Announce scanning"
            help="Tells a screen reader which row, key or request is highlighted. Results, warnings and confirmations are always announced. Not yet tested with a screen reader."
            reset={resetOf(p, 'announceScan')}
          >
            <SwitchControl name="Announce scanning" checked={v.announceScan} onChange={(announceScan) => update({ announceScan })} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Keyboard" icon={Keyboard}>
        <p className="nb-muted mb-2 text-sm">Everything can be used without a mouse. This is always on.</p>
        <dl className="nb-settings text-sm">
          {KEYS.map(([keys, what]) => (
            <div key={keys} className="grid gap-x-6 gap-y-1 py-2.5 sm:grid-cols-[11rem_1fr]">
              <dt className="flex flex-wrap gap-1.5">
                {keys.split('  ').map((k) => (
                  <kbd key={k} className="nb-kbd">
                    {k}
                  </kbd>
                ))}
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </>
  );
}

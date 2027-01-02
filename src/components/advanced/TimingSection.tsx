import { Hourglass, ScanLine, Timer } from 'lucide-react';
import { useEngineSnapshot } from '../../engine/react';
import { ViewId } from '../../types';
import { AppSettings, SETTING_CHOICES, SETTING_RANGE } from '../../utils/storage';
import { Card, Notice } from '../ui';
import { ChoiceControl, Setting, SettingList, SettingsProps, SliderControl, SwitchControl, ValueText, millis, resetOf, seconds } from './parts';

export const TIMING_KEYS: Array<keyof AppSettings> = ['scanIntervalMs', 'keyIntervalMs', 'keyGuardMs', 'dwellGuardMs', 'scanRounds', 'autoScan', 'helpTimeoutS', 'feedbackMs'];

export function TimingSection(p: SettingsProps & { onNavigate: (view: ViewId) => void }) {
  const { settings: v, update } = p;
  const t = useEngineSnapshot().calibration.thresholds;

  return (
    <>
      <Card title="Scanning" icon={ScanLine}>
        <SettingList>
          <Setting name="Time per row" help="How long each row in Write, and each request in Help, stays highlighted. The first one stays half as long again." reset={resetOf(p, 'scanIntervalMs')}>
            <SliderControl name="Time per row" value={v.scanIntervalMs} range={SETTING_RANGE.scanIntervalMs} format={seconds} onChange={(scanIntervalMs) => update({ scanIntervalMs })} />
          </Setting>
          <Setting name="Time per key" help="How long each key stays highlighted once a row is chosen in Write." reset={resetOf(p, 'keyIntervalMs')}>
            <div className="space-y-2">
              <label className="nb-check text-sm">
                <input type="checkbox" checked={v.keyIntervalMs === null} onChange={(e) => update({ keyIntervalMs: e.target.checked ? null : v.scanIntervalMs })} />
                Same as for rows
              </label>
              {v.keyIntervalMs !== null && <SliderControl name="Time per key" value={v.keyIntervalMs} range={SETTING_RANGE.scanIntervalMs} format={seconds} onChange={(keyIntervalMs) => update({ keyIntervalMs })} />}
            </div>
          </Setting>
          <Setting name="Start scanning automatically" help="Scanning begins as soon as Write or Help is opened, without a first blink." reset={resetOf(p, 'autoScan')}>
            <SwitchControl name="Start scanning automatically" checked={v.autoScan} onChange={(autoScan) => update({ autoScan })} />
          </Setting>
          <Setting name="Stop scanning automatically" tag="development" help="Scanning stops when nothing was chosen for this many rounds. A blink starts it again." reset={resetOf(p, 'scanRounds')}>
            <ChoiceControl name="Stop scanning automatically" value={v.scanRounds} options={SETTING_CHOICES.scanRounds.map((n) => [n, `After ${n} rounds`] as const)} onChange={(n) => update({ scanRounds: Number(n) })} />
          </Setting>
        </SettingList>
      </Card>

      <Card title="Selecting" icon={Timer}>
        <SettingList>
          <Setting name="Pause between eye commands" help="After an eye movement was used, further ones are ignored for this long. Also called cooldown." reset={resetOf(p, 'dwellGuardMs')}>
            <SliderControl name="Pause between eye commands" value={v.dwellGuardMs} range={SETTING_RANGE.dwellGuardMs} format={millis} onChange={(dwellGuardMs) => update({ dwellGuardMs })} />
          </Setting>
          <Setting name="Pause between key selections" help="The same protection for a switch, the Space key and the Select button in Write. Helps when a switch bounces." reset={resetOf(p, 'keyGuardMs')}>
            <div className="space-y-2">
              <label className="nb-check text-sm">
                <input type="checkbox" checked={v.keyGuardMs === null} onChange={(e) => update({ keyGuardMs: e.target.checked ? null : v.dwellGuardMs })} />
                Same as for eye commands
              </label>
              {v.keyGuardMs !== null && <SliderControl name="Pause between key selections" value={v.keyGuardMs} range={SETTING_RANGE.dwellGuardMs} format={millis} onChange={(keyGuardMs) => update({ keyGuardMs })} />}
            </div>
          </Setting>
          <Setting name="Double blink" tag="measured" help="Two blinks count as a double blink when their peaks are this far apart. The upper value comes from your own double blink during calibration.">
            <ValueText>
              {Math.round(t.doubleBlinkMinGapMs)} to {Math.round(t.doubleBlinkMaxGapMs)} ms
            </ValueText>
          </Setting>
          <Setting name="Waiting time after one blink" tag="measured" help="A single blink is only certain once no second one can follow. The choice still goes to what was highlighted when the blink began.">
            <ValueText>at least {Math.round(t.doubleBlinkMaxGapMs)} ms</ValueText>
          </Setting>
        </SettingList>
        <button type="button" className="nb-btn nb-btn-small mt-2" onClick={() => p.onNavigate('calibration')}>
          Calibrate to change measured values
        </button>
      </Card>

      <Card title="Waiting and feedback" icon={Hourglass}>
        <SettingList>
          <Setting name="Time to answer in Help" tag="development" help="Closes an unanswered Help question. It counts as “no”: nothing is spoken." reset={resetOf(p, 'helpTimeoutS')}>
            <ChoiceControl name="Time to answer in Help" value={v.helpTimeoutS} options={SETTING_CHOICES.helpTimeoutS.map((n) => [n, n === 0 ? 'No limit' : `${n} seconds`] as const)} onChange={(n) => update({ helpTimeoutS: Number(n) })} />
          </Setting>
          <Setting name="Short messages stay for" tag="development" help="How long notes such as “Message saved” stay in the corner of the screen." reset={resetOf(p, 'feedbackMs')}>
            <ChoiceControl name="Short messages stay for" value={v.feedbackMs} options={SETTING_CHOICES.feedbackMs.map((n) => [n, `${n / 1000} seconds`] as const)} onChange={(n) => update({ feedbackMs: Number(n) })} />
          </Setting>
          <Setting
            name="Choosing by looking (dwell)"
            tag="unavailable"
            help="NeuroBridge measures that the eyes move, not where on the screen they rest. So looking at a button for a while cannot press it. Scanning does this work instead: the highlight waits on each choice for the time set above."
          />
          <Setting
            name="Switch off when idle"
            tag="unavailable"
            help="NeuroBridge never switches eye control off by itself. Someone who only has their eyes could not switch it on again. Scanning does stop by itself, see above."
          />
        </SettingList>
      </Card>

      <Notice tone="info">
        No setting here has been tested with people, so NeuroBridge cannot recommend medically safe or ideal times. “Development” marks settings whose choices
        have no established limits at all.
      </Notice>
    </>
  );
}

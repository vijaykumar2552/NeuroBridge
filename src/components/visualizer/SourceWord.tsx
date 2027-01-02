import type { SourceDescriptor } from '../../engine/types';
import { SOURCE_ICON } from '../ui';
import { useSignalView } from './useSignalView';

/** Where the samples of a picture come from. A replay of a simulation is still a simulation, so it says both. */
export function sourceWords({ kind, originKind }: Pick<SourceDescriptor, 'kind' | 'originKind'>): string {
  if (kind === 'SIMULATED') return 'Simulated';
  if (kind === 'LIVE') return 'Live device';
  if (kind === 'DISCONNECTED') return 'No source';
  return originKind === 'SIMULATED' ? 'Replay, simulated' : originKind === 'LIVE' ? 'Replay, from a device' : 'Replay';
}

/** Symbol and words at the head of a picture. The edge of the picture carries the same colour. */
export function SourceWord({ source }: { source?: SourceDescriptor }) {
  const [view] = useSignalView();
  const shown = source ?? view.look().source;
  const Icon = SOURCE_ICON[shown.kind];
  return (
    <span className="nb-source-word" data-testid="picture-source" data-source={shown.kind}>
      <Icon key={shown.kind} className="nb-pop h-3.5 w-3.5" aria-hidden="true" />
      {sourceWords(shown)}
    </span>
  );
}

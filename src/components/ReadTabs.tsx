import type { ReadTab } from '../utils/storage';
import { Segmented } from './ui';

export const ReadTabs = ({ value, onChange }: { value: ReadTab; onChange: (tab: ReadTab) => void }) => (
  <Segmented label="What to read" value={value} onChange={onChange} options={[['phrases', 'Phrases'], ['texts', 'Texts']]} />
);

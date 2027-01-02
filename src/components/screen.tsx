import { ComponentType, createElement, lazy, useState } from 'react';

/**
 * A screen in a file of its own. `fetch` gets the file in advance. Once it is there the screen appears in the same
 * step as the press that asked for it; without that, even a file that was fetched long ago shows the outline first.
 */
export function screen<P extends object>(load: () => Promise<ComponentType<P>>) {
  let ready: ComponentType<P> | null = null;
  const fetch = () => load().then((component) => (ready = component));
  const Later = lazy(() => fetch().then((component) => ({ default: component }))) as unknown as ComponentType<P>;
  function Screen(props: P) {
    // Decided once, when it opens: changing over later would start the screen again and lose what was entered.
    const [Now] = useState(() => ready ?? Later);
    return createElement(Now, props);
  }
  Screen.fetch = fetch;
  return Screen;
}

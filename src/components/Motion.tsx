import { ReactNode, Ref } from 'react';
import type { FeatureBundle } from 'motion/react';
import { AnimatePresence, LazyMotion, MotionConfig, useIsPresent } from 'motion/react';
import * as m from 'motion/react-m';
import { prefersCalm } from '../motion';

/**
 * The part of the motion system that needs a library: things that leave the page. Everything
 * that only arrives, presses or glides is CSS (see `src/index.css` and `src/motion.ts`).
 *
 * Two rules hold here: what arrives can be used from its first frame, and what leaves is out
 * of reach at once (`inert`), so an animation never delays or repeats an action.
 */

/** Seconds, or none at all for people who asked for less motion. */
const time = (seconds: number) => (prefersCalm() ? 0 : seconds);

/** Without them everything still opens and closes, only without fading out. */
const loading = import('../motionFeatures').then((m) => m.default).catch(() => ({}) as FeatureBundle);
const features = () => loading;

/** `calm`: less motion was chosen in NeuroBridge. The choice of the operating system always counts. */
export function MotionRoot({ calm, children }: { calm: boolean; children: ReactNode }) {
  return (
    <LazyMotion features={features} strict>
      <MotionConfig reducedMotion={calm ? 'always' : 'user'}>{children}</MotionConfig>
    </LazyMotion>
  );
}

function Panel({ ref, className = '', children }: { ref?: Ref<HTMLDivElement>; className?: string; children: ReactNode }) {
  const present = useIsPresent();
  return (
    <m.div
      ref={ref}
      className={`nb-rise ${className}`}
      inert={!present}
      aria-hidden={present ? undefined : true}
      initial={false}
      exit={{ opacity: 0, y: -4, transition: { duration: time(0.12) } }}
    >
      {children}
    </m.div>
  );
}

/**
 * Shows one of several panels, or none. `id` names the panel that is open. The one that closes
 * is taken out of the layout first, so nothing below it jumps twice.
 */
export function Reveal({ id, className, children }: { id: string | null; className?: string; children: ReactNode }) {
  return (
    <AnimatePresence initial={false} mode="popLayout">
      {id !== null && (
        <Panel key={id} className={className}>
          {children}
        </Panel>
      )}
    </AnimatePresence>
  );
}

/** A small tick in place of the symbol of a button, right after it did what it says. */
export function DoneTick() {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="var(--nb-ok)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4" aria-hidden="true">
      <path className="nb-draw" pathLength={1} d="M5 12.5 10 17.5 19.5 7" />
    </svg>
  );
}

/** A tick that draws itself once, for something that was completed. The text beside it says what. */
export function DrawnCheck({ className = 'h-16 w-16' }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
      <circle className="nb-draw" pathLength={1} cx="32" cy="32" r="27" />
      <path className="nb-draw" style={{ animationDelay: '200ms' }} pathLength={1} d="M20 33.5 28.5 42 45 24.5" />
    </svg>
  );
}

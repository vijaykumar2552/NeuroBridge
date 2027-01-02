import { useEffect, useRef } from 'react';
import type { Anchor, BoardLook } from '../../three/BoardScene';
import { use3d } from '../effects';
import { useStage } from '../useStage';

const ANCHORS: Anchor[] = ['usb', 'chip', 'inputs'];

/**
 * The board as an illustration with three measuring labels. It is solid only when a device is really there, and light
 * runs along its lines only while samples arrive. The facts beside it say the same in words.
 */
export function BoardStage({ look, labels, summary }: { look: BoardLook; labels: Record<Anchor, { name: string; text: string }>; summary: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const figure = useRef<HTMLElement>(null);
  const lines = useRef<Partial<Record<Anchor, SVGPolylineElement | null>>>({});
  const boxes = useRef<Partial<Record<Anchor, HTMLElement | null>>>({});
  const latest = useRef(look);
  useEffect(() => {
    latest.current = look;
  });
  const wanted = use3d();
  const { possible, ready } = useStage(canvas, {
    wanted,
    paused: false,
    make: async (common) => {
      const { BoardScene } = await import('../../three/BoardScene');
      return {
        stage: new BoardScene({
          ...common,
          read: () => latest.current,
          onPlace: (place) => {
            for (const a of ANCHORS) {
              const box = boxes.current[a];
              if (!box?.offsetWidth) continue;
              // From the lower edge of the label straight down, then to its part of the board.
              const x = box.offsetLeft + (a === 'usb' ? 18 : a === 'inputs' ? box.offsetWidth - 18 : box.offsetWidth / 2);
              const y = box.offsetTop + box.offsetHeight;
              lines.current[a]?.setAttribute('points', `${x},${y} ${x},${y + 14} ${place[a][0].toFixed(1)},${place[a][1].toFixed(1)}`);
            }
          },
        }),
      };
    },
  });
  const solid = possible && ready;
  return (
    <figure ref={figure} className={`nb-board ${possible ? 'dark' : ''}`} data-testid="board" data-3d={solid} data-solid={look.solid > 0.5} data-flowing={look.flowing} data-searching={look.searching}>
      {possible && <canvas ref={canvas} aria-label="Illustration of the board" className="absolute inset-0 h-full w-full transition-opacity duration-500" style={{ opacity: ready ? 1 : 0 }} />}
      {!solid && <StillBoard look={look} />}
      {solid && (
        <svg aria-hidden="true" className="nb-board-lines">
          {ANCHORS.map((a) => (
            <polyline key={a} ref={(e) => void (lines.current[a] = e)} />
          ))}
        </svg>
      )}
      <div aria-hidden="true" className="nb-board-labels">
        {ANCHORS.map((a) => (
          <span key={a} data-part={a} ref={(e) => void (boxes.current[a] = e)}>
            <small>{labels[a].name}</small>
            <b>{labels[a].text}</b>
          </span>
        ))}
      </div>
      <figcaption>
        <span className="sr-only">{summary} </span>
        Illustration, not the exact layout of the board.
      </figcaption>
    </figure>
  );
}

/** The same picture without 3D: from above, in the colours of the theme. */
function StillBoard({ look }: { look: BoardLook }) {
  const count = look.inputs.length || 6;
  return (
    <svg viewBox="0 0 700 330" aria-hidden="true" className="nb-board-still" style={{ '--tone': look.tone } as React.CSSProperties}>
      <rect className="nb-pcb" x="110" y="96" width="480" height="200" rx="16" />
      {[[130, 116], [570, 116], [130, 276], [570, 276]].map(([x, y]) => (
        <circle key={`${x}${y}`} cx={x} cy={y} r="6" className="nb-pcb-line" />
      ))}
      <rect className="nb-pcb-part" x="230" y="136" width="100" height="84" rx="5" />
      <path className="nb-pcb-line" d="M342 142h22v13h-22v13h22v13h-22v13h22v13h-22" />
      <rect className="nb-pcb-plug" x="94" y="172" width="50" height="46" rx="8" />
      {[128, 180, 232].map((y) => (
        <rect key={y} className="nb-pcb-part" x="436" y={y - 14} width="40" height="36" rx="3" />
      ))}
      {Array.from({ length: count }, (_, i) => {
        const y = 196 + (i - (count - 1) / 2) * Math.min(28, 160 / count);
        const amp = [131, 183, 235][Math.min(2, Math.floor((i * 3) / count))] + (i % 2 ? 8 : -2);
        const own = look.inputs[i];
        return (
          <g key={i} style={{ color: own ?? 'var(--nb-line-strong)' }} opacity={own ? 1 : 0.55}>
            <path fill="none" stroke="currentColor" strokeWidth="1.6" d={`M546 ${y}H504L484 ${amp}H424L392 ${176 + i * 5}H144`} />
            <rect x="546" y={y - 7} width="26" height="14" rx="3" fill="currentColor" />
          </g>
        );
      })}
      <circle cx="170" cy="250" r="6" fill="var(--tone)" />
    </svg>
  );
}

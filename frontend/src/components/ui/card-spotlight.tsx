import { useRef, type ReactNode, type PointerEvent } from 'react';
import { cn } from '../../lib/utils';

interface CardSpotlightProps {
  className?: string;
  children: ReactNode;
}

export function CardSpotlight({ className, children }: CardSpotlightProps) {
  const ref = useRef<HTMLDivElement>(null);

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    const element = ref.current;

    if (!element) {
      return;
    }

    const rect = element.getBoundingClientRect();
    element.style.setProperty('--spotlight-x', `${event.clientX - rect.left}px`);
    element.style.setProperty('--spotlight-y', `${event.clientY - rect.top}px`);
  }

  return (
    <div
      ref={ref}
      onPointerMove={handlePointerMove}
      className={cn(
        'group/card relative overflow-hidden rounded-[28px] border border-white/10 bg-white/[0.03] shadow-[0_28px_80px_rgba(2,6,23,0.38)] backdrop-blur-xl',
        className,
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-0 transition-opacity duration-500 group-hover/card:opacity-100"
        style={{
          background:
            'radial-gradient(340px circle at var(--spotlight-x, 50%) var(--spotlight-y, 50%), rgba(96,165,250,0.18), transparent 42%)',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.07),transparent_28%,transparent_72%,rgba(96,165,250,0.05))]"
      />
      <div className="relative z-10">{children}</div>
    </div>
  );
}

import { cn } from '../../lib/utils';

interface SpotlightProps {
  className?: string;
}

export function Spotlight({ className }: SpotlightProps) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        'animate-spotlight pointer-events-none absolute rounded-full opacity-0 blur-3xl',
        'bg-[radial-gradient(circle_at_center,rgba(81,152,255,0.34),rgba(81,152,255,0.1)_28%,transparent_66%)]',
        className,
      )}
    />
  );
}

import { motion } from 'motion/react';
import { cn } from '../../lib/utils';
import type { ElementType, ReactNode, ComponentPropsWithoutRef } from 'react';

type HoverBorderGradientProps<T extends ElementType = 'button'> = ComponentPropsWithoutRef<T> & {
  as?: T;
  children: ReactNode;
  containerClassName?: string;
  className?: string;
  duration?: number;
  clockwise?: boolean;
};

export function HoverBorderGradient<T extends ElementType = 'button'>({
  as,
  children,
  containerClassName,
  className,
  duration = 2.4,
  clockwise = true,
  ...props
}: HoverBorderGradientProps<T>) {
  const Component = as || 'button';

  return (
    <Component
      className={cn('group relative inline-flex overflow-hidden rounded-full p-px', containerClassName)}
      {...props}
    >
      <motion.span
        aria-hidden="true"
        className="absolute inset-[-180%] opacity-80"
        animate={{ rotate: clockwise ? 360 : -360 }}
        transition={{ duration, ease: 'linear', repeat: Infinity }}
        style={{
          background:
            'conic-gradient(from 90deg at 50% 50%, rgba(59,130,246,0) 0deg, rgba(96,165,250,0.95) 90deg, rgba(34,211,238,0.95) 180deg, rgba(59,130,246,0) 300deg)',
        }}
      />
      <span
        className={cn(
          'relative inline-flex w-full items-center justify-center rounded-full border border-white/10',
          'bg-slate-950/90 px-4 py-2 text-sm font-medium text-slate-100 backdrop-blur-xl transition-transform duration-300 group-hover:scale-[0.985]',
          className,
        )}
      >
        {children}
      </span>
    </Component>
  );
}

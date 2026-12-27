import React from 'react';
import { cn } from '../../services/cn';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'outline';
  size?: 'sm' | 'md' | 'icon';
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'primary', size = 'md', ...props }, ref) => {
    const variants: Record<string, string> = {
      primary:
        'bg-brand text-white hover:bg-brand-hover shadow-sm focus-visible:ring-brand/40',
      secondary:
        'bg-ink text-white hover:bg-ink/90 shadow-sm focus-visible:ring-ink/30',
      outline:
        'border border-ink/15 bg-white text-ink hover:bg-canvas focus-visible:ring-ink/20',
      ghost: 'text-ink-muted hover:text-ink hover:bg-ink/5 focus-visible:ring-ink/15',
      danger: 'bg-rose-600 text-white hover:bg-rose-700 focus-visible:ring-rose-500/40',
    };

    const sizes: Record<string, string> = {
      sm: 'h-8 px-3 text-xs rounded-lg',
      md: 'h-10 px-4 text-sm rounded-xl',
      icon: 'h-9 w-9 rounded-xl',
    };

    return (
      <button
        ref={ref}
        className={cn(
          'inline-flex items-center justify-center gap-2 font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 disabled:opacity-50 disabled:pointer-events-none',
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

export const Badge: React.FC<{
  children: React.ReactNode;
  variant?: 'neutral' | 'veg' | 'jain' | 'egg' | 'nonveg' | 'brand' | 'danger' | 'warning';
  className?: string;
}> = ({ children, variant = 'neutral', className }) => {
  const styles: Record<string, string> = {
    neutral: 'bg-ink/5 text-ink-muted border-ink/10',
    veg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    jain: 'bg-amber-50 text-amber-800 border-amber-200',
    egg: 'bg-yellow-50 text-yellow-800 border-yellow-200',
    nonveg: 'bg-rose-50 text-rose-700 border-rose-200',
    brand: 'bg-brand-soft text-brand-deep border-brand/20',
    danger: 'bg-rose-50 text-rose-700 border-rose-200',
    warning: 'bg-amber-50 text-amber-800 border-amber-300',
  };
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium leading-tight',
        styles[variant],
        className
      )}
    >
      {children}
    </span>
  );
};

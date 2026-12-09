interface RedTextLogoProps {
  sizeClass?: string;
  className?: string;
}

/**
 * Primary App Logo using the user-selected emblem asset.
 */
export function RedTextLogo({ sizeClass = 'w-12 h-12', className = '' }: RedTextLogoProps) {
  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded-2xl shadow-lg shadow-black/40 select-none ${sizeClass} ${className}`}
      aria-label="REDTEXT Logo"
    >
      <img
        src="/assets/aistudio/image_1b39d095.png"
        alt="REDTEXT Logo"
        className="w-full h-full object-cover block"
        draggable={false}
      />
    </div>
  );
}

/**
 * Brand Footer Lockup ('ORGANISED BY SAS') for REDTEXT UI screens.
 */
export function MetaBrandLockup({ compact = false }: { compact?: boolean }) {
  return (
    <div className="inline-flex flex-col items-center justify-center text-center select-none">
      <span className={`${compact ? 'text-[9px]' : 'text-[10px]'} text-[#8696a0] font-semibold uppercase tracking-[0.18em]`}>
        ORGANISED BY SAS
      </span>
      <span className={`${compact ? 'text-xs' : 'text-sm'} font-extrabold tracking-tight text-white mt-0.5`}>
        REDTEXT
      </span>
    </div>
  );
}

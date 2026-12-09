import { useState, useEffect } from 'react';

interface UserAvatarProps {
  name: string;
  avatarColor?: string;
  avatarUrl?: string;
  sizeClass?: string;
  textClass?: string;
  className?: string;
  showOnlineDot?: boolean;
  status?: 'online' | 'offline';
  dotBorderClass?: string;
}

export function UserAvatar({
  name,
  avatarColor = '#00a884',
  avatarUrl,
  sizeClass = 'w-10 h-10',
  textClass = 'text-sm',
  className = '',
  showOnlineDot = false,
  status,
  dotBorderClass = 'border-[#111b21]',
}: UserAvatarProps) {
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [avatarUrl]);

  const initials = (name || 'U').trim().slice(0, 2).toUpperCase();
  const hasValidPhoto = !!avatarUrl && !imgError;
  const resolvedStatus = status ?? (showOnlineDot ? 'online' : undefined);

  return (
    <div className={`relative shrink-0 ${sizeClass} ${className}`}>
      <div
        className={`w-full h-full rounded-full overflow-hidden flex items-center justify-center font-bold text-white shadow-sm ${textClass}`}
        style={{ backgroundColor: hasValidPhoto ? '#202c33' : avatarColor }}
      >
        {hasValidPhoto ? (
          <img
            src={avatarUrl}
            alt={name}
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
            className="w-full h-full object-cover"
          />
        ) : (
          <span>{initials}</span>
        )}
      </div>

      {resolvedStatus && (
        <span
          aria-label={resolvedStatus === 'online' ? 'Online' : 'Offline'}
          className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 ${dotBorderClass} ${
            resolvedStatus === 'online' ? 'bg-[#25d366]' : 'bg-[#667781]'
          }`}
        />
      )}
    </div>
  );
}

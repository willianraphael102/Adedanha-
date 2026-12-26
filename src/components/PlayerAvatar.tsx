import { useState } from 'react';
import type { AvatarId } from '../../shared/gameTypes';
import { getAvatarOption } from '../lib/assets';

interface PlayerAvatarProps {
  avatarId: AvatarId;
  name: string;
  color: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<PlayerAvatarProps['size']>, string> = {
  sm: 'h-9 w-9 text-xs rounded-xl',
  md: 'h-12 w-12 text-sm rounded-2xl',
  lg: 'h-16 w-16 text-lg rounded-2xl',
  xl: 'h-20 w-20 text-2xl rounded-2xl',
};

export function PlayerAvatar({
  avatarId,
  name,
  color,
  size = 'md',
  className = '',
}: PlayerAvatarProps) {
  const [failed, setFailed] = useState(false);
  const option = getAvatarOption(avatarId);
  const initial = (name.trim()[0] || '?').toUpperCase();

  return (
    <div
      className={`relative shrink-0 overflow-hidden border border-hairline ${option.bgClass} ${SIZE_CLASSES[size]} ${className}`}
      style={{ boxShadow: `0 2px 0 ${color}33` }}
    >
      {!failed ? (
        <img
          src={option.src}
          alt={`Avatar ${option.label} de ${name || 'jogador'}`}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      ) : (
        <div
          className="flex h-full w-full items-center justify-center font-display font-bold text-white"
          style={{ backgroundColor: color }}
        >
          {initial}
        </div>
      )}
    </div>
  );
}

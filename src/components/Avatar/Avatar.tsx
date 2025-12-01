import './Avatar.css';
import { cn } from '@/lib/utils';

interface AvatarProps {
  /** Image source URL */
  src?: string;
  /** Alt text for the image */
  alt?: string;
  /** Fallback text (usually initials) when no image */
  fallback?: string;
  /** Size variant */
  size?: 'sm' | 'md' | 'lg';
  /** Click handler */
  onClick?: () => void;
  /** Additional className */
  className?: string;
}

export function Avatar({
  src,
  alt = 'Avatar',
  fallback,
  size = 'md',
  onClick,
  className,
}: AvatarProps) {
  const initials = fallback?.charAt(0).toUpperCase() || '?';

  return (
    <button
      className={cn('avatar', `avatar--${size}`, className)}
      onClick={onClick}
      aria-label={alt}
      type="button"
    >
      {src ? (
        <img
          src={src}
          alt={alt}
          className="avatar__image"
        />
      ) : (
        <span className="avatar__fallback">
          {initials}
        </span>
      )}
    </button>
  );
}

export default Avatar;

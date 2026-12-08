import { useState } from 'react';
import { Camera } from 'lucide-react';

interface ResilientPhotoProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
}

export function ResilientPhoto({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
}: ResilientPhotoProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#16161b] via-[#101014] to-[#08080a] text-zinc-400 p-6 text-center ${className}`}
      >
        <Camera className="w-7 h-7 mb-2 text-zinc-500" aria-hidden="true" />
        <span className="text-xs tracking-wide text-zinc-400 line-clamp-1">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}

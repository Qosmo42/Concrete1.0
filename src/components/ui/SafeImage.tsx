import { useState } from 'react';
import { GraduationCap } from 'lucide-react';

interface SafeImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackLabel?: string;
}

export function SafeImage({ src, alt, className = 'w-full h-full object-cover', fallbackLabel }: SafeImageProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className="w-full h-full bg-gradient-to-br from-slate-100 to-blue-50 dark:from-slate-800 dark:to-slate-900 flex flex-col items-center justify-center p-4 text-center">
        <GraduationCap className="w-8 h-8 text-blue-700/60 dark:text-blue-400/60 mb-2" />
        <span className="text-xs font-medium text-slate-600 dark:text-slate-300">{fallbackLabel || alt}</span>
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

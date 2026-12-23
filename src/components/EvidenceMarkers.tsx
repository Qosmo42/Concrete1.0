import {useState} from 'react';
import {AlertCircle, CheckCircle2, Clock, Eye, EyeOff, HelpCircle, Scale} from 'lucide-react';
import type {QuantityLabel, VisionProvenance} from '../types/andaaz';
import {formatTimestamp} from '../utils/recipeLogic';

interface QuantityBadgeProps {
  label: QuantityLabel;
  compact?: boolean;
}

const QUANTITY_CONFIG: Record<
  QuantityLabel,
  {text: string; colorClass: string; Icon: typeof Scale}
> = {
  measured: {
    text: 'Measured',
    colorClass: 'text-[#4F5E41]',
    Icon: CheckCircle2,
  },
  estimated: {
    text: 'Estimated',
    colorClass: 'text-[#8B5A23]',
    Icon: Scale,
  },
  unknown: {
    text: 'Unknown',
    colorClass: 'text-[#A64B32]',
    Icon: HelpCircle,
  },
};

export function QuantityMarker({label, compact = false}: QuantityBadgeProps) {
  const {text, colorClass, Icon} = QUANTITY_CONFIG[label];
  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium whitespace-nowrap shrink-0 ${colorClass} ${
        compact ? 'text-xs' : 'text-xs sm:text-[13px]'
      }`}
    >
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{text}</span>
    </span>
  );
}

interface TimestampButtonProps {
  startSec: number;
  endSec?: number;
  onClick: () => void;
  ariaLabel?: string;
}

export function TimestampButton({startSec, endSec, onClick, ariaLabel}: TimestampButtonProps) {
  const label =
    endSec !== undefined && endSec > startSec
      ? `${formatTimestamp(startSec)} – ${formatTimestamp(endSec)}`
      : formatTimestamp(startSec);
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel || `Jump to timestamp ${label} in timeline`}
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-[#F2ECE1] hover:bg-[#E5DAC8] border border-[#E0D4C2] text-[#30251F] font-mono text-xs tabular-nums transition-colors whitespace-nowrap shrink-0 cursor-pointer"
    >
      <Clock className="w-3 h-3 text-[#A64B32] shrink-0" aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}

interface ProvenanceTextProps {
  provenance: VisionProvenance;
}

export function ProvenanceLabel({provenance}: ProvenanceTextProps) {
  if (provenance === 'visual_observation') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#4F5E41]">
        <Eye className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Visual observation (backend)</span>
      </span>
    );
  }
  if (provenance === 'sample_demo') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#5D4E44]">
        <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        <span>Illustrative demo note (no vision service ran)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#8B5A23]">
      <EyeOff className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>Transcript only (no vision service ran)</span>
    </span>
  );
}

interface DemoNoticeBarProps {
  onSwitchToUpload?: () => void;
}

export function DemoNoticeBar({onSwitchToUpload}: DemoNoticeBarProps) {
  return (
    <div
      role="note"
      aria-label="Demo mode notice"
      className="bg-[#F2ECE1] border border-[#CFC0AA] rounded-lg px-4 py-3 sm:px-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="flex items-start gap-2.5 text-sm text-[#30251F]">
        <AlertCircle className="w-4 h-4 text-[#A64B32] mt-0.5 shrink-0" aria-hidden="true" />
        <p className="leading-snug">
          <strong className="font-semibold">Demo Mode:</strong> Showing a hand-authored sample
          recipe and timeline so you can explore every cue without AWS credentials. No live AI or
          vision analysis ran on this sample.
        </p>
      </div>
      {onSwitchToUpload && (
        <button
          type="button"
          onClick={onSwitchToUpload}
          className="text-sm font-medium text-[#A64B32] hover:text-[#883B26] underline underline-offset-4 whitespace-nowrap shrink-0 self-start sm:self-center cursor-pointer"
        >
          Upload your own video
        </button>
      )}
    </div>
  );
}

interface EditorialImageProps {
  src: string;
  alt: string;
  className?: string;
  caption?: string;
}

export function EditorialImage({src, alt, className = '', caption}: EditorialImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <figure className="m-0">
      {failed ? (
        <div
          className={`flex items-center justify-center bg-[#EBE2D3] text-[#5D4E44] p-8 text-center ${className}`}
        >
          <span className="font-display italic text-lg">{alt}</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className={`block w-full object-cover ${className}`}
        />
      )}
      {caption && (
        <figcaption className="mt-2.5 text-xs text-[#5D4E44] italic leading-relaxed">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}

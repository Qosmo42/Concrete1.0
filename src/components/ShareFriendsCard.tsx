import React, { useState } from 'react';

interface ShareFriendsCardProps {
  onShared?: () => void;
  className?: string;
}

/**
 * Classy "Find Friends / Share Link" card with custom modern flat-vector
 * illustration of two friends giving a high-five (inspired by pasted_2.png).
 */
export const ShareFriendsCard: React.FC<ShareFriendsCardProps> = ({
  onShared,
  className = '',
}) => {
  const [copied, setCopied] = useState(false);

  const handleShare = async () => {
    const shareUrl =
      typeof window !== 'undefined' ? window.location.origin : 'https://talk2stranger.app';
    try {
      if (navigator.share) {
        await navigator.share({
          title: 'Talk2Stranger',
          text: 'Jump into an instant anonymous voice call or live chat!',
          url: shareUrl,
        });
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
    } catch {
      // Clipboard/share fallback silently handled
    }
    setCopied(true);
    onShared?.();
    window.setTimeout(() => setCopied(false), 2400);
  };

  return (
    <div className={`share-friends-card ${className}`}>
      <div className="share-friends-copy">
        <h3 className="share-friends-title">Find Friends</h3>
        <p className="share-friends-desc">
          Share your link to get more friends!
        </p>
        <button
          type="button"
          className="share-friends-btn"
          onClick={() => void handleShare()}
        >
          {copied ? 'Link Copied ✓' : 'Share Link'}
        </button>
      </div>

      {/* Custom Smooth Vector Illustration — Two Friends High-Fiving */}
      <svg
        className="share-friends-svg"
        viewBox="0 0 180 132"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="sfGlow" cx="50%" cy="22%" r="50%">
            <stop offset="0%" stopColor="#FCD34D" stopOpacity="0.48" />
            <stop offset="100%" stopColor="#FCD34D" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="sfTeeLeft" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#FEF3C7" />
            <stop offset="100%" stopColor="#FDE68A" />
          </linearGradient>
          <linearGradient id="sfTeeRight" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6366F1" />
            <stop offset="100%" stopColor="#4338CA" />
          </linearGradient>
          <linearGradient id="sfPantsLeft" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#E6B8A2" />
            <stop offset="100%" stopColor="#D4A088" />
          </linearGradient>
          <linearGradient id="sfPantsRight" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#334155" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>

        {/* Soft High-Five Sparkle Glow */}
        <circle cx="91" cy="30" r="24" fill="url(#sfGlow)" />
        <g stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round">
          <line x1="91" y1="8" x2="91" y2="15" />
          <line x1="77" y1="15" x2="82" y2="20" />
          <line x1="105" y1="15" x2="100" y2="20" />
          <line x1="73" y1="27" x2="79" y2="27" />
          <line x1="109" y1="27" x2="103" y2="27" />
        </g>

        {/* Left Friend (Woman with bob hair & warm cream top) */}
        <g>
          {/* Back Hair */}
          <path
            d="M36 42c0-11 8-18 18-18s18 7 18 18v15c0 4-3 6-6 6H42c-3 0-6-2-6-6V42Z"
            fill="#1E2433"
          />
          {/* Raised Right Arm toward High-Five */}
          <path
            d="M66 74L84 44c1.5-2.6 4.8-3.4 7.1-1.9 2.2 1.4 2.7 4.4 1.1 6.7L75 81"
            fill="#F4C7A9"
          />
          {/* Torso */}
          <path
            d="M34 74c2-8 10-12 20-12s18 4 20 12l4 40H30l4-40Z"
            fill="url(#sfTeeLeft)"
          />
          {/* Skirt / Trousers */}
          <path d="M31 112h46l2 20H29l2-20Z" fill="url(#sfPantsLeft)" />
          {/* Left Relaxed Arm */}
          <path
            d="M34 74l-7 22c-.8 2.6.8 5.2 3.3 5.8 2.4.6 4.9-.8 5.7-3.2l5-16"
            fill="#F4C7A9"
          />
          {/* Neck */}
          <rect x="49" y="53" width="10" height="12" rx="5" fill="#EDBA9B" />
          {/* Head */}
          <ellipse cx="54" cy="43" rx="11.5" ry="12.5" fill="#F6CCA9" />
          {/* Hair Bangs */}
          <path
            d="M42.5 40c2-8 9-12 16-10 4 1 7 4 7 9-4-2-9-3-14-3-4 0-7 2-9 4Z"
            fill="#1E2433"
          />
          {/* Eyes & Smile */}
          <circle cx="51" cy="43" r="1.3" fill="#1E2433" />
          <circle cx="59" cy="43" r="1.3" fill="#1E2433" />
          <path
            d="M52 48.2c2 1.8 5 1.8 7 0"
            stroke="#B4533C"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          {/* Cheek tint */}
          <circle cx="48.5" cy="46.2" r="1.8" fill="#F59E9E" opacity="0.4" />
          <circle cx="61.5" cy="46.2" r="1.8" fill="#F59E9E" opacity="0.4" />
        </g>

        {/* Right Friend (Man with modern indigo tee) */}
        <g>
          {/* Left Raised Arm toward High-Five */}
          <path
            d="M111 72L96 42c-1.4-2.8-4.8-3.8-7.4-2.3-2.3 1.4-3 4.6-1.5 7L102 80"
            fill="#EBB896"
          />
          {/* Torso */}
          <path
            d="M107 72c2-9 11-13 22-13s20 4 22 13l5 42h-54l5-42Z"
            fill="url(#sfTeeRight)"
          />
          {/* Trousers */}
          <path d="M106 112h49l2 20h-53l2-20Z" fill="url(#sfPantsRight)" />
          {/* Right Relaxed Arm */}
          <path
            d="M150 72l8 22c.9 2.5-.5 5.3-3 6-2.4.7-5-.6-5.8-3l-5.5-17"
            fill="#EBB896"
          />
          {/* Neck */}
          <rect x="123" y="51" width="11" height="12" rx="5" fill="#E3AF8C" />
          {/* Head */}
          <ellipse cx="128" cy="40" rx="12" ry="13" fill="#EFC09F" />
          {/* Stylized Hair */}
          <path
            d="M116 38c0-10 7-16 16-16 8 0 13 5 13 13 0 2-.5 3.5-1 5-2-4-5-6-10-6-7 0-12 2-15 6-1.5 1-2.5-.5-3-2Z"
            fill="#1B2230"
          />
          {/* Eyes & Smile */}
          <circle cx="123.5" cy="41" r="1.3" fill="#1B2230" />
          <circle cx="131.5" cy="41" r="1.3" fill="#1B2230" />
          <path
            d="M123.5 46.5c2.2 2.2 6 2.2 8.2 0"
            stroke="#9A3412"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </g>

        {/* High-Five Palm Contact Highlight */}
        <circle cx="91" cy="39" r="3.6" fill="#FEF9C3" opacity="0.9" />
      </svg>
    </div>
  );
};

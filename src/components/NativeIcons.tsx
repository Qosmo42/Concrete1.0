import React from 'react';

interface IconProps {
  size?: number;
  className?: string;
}

/** Exact solid native icons matching pasted.png, pasted_2.png, pasted_3.png & pasted_5.png */
export const PhoneFilledIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M6.62 10.79a15.05 15.05 0 0 0 6.59 6.59l2.2-2.2a1 1 0 0 1 1.02-.24c1.12.37 2.33.57 3.57.57a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.61 21 3 13.39 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.24.2 2.45.57 3.57a1 1 0 0 1-.25 1.02l-2.2 2.2Z" />
  </svg>
);

export const PhoneHangupFilledIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 9c-1.6 0-3.15.25-4.6.72v3.1c0 .39-.23.74-.56.9-.98.49-1.87 1.12-2.66 1.85-.18.18-.43.28-.7.28-.28 0-.53-.11-.71-.29L.29 13.08a.996.996 0 0 1 0-1.41C3.31 8.69 7.45 7 12 7s8.69 1.69 11.71 4.67c.39.39.39 1.02 0 1.41l-2.48 2.48c-.18.18-.43.29-.71.29-.27 0-.52-.11-.7-.28a11.27 11.27 0 0 0-2.67-1.85.996.996 0 0 1-.56-.9v-3.1C15.15 9.25 13.6 9 12 9Z" />
  </svg>
);

/** Solid speech bubble with 3 crisp dots inside (exact pasted_3.png Text Chat & pasted_2.png Friends green chat button) */
export const ChatBubbleFilledIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M12 3.2C6.75 3.2 2.5 6.95 2.5 11.58c0 2.42 1.17 4.6 3.05 6.13-.18 1.12-.7 2.24-1.33 3.05-.21.26-.01.64.32.62 1.62-.09 3.44-.63 4.71-1.43.88.23 1.8.35 2.75.35 5.25 0 9.5-3.75 9.5-8.37S17.25 3.2 12 3.2Z"
      fill="currentColor"
    />
    <circle cx="8.3" cy="11.6" r="1.2" fill="#FFFFFF" />
    <circle cx="12" cy="11.6" r="1.2" fill="#FFFFFF" />
    <circle cx="15.7" cy="11.6" r="1.2" fill="#FFFFFF" />
  </svg>
);

/** Red speech-bubble alert icon matching Report User in pasted.png & pasted_2.png call options sheet */
export const ReportBubbleFilledIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
    <path
      d="M5 3.5h14A2.5 2.5 0 0 1 21.5 6v9.5A2.5 2.5 0 0 1 19 18H8.8l-4.2 3.2a.6.6 0 0 1-.96-.48V6A2.5 2.5 0 0 1 5 3.5Z"
      fill="currentColor"
    />
    <rect x="11" y="6.8" width="2" height="5.4" rx="1" fill="#FFFFFF" />
    <circle cx="12" cy="14.5" r="1.15" fill="#FFFFFF" />
  </svg>
);

export const VideoCamFilledIcon: React.FC<IconProps> = ({ size = 20, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M15 8v8H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2Zm6-1.38v8.76a.9.9 0 0 1-1.48.69L16.5 13.5v-5l3.02-2.57A.9.9 0 0 1 21 6.62Z" />
  </svg>
);

export const MicFilledIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 14a3 3 0 0 0 3-3V6a3 3 0 0 0-6 0v5a3 3 0 0 0 3 3Zm5-3a1 1 0 1 0-2 0 3 3 0 0 1-6 0 1 1 0 1 0-2 0 5 5 0 0 0 4 4.9V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-3.1A5 5 0 0 0 17 11Z" />
  </svg>
);

export const MicOffFilledIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M19 11a1 1 0 1 0-2 0c0 .62-.11 1.21-.31 1.75l1.5 1.5c.51-.97.81-2.08.81-3.25ZM15 11V6a3 3 0 0 0-5.82-1.05l5.76 5.76c.04-.23.06-.47.06-.71ZM4.27 3 3 4.27l6 6V11a3 3 0 0 0 4.24 2.73l1.58 1.58A4.96 4.96 0 0 1 12 16a5 5 0 0 1-5-5 1 1 0 1 0-2 0 7 7 0 0 0 6 6.92V19H9a1 1 0 1 0 0 2h6a1 1 0 1 0 0-2h-2v-1.08a6.94 6.94 0 0 0 3.04-1.26l3.69 3.69L21 19.08 4.27 3Z" />
  </svg>
);

export const NextFilledIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M4.5 6.84v10.32c0 .81.91 1.29 1.57.82l6.87-4.88v4.06c0 .81.91 1.29 1.57.82l6.23-4.43a1 1 0 0 0 0-1.63l-6.23-4.43c-.66-.47-1.57.01-1.57.82v4.06L6.07 6.02c-.66-.47-1.57.01-1.57.82Z" />
  </svg>
);

export const ReportFilledIcon: React.FC<IconProps> = ({ size = 22, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 5.5a1.15 1.15 0 0 1 1.15 1.15v4.5a1.15 1.15 0 1 1-2.3 0v-4.5A1.15 1.15 0 0 1 12 7.5Zm0 10a1.35 1.35 0 1 1 0-2.7 1.35 1.35 0 0 1 0 2.7Z" />
  </svg>
);

export const SpeakerFilledIcon: React.FC<IconProps> = ({ size = 21, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3 9v6h4l5 5V4L7 9H3Zm13.5 3A4.5 4.5 0 0 0 14 7.97v8.05c1.48-.73 2.5-2.25 2.5-4.02ZM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77Z" />
  </svg>
);

export const SendFilledIcon: React.FC<IconProps> = ({ size = 17, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M21.4 3.1a.85.85 0 0 0-.9-.12L3.1 10.6a.85.85 0 0 0 .06 1.58l6.68 2.42 2.42 6.68a.85.85 0 0 0 1.58.06l7.62-17.4a.85.85 0 0 0-.06-.84ZM10.4 13.5l6.85-6.85-5.32 8.38-.15-.15-1.38-1.38Z" />
  </svg>
);

/** Solid dual-person icon matching active Friends tab in pasted.png & Searching radar core in pasted_4.png */
export const FriendsFilledIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <circle cx="9.2" cy="8.2" r="3.6" />
    <path d="M2.6 19.2c0-3.15 2.95-5.5 6.6-5.5s6.6 2.35 6.6 5.5c0 .44-.36.8-.8.8H3.4a.8.8 0 0 1-.8-.8Z" />
    <circle cx="16.9" cy="9.4" r="2.6" />
    <path d="M16.1 13.85c2.75.15 5.1 2.02 5.1 4.8 0 .39-.31.7-.7.7h-3.4c.12-.45.18-.92.18-1.42 0-1.64-.46-3.04-1.18-4.08Z" />
  </svg>
);

/** Crisp 1.8px outline dual-person icon for inactive Friends tab */
export const FriendsOutlineIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.85" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="9.2" cy="8.2" r="3.2" />
    <path d="M3.2 19.2c0-2.9 2.7-5.1 6-5.1s6 2.2 6 5.1" />
    <circle cx="16.8" cy="9.4" r="2.3" />
    <path d="M16.4 14.3c2.4.2 4.4 1.9 4.4 4.3" />
  </svg>
);

/** Crisp 1.8px outline clock icon matching History tab in pasted.png */
export const HistoryClockIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="8.6" />
    <path d="M12 7.5V12l3.1 2.1" />
  </svg>
);

/** Crisp 1.8px outline gear icon matching Settings tab in pasted.png */
export const SettingsGearIcon: React.FC<IconProps> = ({ size = 24, className }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden="true">
    <circle cx="12" cy="12" r="3.1" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.6.77 1 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
  </svg>
);


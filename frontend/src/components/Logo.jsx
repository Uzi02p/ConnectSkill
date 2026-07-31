import React, { useId } from 'react';

/**
 * Two interlocking arrows forming a closed exchange loop - represents the
 * two-way skill barter at the core of the product. Vector so it stays crisp
 * at any size and the gradient can be recolored from one place.
 */
export default function Logo({ size = 34 }) {
  const gradientId = useId();

  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={gradientId} x1="2" y1="2" x2="38" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fde047" />
          <stop offset="55%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#${gradientId})`} />
      <path
        d="M12 16.5c0-3 2.5-5.5 6-5.5h6.5"
        stroke="#3f2d00"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M21 8l5 3-5 3" stroke="#3f2d00" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
      <path
        d="M28 23.5c0 3-2.5 5.5-6 5.5h-6.5"
        stroke="#3f2d00"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      <path d="M19 32l-5-3 5-3" stroke="#3f2d00" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </svg>
  );
}

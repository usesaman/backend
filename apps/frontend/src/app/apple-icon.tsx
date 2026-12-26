import { ImageResponse } from 'next/og';

export const size = { width: 180, height: 180 };
export const contentType = 'image/png';
// The same picture every time: rendered once at build time.
export const dynamic = 'force-static';

/** The home-screen icon on iOS; the browser tab uses `icon.svg`. */
export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #0B6B53, #14996F)',
      }}
    >
      <svg width="180" height="180" viewBox="0 0 64 64">
        <path
          d="M44 17H26A7.5 7.5 0 0 0 26 32H38"
          fill="none"
          stroke="#FFFFFF"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M20 47H38A7.5 7.5 0 0 0 38 32H26"
          fill="none"
          stroke="#4FD1A5"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M26 32H38"
          fill="none"
          stroke="#C4F1DF"
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </div>,
    size,
  );
}

import { useId } from 'react'
import { useTranslation } from 'react-i18next'

interface MarkProps {
  size?: number
  className?: string
}

/** The SPATE mark: a tide of wave lines above a downward chevron. */
export function BrandMark({ size = 36, className }: MarkProps) {
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <defs>
        <linearGradient
          id={gradientId}
          x1="8"
          y1="6"
          x2="56"
          y2="60"
          gradientUnits="userSpaceOnUse"
        >
          <stop stopColor="#2FD3BE" />
          <stop offset="0.55" stopColor="#0E8985" />
          <stop offset="1" stopColor="#06333F" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="17" fill={`url(#${gradientId})`} />
      <path
        d="M15 22.5c5.2-5 10.4 5 17.4 1.5 4.5-2.3 8.2-3.1 13.6-.9"
        stroke="#F8FFFC"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M18 33c4.6-4 9.2 4 15.2 1 4-2 7.4-2.6 11.8-.7"
        stroke="#F8FFFC"
        strokeOpacity="0.55"
        strokeWidth="5"
        strokeLinecap="round"
      />
      <path
        d="M23.5 42.5 32 51l8.5-8.5"
        stroke="#F4D7A0"
        strokeWidth="5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

interface BrandProps {
  size?: number
  showTagline?: boolean
}

export default function Brand({ size = 36, showTagline = true }: BrandProps) {
  const { t } = useTranslation()
  return (
    <div className="brand">
      <BrandMark size={size} />
      <div className="brand-copy">
        <span className="brand-name">SPATE</span>
        {showTagline && <span className="brand-tagline">{t('app.tagline')}</span>}
      </div>
    </div>
  )
}

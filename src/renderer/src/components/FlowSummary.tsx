import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ArrowUp, CheckCircle2, Clock3, Waves } from 'lucide-react'
import { formatSpeed } from '../lib'

interface FlowSummaryProps {
  downloadSpeed: number
  uploadSpeed: number
  activeCount: number
  queuedCount: number
  completedCount: number
}

const SAMPLE_COUNT = 40
const CHART_WIDTH = 132
const CHART_HEIGHT = 42

function buildChart(history: number[]): { line: string; area: string } {
  const max = Math.max(1, ...history)
  const step = CHART_WIDTH / Math.max(1, history.length - 1)
  const points = history.map((value, index) => {
    const x = index * step
    const y = CHART_HEIGHT - 4 - (value / max) * (CHART_HEIGHT - 10)
    return `${x.toFixed(2)},${y.toFixed(2)}`
  })
  const line = points.length ? `M${points.join(' L')}` : ''
  const area = points.length
    ? `M0,${CHART_HEIGHT} L${points.join(' L')} L${CHART_WIDTH},${CHART_HEIGHT} Z`
    : ''
  return { line, area }
}

export default function FlowSummary({
  downloadSpeed,
  uploadSpeed,
  activeCount,
  queuedCount,
  completedCount
}: FlowSummaryProps) {
  const { t } = useTranslation()
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  const [history, setHistory] = useState<number[]>(() => Array<number>(SAMPLE_COUNT).fill(0))
  const speedRef = useRef(downloadSpeed)
  speedRef.current = downloadSpeed

  useEffect(() => {
    const timer = setInterval(() => {
      setHistory((previous) => [...previous.slice(1), speedRef.current])
    }, 1000)
    return () => clearInterval(timer)
  }, [])

  const chart = useMemo(() => buildChart(history), [history])

  return (
    <section className="flow-summary" aria-label={t('stats.liveFlow')}>
      <article className="flow-card">
        <div className="flow-card-glow" aria-hidden="true" />
        <div className="flow-card-head">
          <span className="flow-card-label">
            <Waves size={16} strokeWidth={1.9} />
            {t('stats.liveFlow')}
          </span>
          <span className="flow-chip">
            <i className="dot dot-online" aria-hidden="true" />
            {t('stats.active')} <strong>{activeCount}</strong>
          </span>
        </div>
        <div className="flow-value" dir="ltr">
          {formatSpeed(downloadSpeed)}
        </div>
        <svg
          className="flow-chart"
          viewBox={`0 0 ${CHART_WIDTH} ${CHART_HEIGHT}`}
          preserveAspectRatio="none"
          aria-hidden="true"
          focusable="false"
        >
          <defs>
            <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="#8DF5E5" stopOpacity="0.35" />
              <stop offset="1" stopColor="#8DF5E5" stopOpacity="0" />
            </linearGradient>
          </defs>
          <path d={chart.area} fill={`url(#${gradientId})`} />
          <path
            d={chart.line}
            fill="none"
            stroke="#A8FFF2"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </article>

      <article className="metric-card">
        <span className="metric-icon metric-icon-upload" aria-hidden="true">
          <ArrowUp size={17} strokeWidth={2} />
        </span>
        <span className="metric-label">{t('stats.upload')}</span>
        <strong className="metric-value" dir="ltr">
          {formatSpeed(uploadSpeed)}
        </strong>
      </article>

      <article className="metric-card">
        <span className="metric-icon metric-icon-queue" aria-hidden="true">
          <Clock3 size={17} strokeWidth={2} />
        </span>
        <span className="metric-label">{t('stats.queued')}</span>
        <strong className="metric-value" dir="ltr">
          {queuedCount}
        </strong>
      </article>

      <article className="metric-card">
        <span className="metric-icon metric-icon-done" aria-hidden="true">
          <CheckCircle2 size={17} strokeWidth={2} />
        </span>
        <span className="metric-label">{t('stats.completed')}</span>
        <strong className="metric-value" dir="ltr">
          {completedCount}
        </strong>
      </article>
    </section>
  )
}

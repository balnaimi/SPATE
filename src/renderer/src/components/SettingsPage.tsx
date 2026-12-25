import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  BookOpen,
  CalendarClock,
  ExternalLink,
  FolderOpen,
  Gauge,
  Globe,
  Info,
  LoaderCircle,
  Mail,
  RefreshCw,
  RotateCcw,
  Save,
  SlidersHorizontal,
  Terminal,
  Timer,
  X
} from 'lucide-react'
import type { AppState, SchedulerRule, Settings } from '../../../shared/types'
import type { ToastKind } from './Toast'
import ConfirmDialog from './ConfirmDialog'
import { BrandMark } from './Brand'
import { InlineSwitch, NumberField, ToggleRow } from './SettingsControls'
import { getErrorMessage } from '../lib'
import { parseProxyUrl } from '../../../shared/network'

interface SettingsPageProps {
  state: AppState
  onChanged: () => Promise<void>
  onCheckUpdates: () => void
  checkingUpdate: boolean
  onShowLog: () => void
  onShowGuide: () => void
  onDirtyChange: (dirty: boolean) => void
  notify: (message: string, kind?: ToastKind) => void
}

type Section = 'general' | 'performance' | 'network' | 'speed' | 'schedule' | 'about'

const REPO_URL = 'https://github.com/balnaimi/SPATE'
const WEBSITE_URL = 'https://balnaimi.github.io/SPATE/'
const LICENSE_URL = `${REPO_URL}/blob/main/LICENSE`
const NOTICE_URL = `${REPO_URL}/blob/main/NOTICE`
const CONTACT_EMAIL = 'bghub@balnaimi.com'

function cloneSettings(settings: Settings): Settings {
  return {
    ...settings,
    categories: settings.categories.map((category) => ({
      ...category,
      extensions: [...category.extensions]
    })),
    scheduler: settings.scheduler.map((rule) => ({ ...rule }))
  }
}

function validCategoryDir(value: string): boolean {
  const dir = value.trim()
  return dir.length > 0 && dir !== '.' && dir !== '..' && !/[/\\\0]/.test(dir)
}

function editable(settings: Settings) {
  return {
    downloadDir: settings.downloadDir,
    maxConcurrentDownloads: settings.maxConcurrentDownloads,
    maxConnectionsPerServer: settings.maxConnectionsPerServer,
    split: settings.split,
    minSplitSize: settings.minSplitSize,
    maxTries: settings.maxTries,
    retryWait: settings.retryWait,
    timeout: settings.timeout,
    connectTimeout: settings.connectTimeout,
    speedLimitDownload: settings.speedLimitDownload,
    speedLimitUpload: settings.speedLimitUpload,
    seedTime: settings.seedTime,
    seedRatio: settings.seedRatio,
    notifications: settings.notifications,
    minimizeToTray: settings.minimizeToTray,
    startMinimized: settings.startMinimized,
    clipboardWatch: settings.clipboardWatch,
    watchFolder: settings.watchFolder,
    watchFolderCategory: settings.watchFolderCategory,
    proxy: settings.proxy,
    proxyUser: settings.proxyUser,
    proxyPass: settings.proxyPass,
    noProxy: settings.noProxy,
    userAgent: settings.userAgent,
    categories: settings.categories,
    scheduler: settings.scheduler
  }
}

export default function SettingsPage({
  state,
  onChanged,
  onCheckUpdates,
  checkingUpdate,
  onShowLog,
  onShowGuide,
  onDirtyChange,
  notify
}: SettingsPageProps) {
  const { t } = useTranslation()
  const [section, setSection] = useState<Section>('general')
  const [form, setForm] = useState<Settings>(() => cloneSettings(state.settings))
  const [saving, setSaving] = useState(false)
  const [confirmReset, setConfirmReset] = useState(false)
  const [engineVersion, setEngineVersion] = useState<string | null>(null)

  const dirty = JSON.stringify(editable(form)) !== JSON.stringify(editable(state.settings))

  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  useEffect(() => {
    if (section !== 'about') return
    let alive = true
    window.api.rpc
      .call('aria2.getVersion', [])
      .then((value) => {
        if (!alive) return
        const version = (value as { version?: string } | null)?.version
        setEngineVersion(version || null)
      })
      .catch(() => {
        if (alive) setEngineVersion(null)
      })
    return () => {
      alive = false
    }
  }, [section])

  const set = (patch: Partial<Settings>): void => setForm((previous) => ({ ...previous, ...patch }))

  const updateRule = (id: string, patch: Partial<SchedulerRule>): void => {
    setForm((previous) => ({
      ...previous,
      scheduler: previous.scheduler.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule))
    }))
  }

  const updateCategoryDir = (id: string, dir: string): void => {
    setForm((previous) => ({
      ...previous,
      categories: previous.categories.map((entry) => (entry.id === id ? { ...entry, dir } : entry))
    }))
  }

  const removeRule = (id: string): void => {
    setForm((previous) => ({
      ...previous,
      scheduler: previous.scheduler.filter((rule) => rule.id !== id)
    }))
  }

  const addRule = (): void => {
    setForm((previous) => ({
      ...previous,
      scheduler: [
        ...previous.scheduler,
        {
          id: `rule-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          enabled: true,
          from: '00:00',
          to: '23:59',
          speedLimitDownload: 0,
          speedLimitUpload: 0
        }
      ]
    }))
  }

  const pickDirectory = async (): Promise<void> => {
    const chosen = await window.api.dialog.chooseDirectory()
    if (chosen) set({ downloadDir: chosen })
  }

  const pickWatchDirectory = async (): Promise<void> => {
    const chosen = await window.api.dialog.chooseDirectory()
    if (chosen) set({ watchFolder: chosen })
  }

  const save = async (): Promise<void> => {
    if (form.categories.some((entry) => !validCategoryDir(entry.dir))) {
      notify(t('settings.general.categoryInvalid'), 'error')
      return
    }
    const proxy = parseProxyUrl(form.proxy)
    if (!proxy.ok) {
      notify(
        t(
          proxy.error === 'proxy-credentials'
            ? 'settings.network.proxyCredentials'
            : 'settings.network.proxyInvalid'
        ),
        'error'
      )
      return
    }
    if (form.userAgent.length > 1024 || /[\r\n\0]/.test(form.userAgent)) {
      notify(t('settings.network.userAgentInvalid'), 'error')
      return
    }
    if (form.noProxy.length > 4096 || /[\r\n\0]/.test(form.noProxy)) {
      notify(t('settings.network.noProxyInvalid'), 'error')
      return
    }
    setSaving(true)
    try {
      const saved = await window.api.settings.set(editable(form))
      setForm(cloneSettings(saved))
      await onChanged()
      notify(t('settings.saved'), 'success')
    } catch (saveError) {
      notify(getErrorMessage(saveError), 'error')
    } finally {
      setSaving(false)
    }
  }

  const restoreDefaults = async (): Promise<void> => {
    setConfirmReset(false)
    setSaving(true)
    try {
      const restored = await window.api.settings.reset()
      setForm(cloneSettings(restored))
      await onChanged()
      notify(t('settings.restored'), 'success')
    } catch (restoreError) {
      notify(getErrorMessage(restoreError), 'error')
    } finally {
      setSaving(false)
    }
  }

  const openExternal = async (url: string): Promise<void> => {
    try {
      const opened = await window.api.shell.openExternal(url)
      if (!opened) notify(t('errors.generic'), 'error')
    } catch (openError) {
      notify(getErrorMessage(openError), 'error')
    }
  }

  const sections: Array<{
    id: Section
    icon: typeof SlidersHorizontal
    label: string
  }> = [
    { id: 'general', icon: SlidersHorizontal, label: t('settings.tabs.general') },
    { id: 'performance', icon: Gauge, label: t('settings.tabs.performance') },
    { id: 'network', icon: Globe, label: t('settings.tabs.network') },
    { id: 'speed', icon: Timer, label: t('settings.tabs.speed') },
    { id: 'schedule', icon: CalendarClock, label: t('settings.tabs.schedule') },
    { id: 'about', icon: Info, label: t('settings.tabs.about') }
  ]

  return (
    <div className="page-stack settings-page">
      <div className="settings-toolbar">
        <div className="settings-tabs" role="tablist" aria-label={t('nav.settings')}>
          {sections.map((entry) => {
            const Icon = entry.icon
            return (
              <button
                key={entry.id}
                type="button"
                role="tab"
                aria-selected={section === entry.id}
                className={`settings-tab${section === entry.id ? ' is-active' : ''}`}
                onClick={() => setSection(entry.id)}
              >
                <Icon size={15} strokeWidth={2} />
                {entry.label}
              </button>
            )
          })}
        </div>
        <div className="settings-actions">
          {dirty && (
            <span className="unsaved-pill">
              <i aria-hidden="true" />
              {t('settings.unsaved')}
            </span>
          )}
          <button
            type="button"
            className="button button-ghost"
            disabled={saving}
            onClick={() => setConfirmReset(true)}
          >
            <RotateCcw size={15} />
            {t('settings.restore')}
          </button>
          <button
            type="button"
            className="button button-primary"
            disabled={!dirty || saving}
            onClick={() => void save()}
          >
            {saving ? <LoaderCircle size={15} className="spin" /> : <Save size={15} />}
            {saving ? t('settings.saving') : t('settings.save')}
          </button>
        </div>
      </div>

      {section === 'general' && (
        <div className="settings-stack">
          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.general.title')}</h2>
              <p>{t('settings.general.folderHint')}</p>
            </div>
            <div className="field">
              <label htmlFor="settings-download-dir" className="setting-label">
                {t('settings.general.folder')}
              </label>
              <div className="input-with-button">
                <input
                  id="settings-download-dir"
                  className="input"
                  dir="ltr"
                  value={form.downloadDir}
                  onChange={(event) => set({ downloadDir: event.target.value })}
                  spellCheck={false}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void pickDirectory()}
                >
                  <FolderOpen size={15} />
                  {t('settings.general.browse')}
                </button>
              </div>
            </div>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.general.watchTitle')}</h2>
              <p>{t('settings.general.watchHint')}</p>
            </div>
            <div className="field">
              <label htmlFor="settings-watch-folder">{t('settings.general.watchFolder')}</label>
              <div className="input-with-button">
                <input
                  id="settings-watch-folder"
                  className="input"
                  value={form.watchFolder}
                  readOnly
                  dir="ltr"
                  placeholder={t('settings.general.watchNone')}
                />
                <button
                  type="button"
                  className="button button-secondary"
                  onClick={() => void pickWatchDirectory()}
                >
                  <FolderOpen size={15} />
                  {t('settings.general.browse')}
                </button>
                {form.watchFolder && (
                  <button
                    type="button"
                    className="icon-button icon-button-small"
                    onClick={() => set({ watchFolder: '' })}
                    title={t('settings.general.watchStop')}
                    aria-label={t('settings.general.watchStop')}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            </div>
            <div className="field">
              <label htmlFor="settings-watch-category">{t('settings.general.watchCategory')}</label>
              <select
                id="settings-watch-category"
                className="input select"
                value={form.watchFolderCategory}
                onChange={(event) => set({ watchFolderCategory: event.target.value })}
              >
                <option value="">{t('settings.general.watchCategoryDefault')}</option>
                {form.categories.map((entry) => (
                  <option key={entry.id} value={entry.id}>
                    {t(`categories.${entry.id}`)}
                  </option>
                ))}
              </select>
              <p className="muted small">{t('settings.general.watchCategoryHint')}</p>
            </div>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.general.behaviorTitle')}</h2>
            </div>
            <div className="setting-list">
              <ToggleRow
                label={t('settings.general.notifications')}
                hint={t('settings.general.notificationsHint')}
                checked={form.notifications}
                onChange={(checked) => set({ notifications: checked })}
              />
              <ToggleRow
                label={t('settings.general.minimizeToTray')}
                hint={
                  state.trayAvailable
                    ? t('settings.general.minimizeToTrayHint')
                    : t('settings.general.trayUnavailable')
                }
                checked={form.minimizeToTray}
                disabled={!state.trayAvailable}
                onChange={(checked) => set({ minimizeToTray: checked })}
              />
              <ToggleRow
                label={t('settings.general.startMinimized')}
                hint={
                  state.trayAvailable
                    ? t('settings.general.startMinimizedHint')
                    : t('settings.general.trayUnavailable')
                }
                checked={form.startMinimized}
                disabled={!state.trayAvailable}
                onChange={(checked) => set({ startMinimized: checked })}
              />
              <ToggleRow
                label={t('settings.general.clipboardWatch')}
                hint={t('settings.general.clipboardWatchHint')}
                checked={form.clipboardWatch}
                onChange={(checked) => set({ clipboardWatch: checked })}
              />
            </div>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.general.categoriesTitle')}</h2>
              <p>{t('settings.general.categoriesHint')}</p>
            </div>
            <div className="field-grid">
              {form.categories.map((category) => {
                const id = `settings-category-${category.id}`
                return (
                  <div className="field" key={category.id}>
                    <label htmlFor={id}>{t(`categories.${category.id}`)}</label>
                    <input
                      id={id}
                      className="input"
                      value={category.dir}
                      dir="auto"
                      spellCheck={false}
                      onChange={(event) => updateCategoryDir(category.id, event.target.value)}
                    />
                  </div>
                )
              })}
            </div>
          </section>
        </div>
      )}

      {section === 'performance' && (
        <div className="settings-stack">
          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.performance.title')}</h2>
              <p>{t('settings.performance.hint')}</p>
            </div>
            <div className="field-grid">
              <NumberField
                id="settings-concurrent"
                label={t('settings.performance.concurrent')}
                value={form.maxConcurrentDownloads}
                min={1}
                max={32}
                onChange={(value) => set({ maxConcurrentDownloads: value })}
              />
              <NumberField
                id="settings-connections"
                label={t('settings.performance.connections')}
                value={form.maxConnectionsPerServer}
                min={1}
                max={16}
                onChange={(value) => set({ maxConnectionsPerServer: value })}
              />
              <NumberField
                id="settings-split"
                label={t('settings.performance.split')}
                value={form.split}
                min={1}
                max={16}
                onChange={(value) => set({ split: value })}
              />
              <div className="field">
                <label htmlFor="settings-min-split" className="setting-label">
                  {t('settings.performance.minSplit')}
                </label>
                <select
                  id="settings-min-split"
                  className="input select"
                  value={form.minSplitSize}
                  onChange={(event) => set({ minSplitSize: event.target.value })}
                >
                  {['1M', '5M', '10M', '20M'].map((value) => (
                    <option key={value} value={value}>
                      {value}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div className="setting-callout">
              <div>
                <strong>{t('settings.performance.safe')}</strong>
                <span>{t('settings.performance.safeHint')}</span>
              </div>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => set({ maxConnectionsPerServer: 1, split: 1 })}
              >
                {t('settings.performance.safeAction')}
              </button>
            </div>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.performance.retryTitle')}</h2>
            </div>
            <div className="field-grid">
              <NumberField
                id="settings-max-tries"
                label={t('settings.performance.maxTries')}
                value={form.maxTries}
                min={0}
                max={20}
                onChange={(value) => set({ maxTries: value })}
              />
              <NumberField
                id="settings-retry-wait"
                label={t('settings.performance.retryWait')}
                value={form.retryWait}
                min={0}
                max={120}
                onChange={(value) => set({ retryWait: value })}
              />
              <NumberField
                id="settings-timeout"
                label={t('settings.performance.timeout')}
                value={form.timeout}
                min={1}
                max={3600}
                onChange={(value) => set({ timeout: value })}
              />
              <NumberField
                id="settings-connect-timeout"
                label={t('settings.performance.connectTimeout')}
                value={form.connectTimeout}
                min={1}
                max={3600}
                onChange={(value) => set({ connectTimeout: value })}
              />
            </div>
          </section>
        </div>
      )}

      {section === 'network' && (
        <div className="settings-stack">
          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.network.proxyTitle')}</h2>
              <p>{t('settings.network.proxyHint')}</p>
            </div>
            <div className="field">
              <label htmlFor="settings-proxy">{t('settings.network.proxy')}</label>
              <input
                id="settings-proxy"
                className="input"
                value={form.proxy}
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                placeholder={t('settings.network.proxyPlaceholder')}
                onChange={(event) => set({ proxy: event.target.value })}
              />
            </div>
            <div className="field-grid">
              <div className="field">
                <label htmlFor="settings-proxy-user">{t('settings.network.proxyUser')}</label>
                <input
                  id="settings-proxy-user"
                  className="input"
                  value={form.proxyUser}
                  dir="ltr"
                  spellCheck={false}
                  autoComplete="off"
                  onChange={(event) => set({ proxyUser: event.target.value })}
                />
              </div>
              <div className="field">
                <label htmlFor="settings-proxy-pass">{t('settings.network.proxyPass')}</label>
                <input
                  id="settings-proxy-pass"
                  className="input"
                  type="password"
                  value={form.proxyPass}
                  dir="ltr"
                  autoComplete="new-password"
                  onChange={(event) => set({ proxyPass: event.target.value })}
                />
              </div>
            </div>
            <div className="field">
              <label htmlFor="settings-no-proxy">{t('settings.network.noProxy')}</label>
              <input
                id="settings-no-proxy"
                className="input"
                value={form.noProxy}
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                placeholder={t('settings.network.noProxyPlaceholder')}
                onChange={(event) => set({ noProxy: event.target.value })}
              />
              <p className="muted small">{t('settings.network.noProxyHint')}</p>
            </div>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.network.identityTitle')}</h2>
              <p>{t('settings.network.identityHint')}</p>
            </div>
            <div className="field">
              <label htmlFor="settings-user-agent">{t('settings.network.userAgent')}</label>
              <input
                id="settings-user-agent"
                className="input"
                value={form.userAgent}
                dir="ltr"
                spellCheck={false}
                autoComplete="off"
                placeholder={t('settings.network.userAgentPlaceholder')}
                onChange={(event) => set({ userAgent: event.target.value })}
              />
              <p className="muted small">{t('settings.network.userAgentHint')}</p>
            </div>
          </section>

          <p className="muted small">{t('settings.network.applies')}</p>
        </div>
      )}

      {section === 'speed' && (
        <div className="settings-stack">
          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.speed.title')}</h2>
              <p>{t('settings.speed.hint')}</p>
            </div>
            <div className="field-grid">
              <NumberField
                id="settings-download-limit"
                label={t('settings.speed.download')}
                value={form.speedLimitDownload}
                min={0}
                suffix="KB/s"
                onChange={(value) => set({ speedLimitDownload: value })}
              />
              <NumberField
                id="settings-upload-limit"
                label={t('settings.speed.upload')}
                value={form.speedLimitUpload}
                min={0}
                suffix="KB/s"
                onChange={(value) => set({ speedLimitUpload: value })}
              />
              <NumberField
                id="settings-seed-time"
                label={t('settings.speed.seed')}
                value={form.seedTime}
                min={0}
                suffix={t('settings.speed.seedUnit')}
                onChange={(value) => set({ seedTime: value })}
              />
              <NumberField
                id="settings-seed-ratio"
                label={t('settings.speed.ratio')}
                value={form.seedRatio}
                min={0}
                max={100}
                step={0.1}
                inputMode="decimal"
                suffix={t('settings.speed.ratioUnit')}
                onChange={(value) => set({ seedRatio: value })}
              />
            </div>
            <p className="muted small">{t('settings.speed.seedHint')}</p>
            <p className="muted small">{t('settings.speed.ratioHint')}</p>
          </section>
        </div>
      )}

      {section === 'schedule' && (
        <div className="settings-stack">
          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('settings.schedule.title')}</h2>
              <p>{t('settings.schedule.hint')}</p>
            </div>
            {form.scheduler.length === 0 && (
              <div className="schedule-empty">
                <CalendarClock size={18} aria-hidden="true" />
                <span>{t('settings.schedule.empty')}</span>
              </div>
            )}
            <div className="schedule-list">
              {form.scheduler.map((rule) => (
                <div className="schedule-rule" key={rule.id}>
                  <div className="schedule-rule-head">
                    <InlineSwitch
                      label={t('settings.schedule.enabled')}
                      checked={rule.enabled}
                      onChange={(checked) => updateRule(rule.id, { enabled: checked })}
                    />
                    <button
                      type="button"
                      className="icon-button icon-button-remove"
                      onClick={() => removeRule(rule.id)}
                      title={t('settings.schedule.remove')}
                      aria-label={t('settings.schedule.remove')}
                    >
                      <X size={15} />
                    </button>
                  </div>
                  <div className="schedule-fields">
                    <label>
                      <span>{t('settings.schedule.from')}</span>
                      <input
                        className="input"
                        type="time"
                        value={rule.from}
                        onChange={(event) => updateRule(rule.id, { from: event.target.value })}
                      />
                    </label>
                    <label>
                      <span>{t('settings.schedule.to')}</span>
                      <input
                        className="input"
                        type="time"
                        value={rule.to}
                        onChange={(event) => updateRule(rule.id, { to: event.target.value })}
                      />
                    </label>
                    <label>
                      <span>{t('settings.schedule.download')}</span>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        placeholder={t('settings.schedule.unlimited')}
                        value={rule.speedLimitDownload}
                        onChange={(event) =>
                          updateRule(rule.id, {
                            speedLimitDownload: Number(event.target.value) || 0
                          })
                        }
                      />
                    </label>
                    <label>
                      <span>{t('settings.schedule.upload')}</span>
                      <input
                        className="input"
                        type="number"
                        min={0}
                        placeholder={t('settings.schedule.unlimited')}
                        value={rule.speedLimitUpload}
                        onChange={(event) =>
                          updateRule(rule.id, { speedLimitUpload: Number(event.target.value) || 0 })
                        }
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
            <button type="button" className="button button-secondary" onClick={addRule}>
              <CalendarClock size={15} />
              {t('settings.schedule.add')}
            </button>
          </section>
        </div>
      )}

      {section === 'about' && (
        <div className="settings-stack">
          <section className="settings-card about-hero">
            <BrandMark size={56} />
            <div className="about-hero-copy">
              <div className="about-title-row">
                <h2>{t('settings.about.title')}</h2>
                <span className="version-chip">v{state.version}</span>
              </div>
              <p>{t('settings.about.description')}</p>
            </div>
          </section>

          <section className="settings-card">
            <div className="info-list">
              <div className="info-row">
                <span>{t('settings.about.version')}</span>
                <strong>{state.version}</strong>
              </div>
              <div className="info-row">
                <span>{t('settings.about.engine')}</span>
                <strong>{engineVersion ?? t('common.unavailable')}</strong>
              </div>
              <div className="info-row">
                <span>{t('settings.about.license')}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void openExternal(LICENSE_URL)}
                >
                  {t('settings.about.licenseName')}
                  <ExternalLink size={12} />
                </button>
              </div>
              <div className="info-row">
                <span>{t('settings.about.contact')}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void openExternal(`mailto:${CONTACT_EMAIL}`)}
                >
                  <Mail size={13} />
                  {CONTACT_EMAIL}
                </button>
              </div>
              <div className="info-row">
                <span>{t('settings.about.notices')}</span>
                <button
                  type="button"
                  className="link-button"
                  onClick={() => void openExternal(NOTICE_URL)}
                >
                  NOTICE
                  <ExternalLink size={12} />
                </button>
              </div>
            </div>

            <div className="about-actions">
              <button
                type="button"
                className="button button-secondary"
                disabled={checkingUpdate}
                onClick={onCheckUpdates}
              >
                {checkingUpdate ? (
                  <LoaderCircle size={15} className="spin" />
                ) : (
                  <RefreshCw size={15} />
                )}
                {checkingUpdate ? t('settings.about.checking') : t('settings.about.checkUpdates')}
              </button>
              <button type="button" className="button button-secondary" onClick={onShowLog}>
                <Terminal size={15} />
                {t('settings.about.log')}
              </button>
              <button type="button" className="button button-secondary" onClick={onShowGuide}>
                <BookOpen size={15} />
                {t('settings.about.guide')}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void openExternal(REPO_URL)}
              >
                <ExternalLink size={15} />
                {t('settings.about.repository')}
              </button>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => void openExternal(WEBSITE_URL)}
              >
                <Globe size={15} />
                {t('settings.about.website')}
              </button>
            </div>

            <p className="muted small about-note">{t('settings.about.poweredBy')}</p>
          </section>

          <section className="settings-card">
            <div className="card-heading">
              <h2>{t('shortcuts.title')}</h2>
            </div>
            <div className="info-list">
              <div className="info-row">
                <span>{t('shortcuts.newDownload')}</span>
                <span className="shortcut-keys" dir="ltr">
                  <kbd>Ctrl</kbd>
                  <span>+</span>
                  <kbd>N</kbd>
                </span>
              </div>
              <div className="info-row">
                <span>{t('shortcuts.search')}</span>
                <span className="shortcut-keys" dir="ltr">
                  <kbd>Ctrl</kbd>
                  <span>+</span>
                  <kbd>F</kbd>
                </span>
              </div>
              <div className="info-row">
                <span>{t('shortcuts.settings')}</span>
                <span className="shortcut-keys" dir="ltr">
                  <kbd>Ctrl</kbd>
                  <span>+</span>
                  <kbd>,</kbd>
                </span>
              </div>
              <div className="info-row">
                <span>{t('shortcuts.guide')}</span>
                <span className="shortcut-keys" dir="ltr">
                  <kbd>F1</kbd>
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

      {confirmReset && (
        <ConfirmDialog
          title={t('settings.restoreTitle')}
          body={t('settings.restoreBody')}
          confirmLabel={t('settings.restore')}
          danger
          onCancel={() => setConfirmReset(false)}
          onConfirm={() => void restoreDefaults()}
        />
      )}
    </div>
  )
}

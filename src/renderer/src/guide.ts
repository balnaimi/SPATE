import {
  BookOpen,
  FolderOpen,
  Gauge,
  Globe,
  Keyboard,
  ListChecks,
  Magnet,
  Plus,
  SlidersHorizontal,
  TriangleAlert
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

export interface GuideSection {
  id: string
  icon: LucideIcon
  titleKey: string
  leadKey: string
  stepKeys?: string[]
  bulletKeys?: string[]
  tipKey?: string
  shortcutList?: boolean
}

export const GUIDE_SECTIONS: GuideSection[] = [
  {
    id: 'start',
    icon: BookOpen,
    titleKey: 'guide.sections.start.title',
    leadKey: 'guide.sections.start.lead',
    stepKeys: [
      'guide.sections.start.steps.open',
      'guide.sections.start.steps.add',
      'guide.sections.start.steps.follow'
    ],
    tipKey: 'guide.sections.start.tip'
  },
  {
    id: 'add',
    icon: Plus,
    titleKey: 'guide.sections.add.title',
    leadKey: 'guide.sections.add.lead',
    bulletKeys: [
      'guide.sections.add.bullets.links',
      'guide.sections.add.bullets.files',
      'guide.sections.add.bullets.preflight',
      'guide.sections.add.bullets.advanced'
    ]
  },
  {
    id: 'torrents',
    icon: Magnet,
    titleKey: 'guide.sections.torrents.title',
    leadKey: 'guide.sections.torrents.lead',
    bulletKeys: [
      'guide.sections.torrents.bullets.select',
      'guide.sections.torrents.bullets.oneStep',
      'guide.sections.torrents.bullets.metadata',
      'guide.sections.torrents.bullets.seeding'
    ]
  },
  {
    id: 'manage',
    icon: ListChecks,
    titleKey: 'guide.sections.manage.title',
    leadKey: 'guide.sections.manage.lead',
    bulletKeys: [
      'guide.sections.manage.bullets.tabs',
      'guide.sections.manage.bullets.actions',
      'guide.sections.manage.bullets.order',
      'guide.sections.manage.bullets.remove',
      'guide.sections.manage.bullets.history'
    ]
  },
  {
    id: 'speed',
    icon: Gauge,
    titleKey: 'guide.sections.speed.title',
    leadKey: 'guide.sections.speed.lead',
    bulletKeys: [
      'guide.sections.speed.bullets.limits',
      'guide.sections.speed.bullets.schedule',
      'guide.sections.speed.bullets.seed',
      'guide.sections.speed.bullets.perDownload'
    ]
  },
  {
    id: 'performance',
    icon: SlidersHorizontal,
    titleKey: 'guide.sections.performance.title',
    leadKey: 'guide.sections.performance.lead',
    bulletKeys: [
      'guide.sections.performance.bullets.concurrent',
      'guide.sections.performance.bullets.segments',
      'guide.sections.performance.bullets.split',
      'guide.sections.performance.bullets.retries',
      'guide.sections.performance.bullets.result'
    ]
  },
  {
    id: 'folders',
    icon: FolderOpen,
    titleKey: 'guide.sections.folders.title',
    leadKey: 'guide.sections.folders.lead',
    bulletKeys: [
      'guide.sections.folders.bullets.destination',
      'guide.sections.folders.bullets.categories',
      'guide.sections.folders.bullets.watch',
      'guide.sections.folders.bullets.behavior',
      'guide.sections.folders.bullets.clipboard'
    ]
  },
  {
    id: 'network',
    icon: Globe,
    titleKey: 'guide.sections.network.title',
    leadKey: 'guide.sections.network.lead',
    bulletKeys: [
      'guide.sections.network.bullets.proxy',
      'guide.sections.network.bullets.proxyLimit',
      'guide.sections.network.bullets.identity',
      'guide.sections.network.bullets.privacy',
      'guide.sections.network.bullets.updates'
    ]
  },
  {
    id: 'fix',
    icon: TriangleAlert,
    titleKey: 'guide.sections.fix.title',
    leadKey: 'guide.sections.fix.lead',
    bulletKeys: [
      'guide.sections.fix.bullets.offline',
      'guide.sections.fix.bullets.exists',
      'guide.sections.fix.bullets.failed',
      'guide.sections.fix.bullets.torrent',
      'guide.sections.fix.bullets.watch',
      'guide.sections.fix.bullets.log'
    ]
  },
  {
    id: 'shortcuts',
    icon: Keyboard,
    titleKey: 'guide.sections.shortcuts.title',
    leadKey: 'guide.sections.shortcuts.lead',
    shortcutList: true
  }
]

export interface GuideShortcut {
  labelKey: string
  keys: string[]
}

export const GUIDE_SHORTCUTS: GuideShortcut[] = [
  { labelKey: 'shortcuts.newDownload', keys: ['Ctrl', 'N'] },
  { labelKey: 'shortcuts.search', keys: ['Ctrl', 'F'] },
  { labelKey: 'shortcuts.settings', keys: ['Ctrl', ','] },
  { labelKey: 'shortcuts.guide', keys: ['F1'] }
]

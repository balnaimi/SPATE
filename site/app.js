/* SPATE site: language, theme, copy buttons, and latest release links. */
;(function () {
  'use strict'

  var STORAGE_THEME = 'spate-site-theme'
  var STORAGE_LANG = 'spate-site-lang'
  var RELEASE_API = 'https://api.github.com/repos/balnaimi/SPATE/releases/latest'
  var RELEASE_PATH = '/balnaimi/SPATE/releases/'
  var THEME_ORDER = ['system', 'light', 'dark']

  var state = {
    theme: 'system',
    lang: 'en',
    dict: null,
    dicts: {}
  }
  var copyTimers = new WeakMap()
  var media = window.matchMedia('(prefers-color-scheme: dark)')

  function readStorage(key) {
    try {
      return localStorage.getItem(key)
    } catch {
      return null
    }
  }

  function writeStorage(key, value) {
    try {
      localStorage.setItem(key, value)
    } catch {
      /* storage is optional */
    }
  }

  function getPath(source, path) {
    if (!source || !path) return undefined
    var parts = String(path).split('.')
    var node = source
    for (var index = 0; index < parts.length; index++) {
      if (!node || typeof node !== 'object') return undefined
      node = node[parts[index]]
    }
    return typeof node === 'string' ? node : undefined
  }

  function dictionaryString(key) {
    return getPath(state.dict, key)
  }

  function readTheme() {
    var stored = readStorage(STORAGE_THEME)
    return THEME_ORDER.indexOf(stored) >= 0 ? stored : 'system'
  }

  function readLanguage() {
    return readStorage(STORAGE_LANG) === 'ar' ? 'ar' : 'en'
  }

  function loadDictionary(lang) {
    if (state.dicts[lang]) return Promise.resolve(state.dicts[lang])
    return fetch('./i18n/' + lang + '.json', { cache: 'no-cache' })
      .then(function (response) {
        if (!response.ok) throw new Error('Could not load translations')
        return response.json()
      })
      .then(function (dict) {
        state.dicts[lang] = dict
        return dict
      })
  }

  function applyI18n(dict) {
    var textNodes = document.querySelectorAll('[data-i18n]')
    for (var index = 0; index < textNodes.length; index++) {
      var node = textNodes[index]
      var text = getPath(dict, node.getAttribute('data-i18n'))
      if (text !== undefined) node.textContent = text
    }

    var ariaNodes = document.querySelectorAll('[data-i18n-aria-label]')
    for (var ariaIndex = 0; ariaIndex < ariaNodes.length; ariaIndex++) {
      var ariaNode = ariaNodes[ariaIndex]
      var ariaText = getPath(dict, ariaNode.getAttribute('data-i18n-aria-label'))
      if (ariaText !== undefined) ariaNode.setAttribute('aria-label', ariaText)
    }

    var titleNodes = document.querySelectorAll('[data-i18n-title]')
    for (var titleIndex = 0; titleIndex < titleNodes.length; titleIndex++) {
      var titleNode = titleNodes[titleIndex]
      var titleText = getPath(dict, titleNode.getAttribute('data-i18n-title'))
      if (titleText !== undefined) titleNode.setAttribute('title', titleText)
    }

    var altNodes = document.querySelectorAll('[data-i18n-alt]')
    for (var altIndex = 0; altIndex < altNodes.length; altIndex++) {
      var altNode = altNodes[altIndex]
      var altText = getPath(dict, altNode.getAttribute('data-i18n-alt'))
      if (altText !== undefined) altNode.setAttribute('alt', altText)
    }

    if (dict.meta) {
      if (dict.meta.title) document.title = dict.meta.title
      setMeta('name', 'description', dict.meta.description)
      setMeta('property', 'og:title', dict.meta.title)
      setMeta('property', 'og:description', dict.meta.description)
      setMeta('name', 'twitter:title', dict.meta.title)
      setMeta('name', 'twitter:description', dict.meta.description)
    }
  }

  function setMeta(attribute, key, value) {
    if (!value) return
    var node = document.querySelector('meta[' + attribute + '="' + key + '"]')
    if (node) node.setAttribute('content', value)
  }

  function updateThemeButton() {
    var button = document.getElementById('theme-toggle')
    if (!button || !state.dict || !state.dict.theme) return
    var label = state.dict.theme.switch + ': ' + (state.dict.theme[state.theme] || state.theme)
    button.setAttribute('aria-label', label)
    button.setAttribute('title', label)
  }

  function updateShots() {
    var dark = document.documentElement.classList.contains('dark')
    var images = document.querySelectorAll(
      'img[data-en-light], img[data-en-dark], img[data-ar-light], img[data-ar-dark]'
    )
    var suffix = dark ? 'Dark' : 'Light'
    for (var index = 0; index < images.length; index++) {
      var image = images[index]
      var source = image.dataset[state.lang + suffix]
      if (source && image.getAttribute('src') !== source) image.setAttribute('src', source)
    }
  }

  function applyTheme(persist) {
    var dark = state.theme === 'dark' || (state.theme === 'system' && media.matches)
    document.documentElement.classList.toggle('dark', dark)
    document.documentElement.dataset.theme = state.theme
    updateThemeButton()
    updateShots()
    if (persist) writeStorage(STORAGE_THEME, state.theme)
  }

  function cycleTheme() {
    var next = THEME_ORDER[(THEME_ORDER.indexOf(state.theme) + 1) % THEME_ORDER.length]
    state.theme = next
    applyTheme(true)
  }

  function applyLanguage(lang, dict) {
    state.lang = lang
    state.dict = dict
    document.documentElement.lang = lang
    document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr'
    applyI18n(dict)
    updateThemeButton()
    updateShots()
  }

  function setLanguage(lang, persist) {
    if (lang !== 'en' && lang !== 'ar') return Promise.resolve()
    return loadDictionary(lang).then(function (dict) {
      applyLanguage(lang, dict)
      if (persist) writeStorage(STORAGE_LANG, lang)
    })
  }

  function switchLanguage() {
    var button = document.getElementById('language-toggle')
    if (button) button.disabled = true
    var next = state.lang === 'en' ? 'ar' : 'en'
    setLanguage(next, true)
      .catch(function () {
        /* keep the current language if the locale file cannot be loaded */
      })
      .then(function () {
        if (button) button.disabled = false
      })
  }

  function isTrustedReleaseUrl(raw) {
    if (typeof raw !== 'string' || !raw) return false
    try {
      var url = new URL(raw)
      return (
        url.protocol === 'https:' &&
        url.hostname === 'github.com' &&
        url.pathname.indexOf(RELEASE_PATH) === 0
      )
    } catch {
      return false
    }
  }

  function setLinks(selector, href) {
    var links = document.querySelectorAll(selector)
    for (var index = 0; index < links.length; index++) links[index].setAttribute('href', href)
  }

  function loadLatestRelease() {
    return fetch(RELEASE_API, {
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      }
    })
      .then(function (response) {
        if (!response.ok) throw new Error('Release request failed')
        return response.json()
      })
      .then(function (release) {
        if (!release || typeof release !== 'object') return
        var tag = typeof release.tag_name === 'string' ? release.tag_name.replace(/^v/i, '') : ''
        var assets = Array.isArray(release.assets) ? release.assets : []
        var appImage = null
        for (var index = 0; index < assets.length; index++) {
          var asset = assets[index]
          if (
            asset &&
            typeof asset.name === 'string' &&
            /^spate-.*\.AppImage$/.test(asset.name) &&
            isTrustedReleaseUrl(asset.browser_download_url)
          ) {
            appImage = asset
            break
          }
        }

        if (tag) {
          var versionNodes = document.querySelectorAll('[data-release-version]')
          for (var versionIndex = 0; versionIndex < versionNodes.length; versionIndex++) {
            versionNodes[versionIndex].textContent = 'v' + tag
            versionNodes[versionIndex].hidden = false
          }
        }

        if (appImage) {
          setLinks('[data-release="appimage"]', appImage.browser_download_url)
          var checksum = null
          for (var checksumIndex = 0; checksumIndex < assets.length; checksumIndex++) {
            var candidate = assets[checksumIndex]
            if (
              candidate &&
              candidate.name === appImage.name + '.sha256' &&
              isTrustedReleaseUrl(candidate.browser_download_url)
            ) {
              checksum = candidate
              break
            }
          }
          if (checksum) {
            setLinks('[data-release="checksum"]', checksum.browser_download_url)
            var checksumLinks = document.querySelectorAll('[data-release="checksum"]')
            for (
              var checksumLinkIndex = 0;
              checksumLinkIndex < checksumLinks.length;
              checksumLinkIndex++
            ) {
              checksumLinks[checksumLinkIndex].hidden = false
            }
          }
        }

        if (isTrustedReleaseUrl(release.html_url)) {
          setLinks('[data-release="page"]', release.html_url)
        }
      })
      .catch(function () {
        /* static links already point at the releases page */
      })
  }

  function fallbackCopy(text) {
    var textarea = document.createElement('textarea')
    textarea.value = text
    textarea.setAttribute('readonly', '')
    textarea.style.position = 'fixed'
    textarea.style.opacity = '0'
    document.body.appendChild(textarea)
    textarea.select()
    var copied
    try {
      copied = document.execCommand('copy')
    } catch {
      copied = false
    }
    document.body.removeChild(textarea)
    return copied
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return true
        },
        function () {
          return fallbackCopy(text)
        }
      )
    }
    return Promise.resolve(fallbackCopy(text))
  }

  function markCopied(button) {
    var label = button.querySelector('[data-i18n]') || button
    var existing = copyTimers.get(button)
    if (existing) window.clearTimeout(existing)
    label.textContent = dictionaryString('common.copied') || 'Copied'
    button.classList.add('is-copied')
    copyTimers.set(
      button,
      window.setTimeout(function () {
        label.textContent = dictionaryString('common.copy') || 'Copy'
        button.classList.remove('is-copied')
      }, 1700)
    )
  }

  function bindCopyButtons() {
    var buttons = document.querySelectorAll('[data-copy]')
    for (var index = 0; index < buttons.length; index++) {
      buttons[index].addEventListener('click', function (event) {
        var button = event.currentTarget
        var target = document.querySelector(button.getAttribute('data-copy'))
        if (!target) return
        var text = (target.textContent || '').trim()
        if (!text) return
        copyText(text).then(function (copied) {
          if (copied) markCopied(button)
        })
      })
    }
  }

  function setNavOpen(open) {
    var nav = document.getElementById('site-nav')
    var toggle = document.getElementById('nav-toggle')
    if (!nav || !toggle) return
    nav.classList.toggle('is-open', open)
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false')
  }

  function bindNav() {
    var nav = document.getElementById('site-nav')
    var toggle = document.getElementById('nav-toggle')
    if (!nav || !toggle) return
    var narrow = window.matchMedia('(max-width: 1020px)')

    toggle.addEventListener('click', function () {
      setNavOpen(!nav.classList.contains('is-open'))
    })

    nav.addEventListener('click', function (event) {
      var target = event.target
      if (target && target.closest && target.closest('a')) setNavOpen(false)
    })

    document.addEventListener('keydown', function (event) {
      if (event.key === 'Escape' && nav.classList.contains('is-open')) {
        setNavOpen(false)
        toggle.focus()
      }
    })

    document.addEventListener('click', function (event) {
      if (!nav.classList.contains('is-open')) return
      var target = event.target
      if (target && (nav.contains(target) || toggle.contains(target))) return
      setNavOpen(false)
    })

    narrow.addEventListener('change', function () {
      if (!narrow.matches) setNavOpen(false)
    })
  }

  function bindControls() {
    var themeButton = document.getElementById('theme-toggle')
    if (themeButton) themeButton.addEventListener('click', cycleTheme)

    var languageButton = document.getElementById('language-toggle')
    if (languageButton) languageButton.addEventListener('click', switchLanguage)

    bindNav()

    media.addEventListener('change', function () {
      if (state.theme === 'system') applyTheme(false)
    })
  }

  function setYear() {
    var nodes = document.querySelectorAll('[data-year]')
    var year = String(new Date().getFullYear())
    for (var index = 0; index < nodes.length; index++) nodes[index].textContent = year
  }

  function init() {
    state.theme = readTheme()
    setYear()
    bindCopyButtons()
    bindControls()
    applyTheme(false)

    var initialLanguage = readLanguage()
    setLanguage(initialLanguage, false)
      .catch(function () {
        if (initialLanguage === 'ar') return setLanguage('en', false)
        return undefined
      })
      .then(function () {
        loadLatestRelease()
      })
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init)
  } else {
    init()
  }
})()

import { BRAND_CONFIG } from '../config/brand'

export type ThemeMode = 'light' | 'dark'

export function getStoredThemeMode(): ThemeMode {
  if (typeof window === 'undefined') return 'light'
  return window.localStorage.getItem(BRAND_CONFIG.storage.themeMode) === 'dark' ? 'dark' : 'light'
}

export function applyThemeMode(mode: ThemeMode): ThemeMode {
  if (typeof window !== 'undefined') {
    window.localStorage.setItem(BRAND_CONFIG.storage.themeMode, mode)
    const root = document.documentElement
    const body = document.body
    if (mode === 'dark') {
      root.classList.add('dark')
      root.setAttribute('data-theme', 'dark')
      body.style.backgroundColor = '#0a0a0a'
      body.style.color = '#f5f5f5'
    } else {
      root.classList.remove('dark')
      root.setAttribute('data-theme', 'light')
      body.style.backgroundColor = '#f9fafb'
      body.style.color = '#111827'
    }
    window.dispatchEvent(new CustomEvent('foodrush-theme-change', { detail: { mode } }))
  }
  return mode
}

export function getInitialLetter(name?: string | null, email?: string | null): string {
  const cleanName = (name || '').trim()
  if (cleanName) return cleanName[0].toUpperCase()
  const cleanEmail = (email || '').trim()
  if (cleanEmail) return cleanEmail[0].toUpperCase()
  return 'U'
}

export function getStoredAvatar(): string {
  if (typeof window === 'undefined') return ''
  return window.localStorage.getItem(BRAND_CONFIG.storage.avatarUrl) || ''
}

export function saveStoredAvatar(dataUrl: string) {
  if (typeof window === 'undefined') return
  if (dataUrl) {
    window.localStorage.setItem(BRAND_CONFIG.storage.avatarUrl, dataUrl)
  } else {
    window.localStorage.removeItem(BRAND_CONFIG.storage.avatarUrl)
  }
  window.dispatchEvent(new CustomEvent('foodrush-avatar-change', { detail: { avatar: dataUrl } }))
}

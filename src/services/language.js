import { useEffect, useState } from 'react'

export const SUPPORTED_LANGUAGES = ['fr', 'en']
export const LANGUAGE_OPTIONS = [
  { value: 'fr', label: 'Français' },
  { value: 'en', label: 'English' },
]

const STORAGE_KEY = 'kavelyo-language'

export function normalizeLanguage(value) {
  return SUPPORTED_LANGUAGES.includes(String(value || '').toLowerCase()) ? String(value).toLowerCase() : 'fr'
}

export function getStoredLanguage() {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (stored) return normalizeLanguage(stored)
  return normalizeLanguage(navigator.language?.split('-')[0])
}

export function applyLanguage(value) {
  const language = normalizeLanguage(value)
  localStorage.setItem(STORAGE_KEY, language)
  document.documentElement.lang = language
  window.dispatchEvent(new CustomEvent('kavelyo:language', { detail: language }))
  return language
}

export function useLanguage() {
  const [language, setLanguage] = useState(getStoredLanguage)
  useEffect(() => {
    document.documentElement.lang = language
    const update = event => setLanguage(normalizeLanguage(event.detail))
    window.addEventListener('kavelyo:language', update)
    return () => window.removeEventListener('kavelyo:language', update)
  }, [language])
  return [language, applyLanguage]
}

export const copy = (language, french, english) => language === 'en' ? english : french

export const localeFor = language => language === 'en' ? 'en-GB' : 'fr-FR'

const ENGLISH_VALUES = {
  'À faire': 'To do',
  'En cours': 'In progress',
  'En revue': 'In review',
  'Terminé': 'Done',
  'Terminée': 'Done',
  'Planifié': 'Planned',
  'Actif': 'Active',
  'Archivé': 'Archived',
  'Bloqué': 'Blocked',
  'En attente': 'Pending',
  'Non assigné': 'Unassigned',
  'Basse': 'Low',
  'Moyenne': 'Medium',
  'Haute': 'High',
  'Critique': 'Critical',
  'Hybride': 'Hybrid',
  'Prédictif': 'Predictive',
  'Tâche': 'Task',
  'Sous-tâche': 'Subtask',
}

export const displayValue = (language, value) => language === 'en' ? (ENGLISH_VALUES[value] || value) : value

'use client'
import { useState, useSyncExternalStore } from 'react'
import { Alert } from '../../_shared/_components/alert'
import { ChoiceGroup } from '../../_shared/_components/choice-group'
import { ThemePreview } from '../../_shared/_components/theme-preview'

const choices = (['System', 'Light', 'Dark'] as const).map((label) => ({
  label,
  value: label.toLowerCase(),
  preview: <ThemePreview theme={label} />,
}))

function subscribe(notify: () => void): () => void {
  window.addEventListener('appearance', notify)
  return () => window.removeEventListener('appearance', notify)
}

export function Appearance() {
  const theme = useSyncExternalStore(
    subscribe,
    () => document.documentElement.dataset.theme,
    () => 'system',
  )
  const [failed, setFailed] = useState(false)

  const select = (value: string): void => {
    document.documentElement.dataset.theme = value
    window.dispatchEvent(new Event('appearance'))
    try {
      localStorage.setItem('appearance', value)
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }

  return (
    <ChoiceGroup
      title="Appearance"
      name="appearance"
      description="System follows the theme on this device."
      options={choices}
      value={theme}
      onChange={select}
    >
      {failed && <Alert>Could not save this choice on your device.</Alert>}
    </ChoiceGroup>
  )
}

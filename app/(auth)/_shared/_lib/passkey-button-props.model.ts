export type PasskeyButtonProps = {
  destination?: '/' | '/settings'
  label: string
  failure: string
  ceremony: () => Promise<boolean>
}

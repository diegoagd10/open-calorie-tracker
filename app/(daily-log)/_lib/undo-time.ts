export const UNDO_MS = 5000

export const undoTime = (undoUntil: number): number =>
  Math.min(Math.max(undoUntil - Date.now(), 0), UNDO_MS)

// Tracks whether the user's last input was a keyboard or a pointer (mouse/touch).
// Questions only move focus to their first option after keyboard input; on touch, a focused
// option looks pre-chosen (critique F3).
let lastInput: 'keyboard' | 'pointer' = 'pointer'

if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (!e.metaKey && !e.ctrlKey && !e.altKey) lastInput = 'keyboard'
    else if (e.key === 'Enter') lastInput = 'keyboard' // Cmd/Ctrl+Enter submit
  }, true)
  window.addEventListener('pointerdown', () => (lastInput = 'pointer'), true)
}

export const usedKeyboardLast = () => lastInput === 'keyboard'

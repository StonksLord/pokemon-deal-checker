// Auto-growing composer used by the empty-state listing box and the bottom dock.
import { useLayoutEffect, useRef, type FormEvent, type KeyboardEvent } from 'react'
import { SwapIcon } from './icons'

export interface ComposerProps {
  id: string
  label: string
  value: string
  onChange: (v: string) => void
  onSubmit: (v: string) => void
  placeholder: string
  submitLabel: string
  disabled?: boolean
  /** multiline: Enter = new line, Cmd/Ctrl+Enter = submit. single line: Enter submits. */
  multiline?: boolean
  variant: 'hero' | 'dock'
  minLength?: number
  maxLength?: number
  maxHeight?: number
}

export function Composer({
  id,
  label,
  value,
  onChange,
  onSubmit,
  placeholder,
  submitLabel,
  disabled = false,
  multiline = true,
  variant,
  minLength = 1,
  maxLength = 4000,
  maxHeight = variant === 'hero' ? 320 : 168,
}: ComposerProps) {
  const ref = useRef<HTMLTextAreaElement>(null)
  const canSend = !disabled && value.trim().length >= minLength

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, maxHeight)}px`
  }, [value, maxHeight])

  function submit(e?: FormEvent) {
    e?.preventDefault()
    if (canSend) onSubmit(value.trim())
  }

  function onKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    if (!multiline && !e.shiftKey) {
      e.preventDefault()
      submit()
    } else if (e.metaKey || e.ctrlKey) {
      e.preventDefault()
      submit()
    }
  }

  return (
    <form className={`dc-composer dc-composer--${variant}`} onSubmit={submit} data-disabled={disabled || undefined}>
      <label htmlFor={id} className="dc-sr">
        {label}
      </label>
      <textarea
        ref={ref}
        id={id}
        className="dc-composer-input code"
        rows={variant === 'hero' ? 3 : 1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        maxLength={maxLength}
        enterKeyHint={multiline ? 'enter' : 'send'}
        autoComplete="off"
        spellCheck={false}
      />
      {variant === 'hero' ? (
        <div className="dc-composer-bar">
          <span className="dc-composer-hint" aria-hidden="true">
            <kbd>⌘</kbd> <kbd>Enter</kbd> to check
          </span>
          <button type="submit" className="dc-btn dc-btn--primary" disabled={!canSend}>
            {submitLabel}
          </button>
        </div>
      ) : (
        <button type="submit" className="dc-send" disabled={!canSend} aria-label={disabled ? 'Checking…' : submitLabel}>
          <SwapIcon name={disabled ? 'loader' : 'arrowUp'} size={18} />
        </button>
      )}
    </form>
  )
}

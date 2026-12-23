// The active question: a plain list of options (arrow keys + number keys), or a grid of card images.
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import type { PendingQuestion, QuestionOption } from '../../api/types'
import { Icon, SwapIcon } from './icons'
import { usedKeyboardLast } from './modality'

function isTyping(el: Element | null) {
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || (el as HTMLElement).isContentEditable)
}

function CardOption({ o, n, chosen, disabled, onPick }: {
  o: QuestionOption; n: number; chosen: boolean; disabled: boolean; onPick: () => void
}) {
  // "Charizard ex · 151 #006": name on one line, set and number beneath, so neither wraps.
  const [name, ...rest] = o.label.split(' · ')
  const detail = rest.join(' · ')
  return (
    <button
      type="button"
      className="dc-cardopt"
      data-chosen={chosen || undefined}
      disabled={disabled}
      onClick={onPick}
      aria-label={o.label}
    >
      <span className="dc-cardopt-frame">
        {o.image_url ? (
          <img src={o.image_url} alt="" loading="lazy" decoding="async" draggable={false} />
        ) : (
          <span className="dc-cardopt-empty" aria-hidden="true">
            <span>No image yet</span>
          </span>
        )}
        {chosen && (
          <span className="dc-cardopt-tick" aria-hidden="true">
            <Icon name="check" size={14} />
          </span>
        )}
      </span>
      <span className="dc-cardopt-label">
        <span className="dc-cardopt-name">
          {/* F19: the same number-key hint as the plain options (keys 1-9 work here too) */}
          {n <= 9 && (
            <kbd className="dc-option-key dc-cardopt-key" aria-hidden="true">
              {n}
            </kbd>
          )}
          {name}
        </span>
        {detail && <span className="dc-cardopt-detail code">{detail}</span>}
      </span>
    </button>
  )
}

export function QuestionBlock({
  q,
  busy,
  onAnswer,
}: {
  q: PendingQuestion
  busy: boolean
  onAnswer: (value: string) => void
}) {
  const [picked, setPicked] = useState<string | null>(null)
  // Hick's law: fewest choices first. Condition shows NM, LP and Not sure; the card grid shows 6.
  const [showAll, setShowAll] = useState(false)
  const [seen, setSeen] = useState(q)
  if (seen !== q) {
    setSeen(q)
    setPicked(null)
    setShowAll(false)
  }
  const PRIMARY_CONDITIONS = ['NM', 'LP', 'unknown']
  const collapsible =
    q.field === 'condition' ? q.options.some((o) => !PRIMARY_CONDITIONS.includes(o.value)) : q.options.length > 6
  const visible = showAll || !collapsible
    ? q.options
    : q.field === 'condition'
      ? q.options.filter((o) => PRIMARY_CONDITIONS.includes(o.value))
      : q.options.slice(0, 6)
  const hiddenCount = q.options.length - visible.length
  // Only show the picked option while its answer is being sent; after an error it is tappable again.
  const chosen = busy ? picked : null
  const groupRef = useRef<HTMLDivElement>(null)
  const hasImages = q.options.some((o) => o.image_url !== undefined)
  const locked = busy

  function pick(value: string) {
    if (locked) return
    // start downloading the chosen card's art now, so the result's card is ready when it lands (F1)
    const url = q.options.find((o) => o.value === value)?.image_url
    if (url) new Image().src = url
    setPicked(value)
    onAnswer(value)
  }

  // Focus the first option when a new question arrives, but only for keyboard users: on touch a
  // focused option looks already chosen (F3). Never while the user is typing.
  useEffect(() => {
    if (!usedKeyboardLast() || isTyping(document.activeElement)) return
    groupRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })
  }, [q])

  // Number keys 1–9 pick an option.
  useEffect(() => {
    function onKey(e: globalThis.KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey || isTyping(document.activeElement)) return
      const n = Number(e.key)
      if (Number.isInteger(n) && n >= 1 && n <= q.options.length) {
        e.preventDefault()
        groupRef.current?.querySelectorAll<HTMLButtonElement>('button')[n - 1]?.click()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [q])

  function onArrows(e: KeyboardEvent<HTMLDivElement>) {
    const keys = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(e.key)) return
    const buttons = Array.from(groupRef.current?.querySelectorAll<HTMLButtonElement>('button') ?? [])
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (i < 0) return
    e.preventDefault()
    const last = buttons.length - 1
    const next =
      e.key === 'Home' ? 0 : e.key === 'End' ? last : e.key === 'ArrowRight' || e.key === 'ArrowDown' ? (i === last ? 0 : i + 1) : i === 0 ? last : i - 1
    buttons[next]?.focus()
  }

  return (
    <div className="dc-question" aria-busy={locked || undefined}>
      {q.options.length > 0 && (
        <div
          ref={groupRef}
          role="group"
          aria-label={q.question}
          className={hasImages ? 'dc-cardgrid' : 'dc-options'}
          data-count={q.options.length}
          onKeyDown={onArrows}
        >
          {visible.map((o, i) =>
            hasImages ? (
              <CardOption key={o.value} o={o} n={i + 1} chosen={chosen === o.value} disabled={locked} onPick={() => pick(o.value)} />
            ) : (
              <button
                key={o.value}
                type="button"
                className="dc-option"
                data-chosen={chosen === o.value || undefined}
                disabled={locked}
                onClick={() => pick(o.value)}
              >
                {q.options.length <= 9 && (
                  <kbd className="dc-option-key" aria-hidden="true">
                    {i + 1}
                  </kbd>
                )}
                <span className="dc-option-label">{o.label}</span>
                <span className="dc-option-mark" aria-hidden="true">
                  <SwapIcon name={chosen === o.value ? 'check' : 'arrowRight'} size={16} />
                </span>
              </button>
            ),
          )}
        </div>
      )}
      {hiddenCount > 0 && (
        <button type="button" className="dc-showmore" onClick={() => setShowAll(true)} disabled={locked}>
          {q.field === 'condition' ? 'More conditions' : `Show all ${q.options.length} cards`}
        </button>
      )}
      {q.allow_text && (
        <p className="dc-question-hint">
          {hasImages
            ? "Not listed? Type the code at the bottom of the card below."
            : q.options.length > 0
              ? 'Or type your own answer below.'
              : 'Type your answer below.'}
        </p>
      )}
    </div>
  )
}

// Decision 28 (on trial): graded checks show as small slabs in History and on the shelves. A still,
// simplified case: clear edge, grey insert, a PSA label strip with the grade, the card in its window.
import type { CSSProperties, ReactNode } from 'react'
import { CARD_BOX, LABEL_BOX, SLAB_ASPECT } from './slabGeometry'
import './slabThumb.css'

const box = (b: { left: number; top: number; width: number; height: number }): CSSProperties => ({
  left: `${b.left}%`, top: `${b.top}%`, width: `${b.width}%`, height: `${b.height}%`,
})

/** Props for the thumbnail's frame, so it takes the slab's shape. */
export const slabFrame = (slab: boolean) =>
  slab ? { 'data-slab': '', style: { '--slab-aspect': SLAB_ASPECT } as CSSProperties } : {}

export function SlabThumb({ company, grade, children }: { company: string; grade: string | null; children: ReactNode }) {
  return (
    <span className="dc-slab" data-company={company}>
      <span className="dc-slab-insert" />
      {company === 'PSA' && (
        <span className="dc-slab-label" style={box(LABEL_BOX)}>
          <span className="dc-slab-lines" />
          {grade && <span className="dc-slab-grade tabular">{grade}</span>}
        </span>
      )}
      <span className="dc-slab-card" style={box(CARD_BOX)}>
        {children}
      </span>
    </span>
  )
}

/** Wrap a thumbnail in a slab when the check was graded (decision 28, on trial). */
export function withSlab(card: { grading_company?: string | null; grade?: string | null }, children: ReactNode) {
  return card.grading_company ? (
    <SlabThumb company={card.grading_company} grade={card.grade ?? null}>
      {children}
    </SlabThumb>
  ) : (
    children
  )
}

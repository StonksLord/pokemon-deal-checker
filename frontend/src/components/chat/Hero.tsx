// Empty state: like the first page of a price guide. A heading, the listing box, a few example rows.
import { useState, type ReactNode } from "react";
import { canReadClipboard, readClipboard } from "../../platform/clipboard";
import { expandFrom } from "./expand";
import { usedKeyboardLast } from "./modality";
import type { CheckSummary } from "../../api/types";
import { Composer } from "./Composer";
import { Icon, VERDICT_ICON, VERDICT_TONE } from "./icons";
import { slabFrame, withSlab } from '../stage/SlabThumb'

/** The cards from recent checks: the collection is the point, so the first screen shows cards (F24). */
/** One tile per card: the newest check of each printing (history is newest first). */
function latestPerCard(checks: CheckSummary[]): CheckSummary[] {
  const seen = new Set<string>();
  return checks.filter((c) => {
    if (!c.card) return false;
    const key = [c.card.name, c.card.set_name, c.card.number].join("|");
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

const WORTH_BUYING = new Set(['good_deal', 'fair'])

type ShelfProps = { checks: CheckSummary[]; onOpen: (id: number) => void; busy: boolean }

/** Home (decision 27): the deals worth acting on (good deal / fair), newest first. */
export function GoodDealsShelf({ checks, onOpen, busy }: ShelfProps) {
  const good = latestPerCard(checks).filter((c) => WORTH_BUYING.has(c.card!.verdict_code)).slice(0, 6)
  return <CardShelf id="dc-good-title" title="Good deals" checks={good} onOpen={onOpen} busy={busy} />
}

/** History (decision 27): the latest cards checked, whatever the verdict. */
export function RecentShelf({ checks, onOpen, busy }: ShelfProps) {
  return <CardShelf id="dc-recent-title" title="Recent" checks={latestPerCard(checks).slice(0, 6)} onOpen={onOpen} busy={busy} />
}

function CardShelf({
  id,
  title,
  checks,
  onOpen,
  busy,
}: {
  id: string;
  title: string;
  checks: CheckSummary[];
  onOpen: (id: number) => void;
  busy: boolean;
}) {
  const priced = checks;
  if (priced.length === 0) return null;
  return (
    <section className="dc-recent" aria-labelledby={id}>
      <h2 id={id} className="dc-caps">
        {title}
      </h2>
      <ul className="dc-recent-grid">
        {priced.map((c) => {
          const card = c.card!;
          const where = [card.set_name, card.number && `#${card.number}`]
            .filter(Boolean)
            .join(" ");
          return (
            <li key={c.id}>
              <button
                type="button"
                className="dc-recent-card"
                onClick={(e) => {
                  expandFrom(
                    e.currentTarget.querySelector<HTMLElement>(
                      ".dc-recent-frame",
                    ),
                  );
                  onOpen(c.id);
                }}
                disabled={busy}
                aria-label={`${card.name}${where ? `, ${where}` : ""}: ${c.verdict ?? "checked"}. Open this check.`}
              >
                <span className="dc-recent-frame" {...slabFrame(!!card.grading_company)}>
                  {withSlab(
                    card,
                    card.image_url ? (
                      <img
                        src={card.image_url}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        draggable={false}
                      />
                    ) : (
                      <span className="dc-recent-empty" aria-hidden="true">
                        {card.name}
                      </span>
                    ),
                  )}
                </span>
                {c.verdict && (
                  <span
                    className={`dc-recent-verdict dc-tone-${VERDICT_TONE[card.verdict_code]}`}
                  >
                    <Icon name={VERDICT_ICON[card.verdict_code]} size={14} />
                    <span>{c.verdict.split(":")[0]}</span>
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export const EXAMPLES = [
  "zard ex 151 NM RM130 nego",
  "PSA 10 greninja SIR CRI 116/086 $1500",
  "Mega Charizard X ex 125 Phantasmal Flames RM2700",
];

export function Hero({
  draft,
  setDraft,
  onSubmit,
  busy,
  alert,
  recent = [],
  onOpenCheck,
}: {
  draft: string;
  setDraft: (v: string) => void;
  onSubmit: (v: string) => void;
  busy: boolean;
  alert: ReactNode;
  recent?: CheckSummary[];
  onOpenCheck?: (id: number) => void;
}) {
  const [pasteNote, setPasteNote] = useState<string | null>(null);

  // Fill the box. Only move focus for keyboard users: on a phone, focusing would pop the keyboard
  // over the Check deal button (F17).
  function fill(example: string) {
    setDraft(example);
    if (!usedKeyboardLast()) return;
    requestAnimationFrame(() => {
      const el = document.getElementById(
        "dc-listing",
      ) as HTMLTextAreaElement | null;
      el?.focus();
      el?.setSelectionRange(example.length, example.length);
    });
  }

  // One tap instead of long-press, Paste (F23). The browser may ask for permission or refuse.
  async function paste() {
    const text = await readClipboard();
    if (text && text.trim()) {
      setDraft(text.trim());
      setPasteNote(null);
    } else {
      setPasteNote(
        "Couldn't read the clipboard. Long-press the box and choose Paste instead.",
      );
    }
  }

  return (
    <section className="dc-hero" aria-labelledby="dc-hero-title">
      <h1 id="dc-hero-title" className="dc-hero-title">
        Check a deal
      </h1>
      <p className="dc-hero-sub">
        Paste the listing as it was posted. Slang, set codes and prices are
        fine.
      </p>

      <Composer
        id="dc-listing"
        label="Listing text"
        value={draft}
        onChange={setDraft}
        onSubmit={onSubmit}
        placeholder="e.g. mega greninja ex SIR CRI 116/086 RM385 + 15 postage"
        submitLabel="Check deal"
        disabled={busy}
        minLength={2}
        variant="hero"
      />

      {canReadClipboard() && (
        <div className="dc-paste-row">
          <button
            type="button"
            // F20: on a phone with an empty box, pasting is the next step, so it's the primary button
            className={`dc-btn ${draft.trim() ? 'dc-btn--quiet' : 'dc-btn--primary'} dc-paste`}
            onClick={() => void paste()}
            disabled={busy}
          >
            <Icon name="clipboard" size={16} />
            <span>Paste listing</span>
          </button>
          {pasteNote && <span className="dc-paste-note">{pasteNote}</span>}
        </div>
      )}

      {alert}

      {onOpenCheck && (
        <GoodDealsShelf checks={recent} onOpen={onOpenCheck} busy={busy} />
      )}

      {/* F31: examples teach the first few checks; after that the shelves are the better start */}
      {recent.length < 3 && (
        <section className="dc-examples" aria-labelledby="dc-examples-title">
          <h2 id="dc-examples-title" className="dc-caps">
            Examples
          </h2>
          <ul role="group" aria-label="Example listings">
            {EXAMPLES.map((ex) => (
              <li key={ex}>
                <button
                  type="button"
                  className="dc-example"
                  onClick={() => fill(ex)}
                  disabled={busy}
                  aria-label={`Use example: ${ex}`}
                >
                  <span className="dc-example-text code" data-user-text>
                    {ex}
                  </span>
                  <Icon name="fill" size={16} />
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}

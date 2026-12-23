// The conversation as a "case file": the quoted listing, then a plain list of questions, answers and
// the verdict. Not chat bubbles.
import { useEffect, useRef, useState, type ReactNode } from "react";
import type {
  ChatMessage,
  ChatResult,
  DealCheck,
  PendingQuestion,
} from "../../api/types";
import { Icon, SwapIcon } from "./icons";
import { QuestionBlock } from "./QuestionBlock";
import { shortDate, statusMeta } from './HistoryList';

type Step =
  | {
      kind: "qa";
      id: number;
      question: string;
      answer: string | null;
      field: string | null;
    }
  | {
      kind: "active";
      id: number | string;
      question: string;
      pending: PendingQuestion;
    }
  | { kind: "note"; id: number; text: string }
  | { kind: "error"; id: number; text: string }
  | { kind: "answer"; id: number; text: string }
  | { kind: "result"; id: number; result: ChatResult };

export function buildSteps(
  messages: ChatMessage[],
  pending: PendingQuestion | null,
): { listing: string | null; steps: Step[] } {
  const first = messages[0];
  const listing = first && first.role === "user" ? first.text : null;
  const rest = listing !== null ? messages.slice(1) : messages;
  const steps: Step[] = [];
  let activePlaced = false;
  for (let i = 0; i < rest.length; i++) {
    const m = rest[i];
    const next = rest[i + 1];
    if (m.role === "user") {
      steps.push({ kind: "answer", id: m.id, text: m.text });
    } else if (m.kind === "question") {
      if (next && next.role === "user") {
        const field =
          m.payload && "field" in m.payload ? m.payload.field : null;
        steps.push({
          kind: "qa",
          id: m.id,
          question: m.text,
          answer: next.text,
          field,
        });
        i++;
      } else if (!next && pending) {
        steps.push({
          kind: "active",
          id: m.id,
          question: pending.question,
          pending,
        });
        activePlaced = true;
      } else {
        steps.push({
          kind: "qa",
          id: m.id,
          question: m.text,
          answer: null,
          field: null,
        });
      }
    } else if (m.kind === "result" && m.payload && "verdict" in m.payload) {
      steps.push({ kind: "result", id: m.id, result: m.payload });
    } else if (m.kind === "error") {
      steps.push({ kind: "error", id: m.id, text: m.text });
    } else {
      steps.push({ kind: "note", id: m.id, text: m.text });
    }
  }
  if (pending && !activePlaced)
    steps.push({
      kind: "active",
      id: "pending",
      question: pending.question,
      pending,
    });
  return { listing, steps };
}

export function BusyRow({ onStop }: { onStop?: () => void }) {
  // Honest progress: the server doesn't report steps, so show elapsed time rather than invented stages (F5).
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setSecs((s) => s + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <li className="dc-row dc-row--busy">
      <div role="status" className="dc-busy">
        <p className="dc-busy-label">
          <span>Checking the listing…</span>
          {secs >= 2 && <span className="dc-busy-time tabular">{secs}s</span>}
          {onStop && (
            <button type="button" className="dc-linkbtn" onClick={onStop}>
              Stop
            </button>
          )}
        </p>
        <span className="dc-progress" aria-hidden="true">
          <i />
        </span>
      </div>
    </li>
  );
}

export function ListingCard({
  text,
  provisional,
}: {
  text: string;
  provisional?: boolean;
}) {
  return (
    <figure className="dc-listing" data-provisional={provisional || undefined}>
      <figcaption className="dc-caps">Listing</figcaption>
      <blockquote className="dc-listing-text code" data-user-text>
        <p>{text}</p>
      </blockquote>
    </figure>
  );
}

export function CaseFile({
  check,
  startingText,
  busy,
  onAnswer,
  alert,
  onChangeAnswer,
  onStop,
}: {
  check: DealCheck | null;
  startingText: string | null;
  busy: boolean;
  onAnswer: (value: string) => void;
  alert: ReactNode;
  onChangeAnswer?: (field: string) => void;
  onStop?: () => void;
}) {
  // Pulse to confirm: answer chips that appear while you're working through this check pulse once.
  // Reopening a check from history mounts them all at once, so nothing pulses then.
  const prevCheckId = useRef<number | null>(null);
  const growing = check !== null && prevCheckId.current === check.id;
  useEffect(() => {
    prevCheckId.current = check?.id ?? null;
  });

  // A new check is being started: show its listing straight away, before the backend answers.
  const provisional = startingText !== null;
  const { listing, steps } = provisional
    ? { listing: startingText, steps: [] as Step[] }
    : check
      ? buildSteps(check.messages, check.pending)
      : { listing: null, steps: [] as Step[] };
  const verdict = steps.findLast((s) => s.kind === "result");
  const meta = busy
    ? ({ label: "Checking…", icon: "dot", tone: "muted" } as const)
    : !provisional && check
      ? statusMeta(
          check.status,
          verdict?.kind === "result" ? verdict.result.verdict.label : null,
        )
      : null;

  const done = verdict?.kind === "result";
  return (
    <article className="dc-case" aria-label="Deal check">
      <header className="dc-case-head">
        {/* F10: once a result is showing, its name and verdict live in the result; the case column
            just records how it got there (the title stays for screen readers as the page heading) */}
        <h1 className={done ? "dc-sr" : "dc-case-title"}>
          {check && !provisional
            ? check.title
            : provisional
              ? "Reading the listing"
              : "Opening…"}
        </h1>
        {done && check ? (
          <p className="dc-status">
            <span className="dc-caps">How it was read</span>
            <time
              className="dc-status-time tabular"
              dateTime={check.created_at}
            >
              {shortDate(check.created_at)}
            </time>
          </p>
        ) : (
          meta && (
            <p className="dc-status">
              <span className={`dc-status-verdict dc-tone-${meta.tone}`}>
                <SwapIcon name={meta.icon} size={16} />
                <span>{meta.label}</span>
              </span>
              {!provisional && check && (
                <time
                  className="dc-status-time tabular"
                  dateTime={check.created_at}
                >
                  {shortDate(check.created_at)}
                </time>
              )}
            </p>
          )
        )}
      </header>

      {listing !== null && (
        <ListingCard text={listing} provisional={provisional} />
      )}

      <ol className="dc-timeline" aria-live="polite">
        {steps.map((s) => {
          switch (s.kind) {
            case "qa":
              return (
                <li key={s.id} className="dc-row">
                  <p className="dc-prompt">{s.question}</p>
                  {s.answer && (
                    <p
                      className="dc-answer"
                      data-confirm={growing || undefined}
                    >
                      <span className="dc-sr">Your answer: </span>
                      {s.answer}
                      {s.field && onChangeAnswer && !busy && (
                        <button
                          type="button"
                          className="dc-linkbtn"
                          onClick={() => onChangeAnswer(s.field!)}
                          aria-label={`Change your answer to: ${s.question}`}
                        >
                          Change
                        </button>
                      )}
                    </p>
                  )}
                </li>
              );
            case "answer":
              return (
                <li key={s.id} className="dc-row">
                  <p className="dc-answer">
                    <span className="dc-sr">You: </span>
                    {s.text}
                  </p>
                </li>
              );
            case "active":
              return (
                <li key={s.id} className="dc-row dc-row--active">
                  <h2 className="dc-ask">{s.question}</h2>
                  <QuestionBlock
                    q={s.pending}
                    busy={busy}
                    onAnswer={onAnswer}
                  />
                </li>
              );
            case "note":
              return (
                <li key={s.id} className="dc-row">
                  <p className="dc-note">{s.text}</p>
                </li>
              );
            case "error":
              return (
                <li key={s.id} className="dc-row">
                  <p className="dc-note dc-tone-overpriced dc-with-icon">
                    <Icon name="alertOctagon" size={16} />
                    <span>{s.text}</span>
                  </p>
                </li>
              );
            case "result":
              // The result card below/beside carries the verdict; repeating it here was noise (F11).
              return null;
          }
        })}
        {busy && <BusyRow onStop={onStop} />}
      </ol>
      {alert}
    </article>
  );
}

// Stage 3 chat (SPEC §10): container. Fetches and holds state; components/chat/ChatView renders it.
// Decision 27: it also owns the pages. `/` (Check), `/history`, `/checks/:id`; the address follows the
// check on screen, and back/forward load the check they point at.
import { useCallback, useEffect, useRef, useState } from "react";
import { HistoryPage } from "../components/history/HistoryPage";
import { AppShell } from "../nav/AppShell";
import { checkPath, navigate, parseRoute, usePath } from "../nav/route";
import {
  ApiError,
  StoppedError,
  answerCheck,
  changeAnswer,
  explainCheck,
  getCheck,
  listChecks,
  startCheck,
} from "../api/client";
import { applyWithExpand } from "../components/chat/expand";
import type { CheckList, DealCheck } from "../api/types";
import { ChatView } from "../components/chat/ChatView";
import { preloadCardStage } from "../components/stage/CardStage";

export function Chat() {
  const [check, setCheck] = useState<DealCheck | null>(null);
  const [history, setHistory] = useState<CheckList | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lastAction, setLastAction] = useState<
    ((s?: AbortSignal) => Promise<DealCheck>) | null
  >(null);
  const [notice, setNotice] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const route = parseRoute(usePath());
  const checkRef = useRef(check);
  checkRef.current = check;

  const refreshHistory = useCallback(async () => {
    try {
      setHistory(await listChecks());
    } catch {
      /* history is optional; the main error box covers real failures */
    }
  }, []);

  useEffect(() => {
    void refreshHistory();
  }, [refreshHistory]);

  async function run(fn: (s?: AbortSignal) => Promise<DealCheck>) {
    setLastAction(() => fn);
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await fn(ctrl.signal);
      // a tapped card grows into the result (if one was tapped); the page and its address change together
      applyWithExpand(() => {
        setCheck(next);
        navigate(checkPath(next.id));
      });
      void refreshHistory();
      void fillExplanation(next);
    } catch (e) {
      if (e instanceof StoppedError) {
        // The server may still finish this step; it will show up in History (F10).
        setNotice(
          "Stopped. If the check was already under way it may still finish and appear in History.",
        );
        void refreshHistory();
      } else {
        setError(e instanceof ApiError ? e.message : "Something went wrong.");
      }
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  }

  // Numbers first, words second (Doherty threshold): fetch the AI explanation after the result is up.
  async function fillExplanation(c: DealCheck) {
    const last = c.messages[c.messages.length - 1];
    const pending =
      last?.kind === "result" &&
      last.payload &&
      "explanation" in last.payload &&
      last.payload.explanation.pending;
    if (!pending) return;
    try {
      const filled = await explainCheck(c.id);
      setCheck((cur) => (cur && cur.id === filled.id ? filled : cur));
    } catch {
      /* the result already has a sensible checklist; the summary just stays as a note */
    }
  }

  // The address decides the page: `/` is a fresh check, `/checks/:id` loads that check if it isn't the one
  // on screen (a link, a refresh, back/forward). Opening from a list fetches first, so it never loads twice.
  const routeKey = route.name === "checkId" ? `id:${route.id}` : route.name;
  useEffect(() => {
    if (route.name === "check" && checkRef.current) {
      abortRef.current?.abort();
      setCheck(null);
      setError(null);
      setNotice(null);
    }
    if (
      route.name === "checkId" &&
      checkRef.current?.id !== route.id &&
      !abortRef.current
    ) {
      const id = route.id;
      void run(() => getCheck(id));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [routeKey]);

  if (route.name === "history") {
    return (
      <AppShell active="history">
        <HistoryPage
          history={history}
          busy={busy}
          error={error}
          onOpenCheck={(id) => void run(() => getCheck(id))}
        />
      </AppShell>
    );
  }

  return (
    <AppShell active={route.name === "check" ? "check" : null}>
      <ChatView
        check={check}
        history={history}
        busy={busy}
        error={error}
        onStart={(text) => {
          if (text.trim().length >= 2) {
            preloadCardStage(); // fetch the 3D card code while the AI reads the listing
            void run((s) => startCheck(text.trim(), s));
          }
        }}
        onAnswer={(value) => {
          if (check) void run((s) => answerCheck(check.id, value, s));
        }}
        onOpenCheck={(id) => void run(() => getCheck(id))}
        onRetry={lastAction ? () => void run(lastAction) : undefined}
        onChangeAnswer={(field) => {
          if (check) void run((s) => changeAnswer(check.id, field, s));
        }}
        onStop={() => abortRef.current?.abort()}
        notice={notice}
      />
    </AppShell>
  );
}

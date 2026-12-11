import { useEffect, useRef, useState } from "react";
import { bridge } from "../../bridge";
import type {
  AssessmentRequest,
  ModelAssessment,
} from "../../core/effort-review/task-assessment";
import { uid } from "../../core/model";
import { errorText } from "../workspace/browser-actions";

interface Attempt {
  key: string;
  result?: ModelAssessment;
  error?: string;
}

export function useModelAssessment(key: (() => string) | undefined) {
  const [attempt, setAttempt] = useState<Attempt>();
  const [running, setRunning] = useState(false);
  const active = useRef<{ id: string; key: string; cancelled: boolean }>(null);
  const current = attempt || running ? key?.() : undefined;
  function cancel(report = true) {
    const request = active.current;
    if (!request || request.cancelled) return;
    request.cancelled = true;
    if (report)
      setAttempt({ key: request.key, error: "Assessment cancelled." });
    void bridge.cancel(request.id).catch(() => {});
  }
  useEffect(() => {
    if (active.current && active.current.key !== current) cancel(false);
    if (attempt && attempt.key !== current) setAttempt(undefined);
  }, [current, attempt]);
  useEffect(() => () => cancel(false), []);

  async function start(
    request: Omit<AssessmentRequest, "id">,
    draftKey: string,
  ) {
    if (!bridge.assessTask || active.current) return;
    const run = { id: uid(), key: draftKey, cancelled: false };
    active.current = run;
    setAttempt(undefined);
    setRunning(true);
    try {
      const result = await bridge.assessTask({ ...request, id: run.id });
      if (!run.cancelled) setAttempt({ key: draftKey, result });
    } catch (error) {
      if (!run.cancelled)
        setAttempt({ key: draftKey, error: errorText(error) });
    } finally {
      active.current = null;
      setRunning(false);
    }
  }
  return {
    available: Boolean(bridge.assessTask),
    running,
    attempt: attempt?.key === current ? attempt : undefined,
    start,
    cancel,
    reset: () => {
      cancel(false);
      setAttempt(undefined);
    },
  };
}

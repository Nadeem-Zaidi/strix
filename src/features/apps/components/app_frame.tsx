import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { AppCode } from "@/features/apps/api/apps_api";
import { buildAppHtml } from "@/features/apps/lib/app_html";
import { runToEnd, type StartRun } from "@/features/apps/lib/app_runner";

export type AppError = { message: string; line: number | null };

type FromApp =
  | { type: "run"; id: number; input: unknown }
  | { type: "error"; message: string; line: number | null };

// Runs an app's page isolated from the web app (no allow-same-origin: never
// add it) and answers its owl.run() calls. `html` comes from buildAppHtml.
const Frame = ({ html, title, start, onError }: {
  html: string;
  title: string;
  start: StartRun;
  onError?: (e: AppError) => void;
}) => {
  const frame = useRef<HTMLIFrameElement>(null);
  const latest = useRef({ start, onError });
  useEffect(() => { latest.current = { start, onError }; });

  useLayoutEffect(() => {
    const gone = new AbortController();
    let port: MessagePort | null = null;

    const onApp = (e: MessageEvent<FromApp>) => {
      const m = e.data;
      if (m?.type === "error") {
        latest.current.onError?.({ message: String(m.message), line: typeof m.line === "number" ? m.line : null });
        return;
      }
      if (m?.type !== "run") return;
      const send = (body: object) => { if (!gone.signal.aborted) port?.postMessage({ ...body, id: m.id }); };
      runToEnd(latest.current.start, m.input, (status) => send({ type: "status", status }), gone.signal)
        .then((result) => send({ type: "result", result }))
        .catch((err) => send({ type: "failed", message: err instanceof Error ? err.message : "The run failed" }));
    };
    // Only the first page in the frame gets a channel: if its code navigates
    // the frame to another site, that site can't start runs.
    const onHello = (e: MessageEvent) => {
      if (port || e.source !== frame.current?.contentWindow || e.data?.type !== "owl:hello" || !e.ports[0]) return;
      port = e.ports[0];
      port.onmessage = onApp;
    };
    window.addEventListener("message", onHello);
    return () => {
      window.removeEventListener("message", onHello);
      gone.abort();
      port?.close();
    };
  }, []);

  // allow-forms: without it the browser doesn't even fire "submit" events
  // (the CSP still blocks sending a form anywhere).
  // allow-popups: links in answers (e.g. to a Jira issue) open in a normal tab.
  return <iframe ref={frame} className="ca_frame" title={title} sandbox="allow-scripts allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox" srcDoc={html} />;
};

// Builds an app's page and runs it. To load other code, give the component a
// new `key`.
export const AppFrame = ({ code, title, start, onError }: {
  code: AppCode;
  title: string;
  start: StartRun;
  onError?: (e: AppError) => void;
}) => {
  const [initial] = useState(code);
  const [html, setHtml] = useState<string | null>(null);
  const [failed, setFailed] = useState<AppError | null>(null);
  const report = useRef(onError);
  useEffect(() => { report.current = onError; });

  useEffect(() => {
    let current = true;
    buildAppHtml(initial).then((h) => { if (current) setHtml(h); }).catch((e) => {
      if (!current) return;
      const error = { message: e instanceof Error ? e.message : String(e), line: typeof e?.line === "number" ? e.line : null };
      setFailed(error);
      report.current?.(error);
    });
    return () => { current = false; };
  }, [initial]);

  if (html !== null) return <Frame html={html} title={title} start={start} onError={onError} />;
  return <div className="ca_unbuilt">{failed && <p>This app's code has an error{failed.line ? ` on line ${failed.line}` : ""}: {failed.message}</p>}</div>;
};

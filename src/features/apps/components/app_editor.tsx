import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import CodeMirror from "@uiw/react-codemirror";
import { css as cssLanguage } from "@codemirror/lang-css";
import { html as htmlLanguage } from "@codemirror/lang-html";
import { javascript } from "@codemirror/lang-javascript";
import { ArrowLeft, ExternalLink, RefreshCw, Save } from "lucide-react";
import { agentsApi } from "@/features/agents/api/agents_api";
import { appsApi, type AppCode, type AppInput, type AppKind, type AppTarget, type CustomApp } from "@/features/apps/api/apps_api";
import { AppFrame, type AppError } from "@/features/apps/components/app_frame";
import { STARTER } from "@/features/apps/lib/app_starter";
import { REACT_STARTER } from "@/features/apps/lib/react_starter";
import { studioApi } from "@/features/studio/api/studio_api";
import { useTheme } from "@/shared/lib/theme";
import { Button, ErrorNote, Field } from "@/shared/ui/ui";

type Code = "html" | "css" | "js";
type Option = { id: string; name: string };
type Draft = Omit<AppInput, "target_type" | "target_id"> & { target: AppTarget | null };

const TABS: Record<AppKind, { id: Code; label: string }[]> = {
  html: [{ id: "html", label: "HTML" }, { id: "css", label: "CSS" }, { id: "js", label: "JavaScript" }],
  react: [{ id: "js", label: "React" }, { id: "css", label: "CSS" }],
};
const LANGUAGE = { html: [htmlLanguage()], css: [cssLanguage()], js: [javascript()], react: [javascript({ jsx: true, typescript: true })] };
const MAX_ERRORS = 20;

const BLANK: Draft = { name: "", description: "", slug: "", target: null, kind: "html", ...STARTER };
const toDraft = (a: CustomApp): Draft => ({
  name: a.name, description: a.description, slug: a.slug, kind: a.kind, html: a.html, css: a.css, js: a.js,
  target: { target_type: a.target_type, target_id: a.target_id },
});
const codeOf = (d: Draft): AppCode => ({ kind: d.kind, html: d.html, css: d.css, js: d.js });
const toSlug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 60).replace(/^-+|-+$/g, "");

const Editor = ({ id, initial }: { id: string | null; initial: Draft }) => {
  const navigate = useNavigate();
  const { dark } = useTheme();
  const [draft, setDraft] = useState(initial);
  const [saved, setSaved] = useState(initial);
  const [tab, setTab] = useState<Code>(TABS[initial.kind][0].id);
  const [agents, setAgents] = useState<Option[] | null>(null);
  const [projects, setProjects] = useState<Option[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The preview runs the code as it was when last refreshed, not on every
  // key press: a page that starts a run when it loads would do so each time.
  const [preview, setPreview] = useState({ n: 0, code: codeOf(initial) });
  const [appErrors, setAppErrors] = useState<AppError[]>([]);
  const stale = preview.code.html !== draft.html || preview.code.css !== draft.css || preview.code.js !== draft.js;
  // A new app can switch between HTML and React; each keeps its own code.
  const [otherCode, setOtherCode] = useState<AppCode>({ kind: "react", ...REACT_STARTER });
  const dirty = draft !== saved;

  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const show = (code: AppCode) => {
    setAppErrors([]);
    setPreview((p) => ({ n: p.n + 1, code }));
  };
  const refresh = () => show(codeOf(draft));
  const switchKind = (kind: AppKind) => {
    if (kind === draft.kind) return;
    setOtherCode(codeOf(draft));
    set(otherCode);
    setTab(TABS[kind][0].id);
    show(otherCode);
  };

  useEffect(() => {
    const failed = (e: unknown) => setError(e instanceof Error ? e.message : "Couldn't load your agents");
    agentsApi.list().then(setAgents).catch(failed);
    studioApi.list().then(setProjects).catch(failed);
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const save = async () => {
    if (saving) return;
    const { target, ...rest } = draft;
    if (!target) return setError("Choose the agent or Agent Studio project this app talks to");
    setSaving(true);
    setError(null);
    try {
      const input: AppInput = { ...rest, ...target };
      if (!id) {
        const created = await appsApi.create(input);
        navigate(`/apps/${created.id}`, { replace: true });
        return;
      }
      const stored = toDraft(await appsApi.update(id, input));
      setSaved(stored);
      // Anything typed while saving stays, as unsaved changes.
      setDraft((d) => (d === draft ? stored : d));
      if (stale) refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save");
    } finally {
      setSaving(false);
    }
  };

  const latestSave = useRef(save);
  useEffect(() => { latestSave.current = save; });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "s") return;
      e.preventDefault();
      void latestSave.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const start = useCallback(async (input: unknown, signal: AbortSignal) => {
    if (!draft.target) throw new Error("Choose the agent or project this app talks to first");
    return appsApi.previewRun(draft.target, input, signal);
  }, [draft.target]);

  const selected = draft.target ? `${draft.target.target_type}:${draft.target.target_id}` : "";
  const known = !selected || !agents || !projects
    || agents.some((a) => `agent:${a.id}` === selected) || projects.some((p) => `studio:${p.id}` === selected);

  return (
    <div className="ca_editor">
      <header className="ca_bar">
        <Link to="/apps" className="ag_icon_btn" aria-label="Back to apps"><ArrowLeft size={18} /></Link>
        <h1 className="ca_bar__title">{draft.name || "New app"}</h1>
        <span className="ag_muted ag_small" role="status">{saving ? "Saving…" : dirty ? "Unsaved changes" : id ? "Saved" : ""}</span>
        <span className="ca_bar__space" />
        {id && <a className="ag_btn ag_btn--secondary ca_link" href={`/${saved.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>}
        <Button variant="primary" onClick={() => void save()} busy={saving} title="Ctrl+S"><Save size={14} /> Save</Button>
      </header>
      <ErrorNote message={error} />

      <div className="ca_settings">
        <Field label="Name">
          <input className="ag_input" value={draft.name} maxLength={80} placeholder="Jira stories" onChange={(e) => {
            const name = e.target.value;
            // A new app's address follows its name until it's edited.
            set(!id && draft.slug === toSlug(draft.name) ? { name, slug: toSlug(name) } : { name });
          }} />
        </Field>
        <Field label="Address">
          <span className="ca_address">
            <span className="ca_address__host">{window.location.host}/</span>
            <input className="ag_input" value={draft.slug} maxLength={60} placeholder="jira-stories" spellCheck={false}
              onChange={(e) => set({ slug: e.target.value.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "") })} />
          </span>
        </Field>
        <Field label="Talks to">
          <select className="ag_input" value={selected} onChange={(e) => {
            const [type, id] = e.target.value.split(":", 2);
            set({ target: { target_type: type as AppTarget["target_type"], target_id: id } });
          }}>
            <option value="" disabled>Choose an agent or project</option>
            {!known && <option value={selected}>Not in this list any more</option>}
            {!!agents?.length && <optgroup label="Agents">{agents.map((a) => <option key={a.id} value={`agent:${a.id}`}>{a.name}</option>)}</optgroup>}
            {!!projects?.length && <optgroup label="Agent Studio">{projects.map((p) => <option key={p.id} value={`studio:${p.id}`}>{p.name}</option>)}</optgroup>}
          </select>
        </Field>
      </div>

      <div className="ca_split">
        <section className="ca_pane" aria-label="Code">
          <div className="ca_pane__head">
            <div className="ca_tabs" role="tablist">
              {TABS[draft.kind].map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={tab === t.id} className={`ca_tab ${tab === t.id ? "is_on" : ""}`} onClick={() => setTab(t.id)}>{t.label}</button>
              ))}
            </div>
            <span className="ca_bar__space" />
            {!id && (
              <label className="ca_kind">Write in{" "}
                <select className="ag_input" value={draft.kind} onChange={(e) => switchKind(e.target.value as AppKind)}>
                  <option value="html">HTML</option>
                  <option value="react">React</option>
                </select>
              </label>
            )}
          </div>
          <div className="ca_code">
            {/* key: a fresh editor per language, so undo never mixes them */}
            <CodeMirror key={`${draft.kind}:${tab}`} value={draft[tab]} height="100%" theme={dark ? "dark" : "light"} extensions={LANGUAGE[tab === "js" && draft.kind === "react" ? "react" : tab]} onChange={(v) => set({ [tab]: v })} />
          </div>
          <details className="ca_help">
            <summary>How to talk to the agent</summary>
            <p><code>const result = await owl.run(input)</code> sends text, an object or a <code>FormData</code>, and waits for the answer.</p>
            <ul>
              <li><code>result.text</code> is the answer. <code>result.data</code> is the parsed value if the agent replied with JSON, otherwise <code>null</code>.</li>
              <li>If the run fails, <code>owl.run</code> throws an error with a <code>message</code>.</li>
              <li><code>{"owl.run(input, { onStatus })"}</code> calls <code>onStatus</code> with <code>"running"</code>, or <code>"waiting"</code> when a project needs your approval.</li>
              {draft.kind === "react" && <li>Your main component needs <code>export default</code>. JSX and TypeScript both work, in this one file.</li>}
              {draft.kind === "react" && <li>Import npm packages by name, like <code>{'import { LineChart } from "recharts"'}</code>. Add a version, like <code>"recharts@3.11.3"</code>, so a later release can't change your app.</li>}
              <li>Scripts load from jsDelivr, cdnjs and unpkg. Calls to other sites, images from the web and <code>localStorage</code> are blocked.</li>
            </ul>
          </details>
        </section>

        <section className="ca_pane" aria-label="Preview">
          <div className="ca_pane__head">
            <strong>Preview</strong>
            <span className="ag_muted ag_small">Runs use your real agent</span>
            <span className="ca_bar__space" />
            <Button variant={stale ? "primary" : "ghost"} onClick={refresh}><RefreshCw size={14} /> {stale ? "Update preview" : "Restart"}</Button>
          </div>
          <div className="ca_preview">
            <AppFrame key={preview.n} code={preview.code} title="App preview" start={start}
              onError={(e) => setAppErrors((list) => [...list, e].slice(-MAX_ERRORS))} />
          </div>
          {appErrors.length > 0 && (
            <ul className="ca_errors" role="alert">
              {appErrors.map((e, i) => <li key={i}>{e.line ? `${preview.code.kind === "react" ? "React" : "JavaScript"} line ${e.line}: ` : ""}{e.message}</li>)}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
};

const LoadEditor = ({ id }: { id: string }) => {
  const [app, setApp] = useState<CustomApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    appsApi.getApp(id).then(setApp).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load this app"));
  }, [id]);
  if (app) return <Editor id={id} initial={toDraft(app)} />;
  return <div className="ag_page">{error ? <><ErrorNote message={error} /><p><Link to="/apps">Back to apps</Link></p></> : <p className="ag_muted">Loading…</p>}</div>;
};

// /apps/new and /apps/:id — settings, code and a preview.
export const AppEditor = () => {
  const { id } = useParams();
  return id ? <LoadEditor key={id} id={id} /> : <Editor key="new" id={null} initial={BLANK} />;
};

import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle } from "lucide-react";
import { Button, ErrorNote, Field, Modal } from "@/shared/ui/ui";
import { SHOW_MARKETPLACE } from "@/shared/lib/features";
import {
  MODELS_CHANGED, settingsApi,
  type ByokMode, type ModelPreferenceView, type ModelSource,
} from "@/features/settings/api/settings_api";

const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e));
// Closed without choosing: asked again next time the app starts.
const DISMISSED = "owlbot:model-source-dismissed";

const SOURCES: { id: ModelSource; label: string; hint: string }[] = [
  { id: "platform", label: "App models", hint: "Use Owl Bot's models. Usage counts toward your plan." },
  { id: "credits", label: "Marketplace credits", hint: "Pay per use from your credits, for any marketplace model." },
  { id: "byok", label: "My own API keys", hint: "Your OpenAI, Claude, DeepSeek… keys. Your provider bills you; nothing counts toward the plan." },
];

// The choice itself, used in the first-run dialog and in Settings.
const ModelSourceForm = ({ view, onSaved, submitLabel = "Save" }: {
  view: ModelPreferenceView;
  onSaved: (v: ModelPreferenceView) => void;
  submitLabel?: string;
}) => {
  const navigate = useNavigate();
  const p = view.preference;
  const [source, setSource] = useState<ModelSource>(p.source ?? (view.options.keys.length ? "byok" : "platform"));
  const [mode, setMode] = useState<ByokMode>(p.byokMode);
  const [keyId, setKeyId] = useState(p.defaultKeyId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const options = SOURCES.filter((s) =>
    s.id === "credits" ? view.options.credits && SHOW_MARKETPLACE : s.id === "platform" ? view.options.platform : true);
  const keys = view.options.keys;
  const unchanged = p.chosen && source === p.source && (source !== "byok" || (mode === p.byokMode && (keyId || null) === p.defaultKeyId));

  const save = async () => {
    setSaving(true);
    setError(null);
    try {
      const saved = await settingsApi.setModelPreference({ source, byokMode: mode, defaultKeyId: source === "byok" ? keyId || null : null });
      window.dispatchEvent(new Event(MODELS_CHANGED));
      onSaved(saved);
      // Own keys chosen but none added yet: the next step is adding one.
      if (source === "byok" && !keys.length) navigate("/settings/keys");
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="st_form">
      <div className="st_kinds" role="radiogroup" aria-label="Where your models come from">
        {options.map((o) => (
          <button key={o.id} type="button" role="radio" aria-checked={source === o.id} className={`st_kind ${source === o.id ? "is_active" : ""}`} onClick={() => setSource(o.id)}>
            <strong>{o.label}</strong>
            <span>{o.hint}</span>
          </button>
        ))}
      </div>

      {source === "byok" && (
        <div className="ag_row ag_row--2">
          <Field label="Default key" hint={keys.length ? "Used when nothing more specific is picked" : undefined}>
            {keys.length ? (
              <select id="st_default_key" className="ag_input" value={keyId} onChange={(e) => setKeyId(e.target.value)}>
                <option value="">First key that's turned on</option>
                {keys.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
              </select>
            ) : (
              <p className="ag_muted ag_small">You haven't added a key yet — you'll add one next.</p>
            )}
          </Field>
          <Field label="App models">
            <select id="st_byok_mode" className="ag_input" value={mode} onChange={(e) => setMode(e.target.value as ByokMode)}>
              <option value="preferred">Still let me pick them</option>
              <option value="only">Never use them</option>
            </select>
          </Field>
        </div>
      )}

      <p className="ag_muted ag_small">
        This is the default for chats, agents, provider agents and WhatsApp/Telegram. You can still pick a model per chat or per agent
        {source === "byok" && mode === "only" ? " — from your own keys only" : ""}.
      </p>

      <ErrorNote message={error} />
      <div className="st_source_actions">
        <Button variant="primary" onClick={() => void save()} disabled={saving || unchanged} busy={saving}>{submitLabel}</Button>
      </div>
    </div>
  );
};

// Asks once after sign-in, until the user has chosen (existing users too).
export const ModelSourceSetup = () => {
  const [view, setView] = useState<ModelPreferenceView | null>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (sessionStorage.getItem(DISMISSED)) return;
    settingsApi.modelPreference()
      .then((v) => { if (!cancelled && !v.preference.chosen) { setView(v); setOpen(true); } })
      .catch(() => { /* an older backend without preferences: nothing to ask */ });
    return () => { cancelled = true; };
  }, []);

  if (!open || !view) return null;
  const close = () => {
    sessionStorage.setItem(DISMISSED, "1");
    setOpen(false);
  };
  return (
    <Modal wide title="Where should your models come from?" subtitle="Pick once — change it any time in Settings → API keys." onClose={close}>
      <ModelSourceForm view={view} submitLabel="Continue" onSaved={() => setOpen(false)} />
    </Modal>
  );
};

// Settings → API keys: the same choice, plus what's wrong with it now.
export const ModelSourceSection = ({ refreshKey }: { refreshKey?: unknown }) => {
  const [view, setView] = useState<ModelPreferenceView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    settingsApi.modelPreference().then(setView).catch((e) => setError(errorText(e)));
  }, [refreshKey]);

  if (error) return <ErrorNote message={error} />;
  if (!view) return null;
  return (
    <section className="st_source">
      <h2 className="ag_section__title">Where your models come from</h2>
      {view.problem && (
        <p className="st_bad ag_small"><AlertTriangle size={13} /> {view.problem}</p>
      )}
      {/* Remounted after saving, so the form starts from what was saved. */}
      <ModelSourceForm key={view.preference.setAt ?? "new"} view={view} onSaved={setView} />
    </section>
  );
};

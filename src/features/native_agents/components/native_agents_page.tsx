import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, BookOpen, Building2, FileText, Globe, KeyRound, Link2, Lock, MessageSquare, Monitor, MoreHorizontal, Pencil, Play, Plug, Plus, RefreshCw, Terminal, Trash2, Wrench, X } from "lucide-react";
import { AgentAvatar } from "@/shared/ui/agent_avatar";
import { RunsOn, type RunsOnKey } from "@/shared/ui/runs_on";
import { MODELS_CHANGED, settingsApi, type ModelPreferenceView } from "@/features/settings/api/settings_api";
import { Button, ConfirmDialog, ErrorNote, Field, Modal, Toggle } from "@/shared/ui/ui";
import { AgentsNav } from "@/features/pipelines/components/pipelines_page";
import { NativeFunctionsModal } from "@/features/native_agents/components/native_functions";
import { NativeRunDialog } from "@/features/native_agents/components/native_run_dialog";
import {
  featuresOf, nativeAgentsApi, PLATFORM_LABEL, PROVIDER_KEY, PROVIDER_LABEL, PROVIDERS,
  type NativeAgent, type NativeAgentInput, type NativeFeatures, type NativeOverview, type NativeProvider, type NativeProviderInfo,
} from "@/features/native_agents/api/native_agents_api";

// Where each provider keeps its agents (shown under the provider switch).
const WHERE: Record<NativeProvider, string> = {
  anthropic: "Agents are stored in your Anthropic Console workspace.",
  openai: "Agents are stored in your OpenAI API project.",
  deepseek: "DeepSeek has no hosted agents, so this server runs them with DeepSeek's models.",
};

const timeAgo = (iso: string) => {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

// What an agent of one provider can run on: the app's account and/or the
// user's own keys for that provider (a DeepSeek key carries its own models).
type Accounts = { app: boolean; appBlocked: string | null; keys: (RunsOnKey & { models: string[] | null })[] };
const accountsOf = (info: NativeProviderInfo | undefined, appBlocked: string | null): Accounts => {
  const acc = info?.accounts ?? { app: true, keys: [] };
  return { app: acc.app, appBlocked, keys: acc.keys };
};
const canUse = (acc: Accounts, value: string) => (value === "app" ? acc.app && !acc.appBlocked : acc.keys.some((k) => k.id === value));
const firstUsable = (acc: Accounts, preferred: string) =>
  canUse(acc, preferred) ? preferred : acc.app && !acc.appBlocked ? "app" : acc.keys[0]?.id ?? "app";
const ONLY_OWN = "You chose to use only your own keys (Settings → API keys).";

const ICONS = ["🤖", "🔎", "📊", "🧾", "🛠️", "🧠", "📰", "💬"];

const emptyInput = (provider: NativeProvider, model: string): NativeAgentInput => ({
  provider, name: "", icon: "🤖", description: "", instructions: "", model,
  web_search: false, code_sandbox: false, knowledge_base: false, browser: false, mcp_servers: [],
});

export const NativeAgentsPage = () => {
  const navigate = useNavigate();
  const [data, setData] = useState<NativeOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [switching, setSwitching] = useState<NativeProvider | null>(null);
  const [editing, setEditing] = useState<{ id?: string; input: NativeAgentInput } | null>(null);
  const [deleting, setDeleting] = useState<NativeAgent | null>(null);
  const [busy, setBusy] = useState(false);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [functionsFor, setFunctionsFor] = useState<NativeAgent | null>(null);
  const [runFor, setRunFor] = useState<NativeAgent | null>(null);
  const [importing, setImporting] = useState(false);
  const [refreshing, setRefreshing] = useState<string | null>(null);
  // The user's default (App or My keys), also used for chats and other agents.
  const [pref, setPref] = useState<ModelPreferenceView | null>(null);
  const [savingPref, setSavingPref] = useState(false);

  useEffect(() => {
    nativeAgentsApi.overview().then(setData).catch((e) => setError(e.message));
    settingsApi.modelPreference().then(setPref).catch(() => { /* older backend: no default switch */ });
  }, []);

  const setDefault = async (source: "platform" | "byok") => {
    if (!pref || pref.preference.source === source) return;
    setSavingPref(true);
    setError(null);
    try {
      setPref(await settingsApi.setModelPreference({ source, byokMode: pref.preference.byokMode, defaultKeyId: source === "byok" ? pref.preference.defaultKeyId : null }));
      window.dispatchEvent(new Event(MODELS_CHANGED));
      setData(await nativeAgentsApi.overview());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't change your default");
    } finally {
      setSavingPref(false);
    }
  };

  useEffect(() => {
    if (!menuFor) return;
    const close = () => setMenuFor(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor]);

  const active = data?.activeProvider ?? null;
  const activeInfo = data?.providers.find((p) => p.id === active);
  const activeFeatures = featuresOf(activeInfo);
  const activeAgents = data?.agents.filter((a) => a.active) ?? [];
  const otherAgents = data?.agents.filter((a) => !a.active) ?? [];

  const importAcc = accountsOf(activeInfo,
    !data?.canImportOnApp ? "Only the app owner can link agents from the app's account." : data?.onlyOwnKeys ? ONLY_OWN : null);
  const editingInfo = editing ? data?.providers.find((p) => p.id === editing.input.provider) : undefined;
  const defaultOnApp = pref?.preference.source === "platform" || pref?.preference.source === null;

  const switchTo = async (provider: NativeProvider) => {
    if (provider === active) return;
    setSwitching(provider);
    setError(null);
    try {
      setData(await nativeAgentsApi.setActiveProvider(provider));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't switch provider");
    } finally {
      setSwitching(null);
    }
  };

  // `addFunctions`: "Create & add functions" — open its functions next.
  const saved = (agent: NativeAgent, addFunctions = false) => {
    if (!data) return;
    const row: NativeAgent = {
      ...agent,
      account: agent.key_id ? "own" : "app",
      key_label: agent.key_id ? data.providers.flatMap((p) => p.accounts?.keys ?? []).find((k) => k.id === agent.key_id)?.label ?? null : null,
      function_count: data.agents.find((a) => a.id === agent.id)?.function_count ?? 0,
      code_function_count: data.agents.find((a) => a.id === agent.id)?.code_function_count ?? 0,
      active: agent.provider === data.activeProvider,
    };
    setData((d) => d && { ...d, agents: [row, ...d.agents.filter((a) => a.id !== agent.id)] });
    setEditing(null);
    if (addFunctions && row.active && !row.imported) setFunctionsFor(row);
  };

  const countsChanged = (agentId: string) => (http: number, code: number) => setData((d) => d && {
    ...d,
    agents: d.agents.map((x) => (x.id === agentId ? { ...x, function_count: http, code_function_count: code } : x)),
  });

  const refresh = async (a: NativeAgent) => {
    setRefreshing(a.id);
    setError(null);
    try {
      saved(await nativeAgentsApi.refresh(a.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't refresh the agent");
    } finally {
      setRefreshing(null);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await nativeAgentsApi.remove(deleting.id);
      setData((d) => d && { ...d, agents: d.agents.filter((a) => a.id !== deleting.id) });
      setDeleting(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete the agent");
    } finally {
      setBusy(false);
    }
  };

  const card = (a: NativeAgent) => (
    <article key={a.id} className={`ag_card ${a.active ? "" : "na_card--off"}`} aria-disabled={!a.active}>
      <div className="ag_card__top">
        <span className="ag_card__icon"><AgentAvatar icon={a.icon} /></span>
        <span className={`na_badge na_badge--${a.provider}`}>{PROVIDER_LABEL[a.provider]}</span>
        {a.imported && <span className="na_badge na_badge--linked" title="Made in the provider's console; edit it there"><Link2 size={11} /> Linked</span>}
        {a.key_id
          ? <span className="na_badge na_badge--key" title={`Runs on your own key${a.key_label ? ` “${a.key_label}”` : ""} — billed by ${PROVIDER_LABEL[a.provider]}, not your plan`}><KeyRound size={11} /> My key{a.key_label ? ` · ${a.key_label}` : ""}</span>
          : <span className="na_badge na_badge--app" title="Runs on the app's account — counts toward your plan"><Building2 size={11} /> App</span>}
        <div className="ag_card__menu_wrap">
          <button type="button" className="ag_icon_btn" aria-label={`More actions for ${a.name}`}
            onClick={(e) => { e.stopPropagation(); setMenuFor(menuFor === a.id ? null : a.id); }}>
            <MoreHorizontal size={18} />
          </button>
          {menuFor === a.id && (
            <div className="ag_menu" role="menu">
              {a.active && <button type="button" role="menuitem" onClick={() => setRunFor(a)}><Play size={14} /> Run</button>}
              {a.active && <button type="button" role="menuitem" onClick={() => setEditing({ id: a.id, input: toInput(a) })}><Pencil size={14} /> Edit</button>}
              {a.active && !a.imported && <button type="button" role="menuitem" onClick={() => setFunctionsFor(a)}><Wrench size={14} /> Functions</button>}
              {a.active && a.imported && <button type="button" role="menuitem" disabled={refreshing === a.id} onClick={() => refresh(a)}><RefreshCw size={14} /> {refreshing === a.id ? "Refreshing…" : "Refresh from console"}</button>}
              <button type="button" role="menuitem" className="is_danger" onClick={() => setDeleting(a)}><Trash2 size={14} /> Delete</button>
            </div>
          )}
        </div>
      </div>
      <h3 className="ag_card__name">{a.name}</h3>
      <p className="ag_card__desc">{a.description || "No description yet."}</p>
      <div className="ag_card__chips">
        <span className="ag_chip">{a.model}</span>
        {a.web_search && <span className="ag_chip"><Globe size={12} /> {a.provider === "deepseek" ? "Web pages" : "Web"}</span>}
        {a.code_sandbox && (a.provider === "deepseek"
          ? <span className="ag_chip"><FileText size={12} /> Files</span>
          : <span className="ag_chip"><Terminal size={12} /> Sandbox</span>)}
        {a.browser && <span className="ag_chip"><Monitor size={12} /> Browser</span>}
        {a.knowledge_base && <span className="ag_chip"><BookOpen size={12} /> Documents</span>}
        {a.mcp_servers.length > 0 && <span className="ag_chip"><Plug size={12} /> {a.mcp_servers.length} MCP</span>}
        {a.imported ? null : a.active ? (
          <button type="button" className="ag_chip na_chip_btn" onClick={() => setFunctionsFor(a)} title="Manage functions">
            <Wrench size={12} /> {fnCount(a) ? `${fnCount(a)} function${fnCount(a) === 1 ? "" : "s"}` : "Add functions"}
          </button>
        ) : fnCount(a) > 0 && (
          <span className="ag_chip"><Wrench size={12} /> {fnCount(a)} function{fnCount(a) === 1 ? "" : "s"}</span>
        )}
      </div>
      <div className="ag_card__footer">
        {a.key_missing ? (
          <span className="ag_small na_off_note na_key_missing"><AlertTriangle size={12} /> Its API key was removed or turned off — turn it on in Settings → API keys</span>
        ) : a.active ? (
          <>
            <span className="ag_muted ag_small">Edited {timeAgo(a.updated_at)}</span>
            <div className="ag_card__actions">
              <Button variant="ghost" onClick={() => setEditing({ id: a.id, input: toInput(a) })}>Edit</Button>
              <Button variant="primary" onClick={() => navigate(`/chathome?native=${a.id}`)}><MessageSquare size={15} /> Chat</Button>
            </div>
          </>
        ) : (
          <span className="ag_muted ag_small na_off_note"><Lock size={12} /> Disabled — switch to {PROVIDER_LABEL[a.provider]} to use it</span>
        )}
      </div>
    </article>
  );

  return (
    <div className="ag_page">
      <AgentsNav active="native" />
      <header className="ag_page__header">
        <div>
          <h1 className="ag_page__title">Provider agents</h1>
          <p className="ag_page__subtitle">
            Agents run on a provider's own agent platform (Claude, ChatGPT), or by this server with DeepSeek's models. Only the provider you switch on is active; the others' agents are kept but disabled.
          </p>
        </div>
        {activeInfo && (
          <div className="ag_card__actions">
            {data?.canImport && activeFeatures.import && (canUse(importAcc, "app") || importAcc.keys.length > 0) && (
              <Button variant="ghost" onClick={() => setImporting(true)}><Link2 size={16} /> Link from console</Button>
            )}
            <Button variant="primary" onClick={() => setEditing({ input: emptyInput(activeInfo.id, activeInfo.models[0]) })}>
              <Plus size={16} /> New {activeInfo.label} agent
            </Button>
          </div>
        )}
      </header>

      {error && <div className="ag_error">{error}</div>}

      {data && data.providers.length === 0 && (
        <div className="ag_empty">
          <h2>No provider available</h2>
          <p>Add your own Claude, OpenAI or DeepSeek key in Settings → API keys to run provider agents on your account.
            (Or, on your own server, add ANTHROPIC_API_KEY, OPENAI_API_KEY or DEEPSEEK_API_KEY to its .env and restart it.)</p>
        </div>
      )}

      {data && data.providers.length > 0 && (
        <section className="na_switch" aria-label="Active provider">
          <div className="ag_segmented" role="radiogroup" aria-label="Active provider">
            {PROVIDERS.map((p) => {
              const available = data.providers.some((x) => x.id === p);
              return (
                <button key={p} type="button" role="radio" aria-checked={active === p} disabled={!available || !!switching}
                  className={active === p ? "is_active" : ""} onClick={() => switchTo(p)}
                  title={available ? `Use ${PLATFORM_LABEL[p]}` : `${PROVIDER_LABEL[p]} isn't available — add your own ${PROVIDER_LABEL[p]} key in Settings → API keys (or ${PROVIDER_KEY[p]} to the server's .env)`}>
                  {switching === p ? "Switching…" : PROVIDER_LABEL[p]}
                </button>
              );
            })}
          </div>
          {active && (
            <p className="ag_muted ag_small">
              Active: <strong>{PLATFORM_LABEL[active]}</strong>{active === "openai" && " (beta)"}. {WHERE[active]}
            </p>
          )}
          {pref && (
            <div className="na_default">
              <span className="ag_field__label">New agents run on</span>
              <div className="ag_segmented ag_segmented--icons" role="radiogroup" aria-label="New agents run on">
                {pref.options.platform && (
                  <button type="button" role="radio" aria-checked={defaultOnApp} disabled={savingPref}
                    className={defaultOnApp ? "is_active" : ""} onClick={() => void setDefault("platform")}>
                    <Building2 size={13} /> App
                  </button>
                )}
                <button type="button" role="radio" aria-checked={pref.preference.source === "byok"} disabled={savingPref}
                  className={pref.preference.source === "byok" ? "is_active" : ""} onClick={() => void setDefault("byok")}>
                  <KeyRound size={13} /> My keys
                </button>
              </div>
              <span className="ag_muted ag_small">Your default for chats and agents too. Each agent can be switched on its own in Edit.</span>
            </div>
          )}
        </section>
      )}

      {data === null && !error && <div className="ag_grid">{[0, 1, 2].map((i) => <div key={i} className="ag_card ag_card--skeleton" />)}</div>}

      {data && activeInfo && activeAgents.length === 0 && (
        <div className="ag_empty">
          <h2>No {activeInfo.label} agents yet</h2>
          <p>{activeInfo.id === "deepseek"
            ? "Create one: this server runs it with DeepSeek's models, with a file workspace per chat and web page reading if you turn them on."
            : `Create one: it's saved in ${PLATFORM_LABEL[activeInfo.id]}, which runs the agent loop and a sandbox for code.`}</p>
        </div>
      )}
      {activeAgents.length > 0 && <div className="ag_grid">{activeAgents.map(card)}</div>}

      {otherAgents.length > 0 && (
        <section className="na_others">
          <h2 className="ag_section__title">Disabled agents</h2>
          <div className="ag_grid">{otherAgents.map(card)}</div>
        </section>
      )}

      {editing && data && (
        <NativeAgentDialog
          id={editing.id}
          initial={editing.input}
          imported={!!data.agents.find((a) => a.id === editing.id)?.imported}
          features={featuresOf(editingInfo)}
          models={editingInfo?.models ?? [editing.input.model]}
          accounts={accountsOf(editingInfo, data.onlyOwnKeys ? ONLY_OWN : null)}
          defaultAccount={editingInfo?.defaultAccount ?? "app"}
          runsOn={editing.id ? data.agents.find((a) => a.id === editing.id) : undefined}
          onClose={() => setEditing(null)}
          onSaved={saved}
          onCountsChanged={editing.id ? countsChanged(editing.id) : undefined}
        />
      )}

      {importing && activeInfo && (
        <ImportDialog
          provider={activeInfo.id}
          accounts={importAcc}
          defaultAccount={activeInfo.defaultAccount ?? "app"}
          onClose={() => setImporting(false)}
          onLinked={(a) => { saved(a); setImporting(false); }}
        />
      )}

      {runFor && <NativeRunDialog agent={runFor} onClose={() => setRunFor(null)} />}

      {functionsFor && (
        <NativeFunctionsModal
          agent={functionsFor}
          onClose={() => setFunctionsFor(null)}
          onCountsChanged={countsChanged(functionsFor.id)}
        />
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          message={deleting.imported
            ? `Only the link is removed: the agent stays in the ${PROVIDER_LABEL[deleting.provider]} console. Past chats stay in your history.`
            : deleting.provider === "anthropic"
            ? "The agent is archived in Claude Managed Agents and its remote sessions are deleted. Its functions are deleted too. Past chats stay in your history."
            : deleting.provider === "openai"
            ? "The agent and its remote sessions are deleted from the OpenAI Agents API. Its functions are deleted too. Past chats stay in your history."
            : "The agent and its functions are deleted. Past chats, and the files in them, stay in your history."}
          confirmLabel="Delete agent"
          busy={busy}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
};

const fnCount = (a: NativeAgent) => (a.function_count ?? 0) + (a.code_function_count ?? 0);

const toInput = (a: NativeAgent): NativeAgentInput => ({
  provider: a.provider, name: a.name, icon: a.icon, description: a.description, instructions: a.instructions, model: a.model,
  web_search: a.web_search, code_sandbox: a.code_sandbox, knowledge_base: a.knowledge_base, browser: !!a.browser, mcp_servers: a.mcp_servers,
});

const NativeAgentDialog = ({ id, initial, imported, features, models: providerModels, accounts, defaultAccount, runsOn, onClose, onSaved, onCountsChanged }: {
  id?: string;
  initial: NativeAgentInput;
  // Linked from the provider's console: only the icon (and ChatGPT's sandbox) change here.
  imported: boolean;
  features: NativeFeatures;
  models: string[];
  // The accounts it can run on; an existing agent can move between them.
  accounts: Accounts;
  defaultAccount: string;
  runsOn?: NativeAgent;
  onClose: () => void;
  onSaved: (a: NativeAgent, addFunctions?: boolean) => void;
  onCountsChanged?: (http: number, code: number) => void;
}) => {
  const [form, setForm] = useState<NativeAgentInput>(initial);
  // An existing agent starts on its own account (even a removed key, so the
  // user sees it and picks another); a new one on the user's default.
  const current = runsOn ? (runsOn.key_id ?? "app") : null;
  const [account, setAccount] = useState(() => current ?? firstUsable(accounts, defaultAccount));
  const modelsOn = (value: string) => (value === "app" ? null : accounts.keys.find((k) => k.id === value)?.models) ?? providerModels;
  // A DeepSeek key runs the models picked for it; others use the provider's list.
  const models = modelsOn(account);
  const pickAccount = (value: string) => {
    setAccount(value);
    const next = modelsOn(value);
    if (!next.includes(form.model) && next[0]) setForm((f) => ({ ...f, model: next[0] }));
  };
  const accountOk = imported || canUse(accounts, account);
  const moving = !!id && !imported && account !== current;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof NativeAgentInput>(key: K, value: NativeAgentInput[K]) => setForm((f) => ({ ...f, [key]: value }));
  const label = PROVIDER_LABEL[form.provider];
  const local = form.provider === "deepseek"; // run by this server, not the provider

  // Functions open in place of this dialog, so unsaved edits here are kept.
  const [functionsOpen, setFunctionsOpen] = useState(false);
  // Kept current by the parent (onCountsChanged updates its agent list).
  const codeFns = runsOn?.code_function_count ?? 0;
  const fnTotal = (runsOn?.function_count ?? 0) + codeFns;

  const save = async (addFunctions = false) => {
    setSaving(true);
    setError(null);
    try {
      const mcp_servers = form.mcp_servers.filter((s) => s.name.trim() || s.url.trim());
      const body = { ...form, mcp_servers };
      onSaved(id ? await nativeAgentsApi.update(id, { ...body, ...(imported ? {} : { key_id: account }) }) : await nativeAgentsApi.create({ ...body, key_id: account }), addFunctions);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the agent");
    } finally {
      setSaving(false);
    }
  };

  if (functionsOpen && runsOn) {
    return (
      <NativeFunctionsModal
        agent={runsOn}
        doneLabel="Back to agent"
        onClose={() => setFunctionsOpen(false)}
        onCountsChanged={(http, code) => onCountsChanged?.(http, code)}
      />
    );
  }

  return (
    <Modal
      wide
      title={imported ? `Linked ${label} agent` : id ? `Edit ${label} agent` : `New ${label} agent`}
      subtitle={imported
        ? `Name, instructions and tools are managed in the ${label} console — use “Refresh from console” after changing them there.`
        : local ? "Runs on this server with DeepSeek's models; nothing is stored at DeepSeek."
        : `Saved in ${PLATFORM_LABEL[form.provider]}${id && form.provider === "anthropic" ? " — each save creates a new version" : ""}.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          {!id && <Button variant="secondary" disabled={saving || !form.name.trim() || !accountOk} onClick={() => void save(true)}><Wrench size={14} /> Create &amp; add functions</Button>}
          <Button variant="primary" busy={saving} disabled={!form.name.trim() || !accountOk} onClick={() => void save()}>{id ? "Save changes" : "Create agent"}</Button>
        </>
      }
    >
      <div className="na_form">
        <div className="na_caps">
          <span className="ag_field__label">Runs on</span>
          <RunsOn value={account} onChange={pickAccount} keys={accounts.keys} appAvailable={accounts.app} appBlocked={accounts.appBlocked}
            providerLabel={label} disabled={imported} />
          {imported && <span className="ag_muted ag_small">A linked agent stays on the account it was linked from.</span>}
          {runsOn?.key_missing && account === current && (
            <span className="na_key_missing ag_small"><AlertTriangle size={12} /> Its key was removed or turned off. Pick App or another key to keep using it.</span>
          )}
          {moving && (
            <span className="na_move_note ag_small">
              {local
                ? "Saving switches which account pays for this agent."
                : `Saving moves this agent: a new copy is made on ${account === "app" ? "the app's account" : "your key's account"} and the old one is removed${runsOn?.key_missing ? " (if it can still be reached)" : ""}. Your chats keep their messages, but the agent starts their next reply without its earlier ${label} session.`}
            </span>
          )}
        </div>
        <div className="na_row">
          <Field label="Icon">
            <div className="na_icons" role="radiogroup" aria-label="Icon">
              {ICONS.map((i) => (
                <button key={i} type="button" role="radio" aria-checked={form.icon === i} className={`na_icon ${form.icon === i ? "is_active" : ""}`} onClick={() => set("icon", i)}>{i}</button>
              ))}
            </div>
          </Field>
        </div>
        <div className="na_row na_row--2">
          <Field label="Name">
            <input className="ag_input" value={form.name} maxLength={120} disabled={imported} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Market researcher" autoFocus />
          </Field>
          <Field label="Model">
            <select className="ag_input" value={form.model} disabled={imported} onChange={(e) => set("model", e.target.value)}>
              {(models.includes(form.model) ? models : [form.model, ...models]).map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description" hint="Shown on the card.">
          <input className="ag_input" value={form.description} maxLength={500} disabled={imported} onChange={(e) => set("description", e.target.value)} placeholder="One sentence about what it does" />
        </Field>
        <Field label="Instructions" hint="What the agent should do, how, and what to avoid.">
          <textarea className="ag_input" rows={7} value={form.instructions} disabled={imported} onChange={(e) => set("instructions", e.target.value)} placeholder="You are a research assistant. Search the web, compare at least three sources, and cite them." />
        </Field>

        {imported ? (
          // OpenAI picks the sandbox per session, so it's the one setting chosen here.
          form.provider === "openai" && (
            <div className="na_caps">
              <span className="ag_field__label">Capabilities</span>
              <div className="na_cap">
                <div><strong><Terminal size={14} /> Code sandbox</strong><span className="ag_muted ag_small">Start each chat with a container hosted by OpenAI. Files it saves come back as downloads, and files you attach go into it. Other tools come from the console.</span></div>
                <Toggle checked={form.code_sandbox} onChange={(v) => set("code_sandbox", v)} label="Code sandbox" />
              </div>
            </div>
          )
        ) : (
        <div className="na_caps">
          <span className="ag_field__label">Capabilities</span>
          <div className="na_cap">
            {features.web === "search"
              ? <div><strong><Globe size={14} /> Web search</strong><span className="ag_muted ag_small">Searches the web{form.provider === "anthropic" ? " and fetches pages" : ""}, run by {label}.</span></div>
              : <div><strong><Globe size={14} /> Read web pages</strong><span className="ag_muted ag_small">Reads a public web page when it has the URL. It can't search the web. Runs on this server.</span></div>}
            <Toggle checked={form.web_search} onChange={(v) => set("web_search", v)} label={features.web === "search" ? "Web search" : "Read web pages"} />
          </div>
          <div className="na_cap">
            {features.sandbox === "container"
              ? <div><strong><Terminal size={14} /> Code sandbox</strong><span className="ag_muted ag_small">A container hosted by {label} where the agent can run code and work with files.{features.outputFiles ? " Files it makes come back as downloads in the chat, and files you attach go into it." : ""} Billed by {label} while it runs.</span></div>
              : <div><strong><FileText size={14} /> File workspace</strong><span className="ag_muted ag_small">A workspace for each chat where the agent can create, read, edit and search files. Stored on this server. It can't run code.</span></div>}
            <Toggle checked={form.code_sandbox} onChange={(v) => set("code_sandbox", v)} label={features.sandbox === "container" ? "Code sandbox" : "File workspace"} />
          </div>
          {features.browser && (
            <div className="na_cap">
              <div><strong><Monitor size={14} /> Browser</strong><span className="ag_muted ag_small">A browser on OpenAI's side that the agent can use to open sites, click and fill forms. It asks you in the chat before visiting a new site or signing in. Billed by OpenAI while it runs.</span></div>
              <Toggle checked={form.browser} onChange={(v) => set("browser", v)} label="Browser" />
            </div>
          )}
          <div className="na_cap">
            <div><strong><BookOpen size={14} /> Your documents</strong><span className="ag_muted ag_small">Lets the agent search your knowledge base. The search runs on this server.</span></div>
            <Toggle checked={form.knowledge_base} onChange={(v) => set("knowledge_base", v)} label="Your documents" />
          </div>
        </div>
        )}

        {!imported && <div className="na_caps">
          <span className="ag_field__label"><Plug size={14} /> MCP servers</span>
          <span className="ag_muted ag_small">Public https servers without login. {local ? "This server" : label} connects to them directly.</span>
          {form.mcp_servers.map((s, i) => (
            <div key={i} className="na_mcp">
              <input className="ag_input" value={s.name} placeholder="name" aria-label="MCP server name"
                onChange={(e) => set("mcp_servers", form.mcp_servers.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
              <input className="ag_input" value={s.url} placeholder="https://example.com/mcp" aria-label="MCP server URL"
                onChange={(e) => set("mcp_servers", form.mcp_servers.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
              <button type="button" className="ag_icon_btn ag_icon_btn--danger" aria-label="Remove MCP server" onClick={() => set("mcp_servers", form.mcp_servers.filter((_, j) => j !== i))}><X size={16} /></button>
            </div>
          ))}
          {form.mcp_servers.length < 10 && (
            <Button variant="ghost" onClick={() => set("mcp_servers", [...form.mcp_servers, { name: "", url: "" }])}><Plus size={14} /> Add MCP server</Button>
          )}
        </div>}
        <div className="na_caps">
          <span className="ag_field__label"><Wrench size={14} /> Functions</span>
          {imported ? (
            <span className="ag_muted ag_small">Linked agents keep the tools set up in the {label} console. Adding functions here would replace them, so add them in the console, or create the agent in Owl Bot to use functions.</span>
          ) : (
            <>
              <span className="ag_muted ag_small">Let the agent call your APIs (HTTP) or your Python code. {local ? "They run" : `${label} decides when to call them; they run`} on this server, so your secrets never leave it.</span>
              {id ? (
                <div className="na_fns__summary">
                  <span>{fnTotal ? `${fnTotal} function${fnTotal === 1 ? "" : "s"}${codeFns ? ` (${codeFns} Python)` : ""}` : "No functions yet."}</span>
                  <Button variant="secondary" disabled={!runsOn?.active} onClick={() => setFunctionsOpen(true)}>
                    {fnTotal ? <><Wrench size={14} /> Manage functions</> : <><Plus size={14} /> Add function</>}
                  </Button>
                </div>
              ) : (
                <span className="ag_muted ag_small">Use <strong>Create &amp; add functions</strong> below; they're added once the agent exists.</span>
              )}
            </>
          )}
        </div>
        <ErrorNote message={error} />
      </div>
    </Modal>
  );
};

// Links an agent made in the Claude Console / on OpenAI's platform by its id.
const ImportDialog = ({ provider, accounts, defaultAccount, onClose, onLinked }: {
  provider: NativeProvider;
  // Where to look for the agent: the app's account (owner only) and/or the user's own keys.
  accounts: Accounts;
  defaultAccount: string;
  onClose: () => void;
  onLinked: (a: NativeAgent) => void;
}) => {
  const [remoteId, setRemoteId] = useState("");
  const [account, setAccount] = useState(() => firstUsable(accounts, defaultAccount));
  const onApp = account === "app";
  const [sandbox, setSandbox] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = PROVIDER_LABEL[provider];

  const link = async () => {
    setBusy(true);
    setError(null);
    try {
      onLinked(await nativeAgentsApi.importAgent({ provider, remote_agent_id: remoteId.trim(), key_id: account, ...(provider === "openai" ? { code_sandbox: sandbox } : {}) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't link the agent");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Link a ${label} agent`}
      subtitle={`For agents made in the ${provider === "anthropic" ? "Claude Console" : "OpenAI platform"} under ${onApp ? "this server's account" : "your own account (the key you pick)"}. Owl Bot chats with it but never changes or deletes it there.`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="primary" busy={busy} disabled={!remoteId.trim() || !canUse(accounts, account)} onClick={link}><Link2 size={15} /> Link agent</Button>
        </>
      }
    >
      <div className="na_form">
        <div className="na_caps">
          <span className="ag_field__label">Link from</span>
          <RunsOn value={account} onChange={setAccount} keys={accounts.keys} appAvailable={accounts.app} appBlocked={accounts.appBlocked} providerLabel={label} />
        </div>
        <Field label="Agent ID" hint={`Copy it from the agent's page in the ${provider === "anthropic" ? "Claude Console" : "OpenAI platform"}.`}>
          <input className="ag_input" value={remoteId} maxLength={128} autoFocus placeholder={provider === "anthropic" ? "agent_…" : "agent_… / agt_…"}
            onChange={(e) => setRemoteId(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && remoteId.trim()) void link(); }} />
        </Field>
        {provider === "openai" && (
          <div className="na_cap">
            <div><strong><Terminal size={14} /> Code sandbox</strong><span className="ag_muted ag_small">Start each chat with a container hosted by OpenAI.</span></div>
            <Toggle checked={sandbox} onChange={setSandbox} label="Code sandbox" />
          </div>
        )}
        <p className="ag_muted ag_small">Functions defined in the console can't run from Owl Bot, and MCP servers that need a login won't connect.</p>
        <ErrorNote message={error} />
      </div>
    </Modal>
  );
};

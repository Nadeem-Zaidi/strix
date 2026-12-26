import { Link } from "react-router-dom";
import { Building2, KeyRound, Settings2 } from "lucide-react";

// The one choice used everywhere a model is picked (agents, provider agents,
// the default): the app's account ("app") or one of the user's own API keys
// (BYOK). Regular agents also get "default": follow the user's setting.
export type RunsOnValue = "app" | "default" | string; // otherwise a key id
export type RunsOnKey = { id: string; label: string };

type Props = {
  value: RunsOnValue;
  onChange: (v: RunsOnValue) => void;
  keys: RunsOnKey[];
  // The app's account can run this (false: the server has no account for it).
  appAvailable: boolean;
  // Why "App" can't be picked (e.g. the user chose to use only their own keys).
  appBlocked?: string | null;
  // "Claude", "DeepSeek"… — names the key the user needs; omit for "any key".
  providerLabel?: string;
  // Offer "My default" first, labelled with what that is right now.
  defaultLabel?: string;
  disabled?: boolean;
};

const modeOf = (v: RunsOnValue): "app" | "default" | "key" => (v === "app" || v === "default" ? v : "key");

export const RunsOn = ({ value, onChange, keys, appAvailable, appBlocked, providerLabel, defaultLabel, disabled }: Props) => {
  const mode = modeOf(value);
  const keyName = providerLabel ? `${providerLabel} key` : "API key";
  const appOff = !appAvailable || !!appBlocked;
  const selectedKey = keys.find((k) => k.id === value);

  return (
    <div className="runs_on">
      <div className="ag_segmented ag_segmented--icons" role="radiogroup" aria-label="Runs on">
        {defaultLabel !== undefined && (
          <button type="button" role="radio" aria-checked={mode === "default"} className={mode === "default" ? "is_active" : ""} disabled={disabled}
            onClick={() => onChange("default")}>
            <Settings2 size={13} /> My default
          </button>
        )}
        <button type="button" role="radio" aria-checked={mode === "app"} className={mode === "app" ? "is_active" : ""} disabled={disabled || appOff}
          title={appBlocked ?? (appAvailable ? undefined : `The app has no ${providerLabel ?? ""} account`)}
          onClick={() => onChange("app")}>
          <Building2 size={13} /> App
        </button>
        <button type="button" role="radio" aria-checked={mode === "key"} className={mode === "key" ? "is_active" : ""} disabled={disabled || keys.length === 0}
          title={keys.length ? undefined : `Add your ${keyName} in Settings → API keys first`}
          onClick={() => mode !== "key" && keys[0] && onChange(keys[0].id)}>
          <KeyRound size={13} /> My key
        </button>
      </div>

      {mode === "key" && keys.length > 1 && (
        <select className="ag_input runs_on__key" aria-label="Which key" value={selectedKey ? value : ""} disabled={disabled} onChange={(e) => onChange(e.target.value)}>
          {!selectedKey && <option value="">Pick a key</option>}
          {keys.map((k) => <option key={k.id} value={k.id}>{k.label}</option>)}
        </select>
      )}

      <span className="ag_muted ag_small">
        {mode === "default" && <>Follows your setting: <strong>{defaultLabel || "not set up yet"}</strong>.</>}
        {mode === "app" && "Uses the app's account. Counts toward your plan."}
        {mode === "key" && <>Uses your key{selectedKey ? <> <strong>{selectedKey.label}</strong></> : ""}. Your provider bills you; it doesn't count toward your plan.</>}
        {keys.length === 0 && <> <Link to="/settings/keys">Add your {keyName}</Link> to use My key.</>}
        {appBlocked && mode !== "app" && <> {appBlocked}</>}
      </span>
    </div>
  );
};

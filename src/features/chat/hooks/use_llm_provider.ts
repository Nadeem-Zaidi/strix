import { useEffect, useState } from "react";
import { api, type LLMProviderOption } from "@/features/chat/api/chat_api";
import { MODELS_CHANGED } from "@/features/settings/api/settings_api";
import { SHOW_MARKETPLACE } from "@/shared/lib/features";

// The "Marketplace · credits" group (backend model_registry.ts).
const MARKET_PROVIDER = "market";

const STORAGE_KEY = "llm_selection";

export type LLMSelection = { provider: string; model: string };
// `pref`: the model-source preference the pick was made under; a pick from
// before the preference changed is dropped, so the new default applies.
type Saved = Partial<LLMSelection> & { pref?: string | null };

function readSaved(): Saved | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Loads the providers/models the backend has configured and remembers the
// user's pick across reloads. `selection` is undefined until the list has
// loaded, in which case the backend falls back to its own default.
export function useLLMProvider() {
  const [providers, setProviders] = useState<LLMProviderOption[]>([]);
  const [selection, setSelectionState] = useState<LLMSelection | undefined>(undefined);
  // Why the default model can't be used (e.g. "own keys" chosen, no key on).
  const [problem, setProblem] = useState<string | null>(null);
  const [prefStamp, setPrefStamp] = useState<string | null>(null);

  // Bumped when the user adds/changes their own API keys, to refetch the list.
  const [version, setVersion] = useState(0);
  useEffect(() => {
    const bump = () => setVersion((v) => v + 1);
    window.addEventListener(MODELS_CHANGED, bump);
    return () => window.removeEventListener(MODELS_CHANGED, bump);
  }, []);

  useEffect(() => {
    let cancelled = false;
    api.getProviders()
      .then(({ providers, defaultProvider, defaultProblem, preference }) => {
        if (cancelled) return;
        const stamp = preference?.setAt ?? null;
        setPrefStamp(stamp);
        // Marketplace models are hidden while the marketplace is switched off.
        providers = SHOW_MARKETPLACE ? providers : providers.filter((p) => p.id !== MARKET_PROVIDER);
        setProviders(providers);

        // A saved pick can go stale if that key or model was removed from the backend config.
        const saved = readSaved();
        const savedProvider = providers.find((p) => p.id === saved?.provider);
        const sameChoice = (saved?.pref ?? null) === stamp;
        if (sameChoice && savedProvider && savedProvider.models.some((m) => m.id === saved?.model)) {
          setSelectionState({ provider: savedProvider.id, model: saved!.model! });
          setProblem(null);
          return;
        }
        // No silent switch to the app's models when the user's default is
        // unusable: no selection, and the problem is shown instead.
        const fallback = defaultProvider === null ? undefined : providers.find((p) => p.id === defaultProvider) ?? providers[0];
        setSelectionState(fallback ? { provider: fallback.id, model: fallback.defaultModel } : undefined);
        setProblem(fallback ? null : defaultProblem ?? (providers.length ? null : "No models are available."));
      })
      .catch((err) => console.error("Failed to load LLM providers:", err));
    return () => {
      cancelled = true;
    };
  }, [version]);

  const setSelection = (next: LLMSelection) => {
    setSelectionState(next);
    setProblem(null);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...next, pref: prefStamp }));
    } catch {
      // storage unavailable (private mode etc.) — the pick just won't persist
    }
  };

  return { providers, selection, setSelection, problem };
}

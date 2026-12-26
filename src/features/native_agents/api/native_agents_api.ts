import { BaseApi } from "@/shared/api/base_fetch";
import type { AgentFunction, CodeFunction, CodeFunctionDraft, FunctionDraft, HttpTestResult, RunPythonResult } from "@/features/agents/types";

export type NativeProvider = "anthropic" | "openai" | "deepseek";

export type NativeMcpServer = { name: string; url: string };

// An agent stored in Claude Managed Agents or the OpenAI Agents API, or a
// DeepSeek agent (run by this server).
export type NativeAgent = {
  id: string;
  provider: NativeProvider;
  remote_agent_id: string | null;
  remote_version: number | null;
  name: string;
  icon: string;
  description: string;
  instructions: string;
  model: string;
  web_search: boolean;
  code_sandbox: boolean;
  knowledge_base: boolean;
  browser: boolean;          // OpenAI computer use — ChatGPT agents only
  mcp_servers: NativeMcpServer[];
  // Made in the provider's console and linked here (managed there).
  imported?: boolean;
  // Which account it runs on: the app's provider account, or the user's own key.
  key_id?: string | null;
  account?: "app" | "own";
  key_label?: string | null;
  key_missing?: boolean;     // its key was removed or turned off: it can't run
  function_count: number;
  code_function_count: number;
  created_at: string;
  updated_at: string;
  // false when the other provider is switched on
  active: boolean;
};

export type NativeFunctions = {
  functions: AgentFunction[]; codeFunctions: CodeFunction[]; canWriteCode: boolean;
  // Why Python functions aren't offered: off on the server, or this email isn't an owner.
  codeAccess?: { enabled: boolean; email: string | null };
};

export type NativeAgentInput = Pick<NativeAgent,
  "provider" | "name" | "icon" | "description" | "instructions" | "model" | "web_search" | "code_sandbox" | "knowledge_base" | "browser" | "mcp_servers">;

// What a provider's agents can do (backend native_types.ts NativeFeatures).
export type NativeFeatures = {
  web: "search" | "fetch";          // fetch = read pages by URL only
  sandbox: "container" | "files";   // files = a file workspace, no code execution
  browser: boolean;
  import: boolean;                  // console agents can be linked
  attachments?: boolean;            // images and files from the chat reach the agent
  outputFiles?: boolean;            // files it saves come back as downloads
};

// Who pays: the app's provider account (app) and/or the user's own keys.
// A key's `models`: its own list (DeepSeek keys); null = the provider's list.
export type NativeAccounts = { app: boolean; keys: { id: string; label: string; models: string[] | null }[] };

export type NativeProviderInfo = {
  id: NativeProvider; label: string; models: string[]; features?: NativeFeatures;
  accounts?: NativeAccounts;
  defaultAccount?: string;   // "app" or a key id (from the user's model-source preference)
};

export type NativeOverview = {
  activeProvider: NativeProvider | null;
  canWriteCode: boolean;
  canImport?: boolean;
  canImportOnApp?: boolean;   // linking from the app's account: app owner only
  onlyOwnKeys?: boolean;      // the user chose to never use the app's models
  providers: NativeProviderInfo[];
  agents: NativeAgent[];
};

// Older servers don't send features: the two hosted providers' defaults.
export const featuresOf = (p?: NativeProviderInfo | null): NativeFeatures =>
  p?.features ?? (p?.id === "deepseek"
    ? { web: "fetch", sandbox: "files", browser: false, import: false, attachments: false, outputFiles: false }
    : { web: "search", sandbox: "container", browser: p?.id === "openai", import: false, attachments: true, outputFiles: true });

// Client for /api/native-agents (backend routes/native_agent_routes.ts).
class NativeAgentsApi extends BaseApi {
  constructor() {
    super(import.meta.env.VITE_API_URL);
  }

  overview() { return this.get<NativeOverview>("/native-agents"); }
  setActiveProvider(provider: NativeProvider) { return this.put<NativeOverview>("/native-agents/active-provider", { provider }); }
  // key_id: "app" = the app's provider account, a key id = the user's own key; omitted = their default.
  create(input: NativeAgentInput & { key_id?: string }) { return this.post<NativeAgent>("/native-agents", input); }
  update(id: string, input: NativeAgentInput) { return this.put<NativeAgent>(`/native-agents/${id}`, input); }
  remove(id: string) { return this.delete<void>(`/native-agents/${id}`); }
  // Link an agent made in the provider's console (from the app's account: owner only; from an own key: anyone), and pull its latest settings.
  importAgent(body: { provider: NativeProvider; remote_agent_id: string; code_sandbox?: boolean; key_id?: string }) { return this.post<NativeAgent>("/native-agents/import", body); }
  refresh(id: string) { return this.post<NativeAgent>(`/native-agents/${id}/refresh`, {}); }
  // Answer for the agent's hosted browser (allow a site / sign in / cancel).
  answerApproval(requestId: string, body: Record<string, unknown>) { return this.post<{ ok: true }>(`/native-agents/approvals/${encodeURIComponent(requestId)}`, body); }

  // Functions — same signatures as agentsApi so the function dialogs work unchanged.
  functions(agentId: string) { return this.get<NativeFunctions>(`/native-agents/${agentId}/functions`); }
  createFunction(agentId: string, fn: FunctionDraft) { return this.post<AgentFunction>(`/native-agents/${agentId}/functions`, fn); }
  updateFunction(agentId: string, id: string, fn: FunctionDraft) { return this.put<AgentFunction>(`/native-agents/${agentId}/functions/${id}`, fn); }
  deleteFunction(agentId: string, id: string) { return this.delete<void>(`/native-agents/${agentId}/functions/${id}`); }
  testFunction(agentId: string, fn: FunctionDraft, args: Record<string, unknown>, functionId?: string) {
    return this.post<HttpTestResult>(`/native-agents/${agentId}/functions/test`, { function: fn, args, functionId });
  }
  createCodeFunction(agentId: string, fn: CodeFunctionDraft) { return this.post<CodeFunction>(`/native-agents/${agentId}/code-functions`, fn); }
  updateCodeFunction(agentId: string, id: string, fn: Partial<CodeFunctionDraft>) { return this.put<CodeFunction>(`/native-agents/${agentId}/code-functions/${id}`, fn); }
  deleteCodeFunction(agentId: string, id: string) { return this.delete<void>(`/native-agents/${agentId}/code-functions/${id}`); }
  testCodeFunction(agentId: string, fn: CodeFunctionDraft, args: Record<string, unknown>, functionId?: string) {
    return this.post<RunPythonResult>(`/native-agents/${agentId}/code-functions/test`, { function: fn, args, functionId });
  }
}

export const nativeAgentsApi = new NativeAgentsApi();

export const PROVIDERS: NativeProvider[] = ["anthropic", "openai", "deepseek"];
export const PROVIDER_LABEL: Record<NativeProvider, string> = { anthropic: "Claude", openai: "ChatGPT", deepseek: "DeepSeek" };
export const PLATFORM_LABEL: Record<NativeProvider, string> = { anthropic: "Claude Managed Agents", openai: "OpenAI Agents API", deepseek: "Owl Bot (DeepSeek models)" };
export const PROVIDER_KEY: Record<NativeProvider, string> = { anthropic: "ANTHROPIC_API_KEY", openai: "OPENAI_API_KEY", deepseek: "DEEPSEEK_API_KEY" };

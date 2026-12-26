import { BaseApi } from "@/shared/api/base_fetch";

// ── Custom apps (backend core/apps) ──
export type AppTarget = { target_type: "agent" | "studio"; target_id: string };
// "react": `js` is the component's source and `html` is empty.
export type AppKind = "html" | "react";
export type AppCode = { kind: AppKind; html: string; css: string; js: string };
export type AppInput = AppTarget & AppCode & { name: string; description: string; slug: string };
export type CustomApp = AppInput & { id: string; created_at: string; updated_at: string };
export type AppSummary = Omit<CustomApp, "html" | "css" | "js"> & { target_name: string | null };

// An agent answers directly; an Agent Studio run is followed by its id.
export type AppRunStart =
  | { status: "succeeded" | "failed"; output: string; error: string | null }
  | { status: string; run_id: number };

// Client for /api/apps (backend routes/app_routes.ts).
class AppsApi extends BaseApi {
  constructor() {
    super(import.meta.env.VITE_API_URL);
  }

  async list() { return (await this.get<{ apps: AppSummary[] }>("/apps")).apps; }
  getApp(id: string) { return this.get<CustomApp>(`/apps/${encodeURIComponent(id)}`); }
  open(slug: string) { return this.get<CustomApp>(`/apps/open/${encodeURIComponent(slug)}`); }
  create(input: AppInput) { return this.post<CustomApp>("/apps", input); }
  update(id: string, input: AppInput) { return this.put<CustomApp>(`/apps/${encodeURIComponent(id)}`, input); }
  remove(id: string) { return this.delete<void>(`/apps/${encodeURIComponent(id)}`); }
  // Aborting the signal (page closed) also stops the agent.
  run(id: string, input: unknown, signal: AbortSignal) {
    return this.request<AppRunStart>(`/apps/${encodeURIComponent(id)}/run`, { method: "POST", body: JSON.stringify({ input }), signal });
  }
  // The editor's preview: the chosen agent or project, saved or not.
  previewRun(target: AppTarget, input: unknown, signal: AbortSignal) {
    return this.request<AppRunStart>("/apps/preview/run", { method: "POST", body: JSON.stringify({ ...target, input }), signal });
  }
}

export const appsApi = new AppsApi();

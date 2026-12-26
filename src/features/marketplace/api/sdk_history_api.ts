import { BaseApi } from "@/shared/api/base_fetch";

// Conversations made through the Owl Bot SDK (backend routes/api_history_routes.ts,
// mounted at /api/sdk-history for the signed-in user).
export type SdkConversation = {
  id: string;
  title: string;
  agent: { id: string; type: "agent" | "provider_agent"; name: string | null } | null;
  api_key_id: string | null;
  created_at: string;
  updated_at: string;
};
export type SdkHistoryPage = { conversations: SdkConversation[]; next_cursor: string | null };
export type SdkHistoryFilter = { keyId?: string; since?: string; until?: string };
export type BulkFormat = "jsonl" | "csv" | "json" | "md";

class SdkHistoryApi extends BaseApi {
  constructor() {
    super(import.meta.env.VITE_API_URL);
  }

  list(o: SdkHistoryFilter & { cursor?: string; limit?: number } = {}) {
    return this.get<SdkHistoryPage>("/sdk-history", { limit: o.limit ?? 20, cursor: o.cursor, api_key: o.keyId, since: o.since, until: o.until });
  }

  remove(id: string) { return this.delete<void>(`/sdk-history/${encodeURIComponent(id)}`); }

  exportOne(id: string, format: "md" | "json") {
    return this.save(`/sdk-history/${encodeURIComponent(id)}/export${this.buildQuery({ format })}`, `conversation.${format}`);
  }

  exportAll(format: BulkFormat, f: SdkHistoryFilter = {}) {
    return this.save(`/sdk-history/export${this.buildQuery({ format, api_key: f.keyId, since: f.since, until: f.until })}`, `owlbot-sdk-history.${format}`);
  }

  // Authenticated download (a plain link can't carry the token), saved under
  // the server's filename.
  private async save(path: string, fallback: string): Promise<void> {
    const { Authorization } = await this.getHeader();
    const res = await fetch(`${this.baseUrl}${path}`, { headers: { Authorization } });
    if (!res.ok) {
      let message = "Download failed";
      try { const j = await res.json(); message = j?.error?.message ?? j?.message ?? message; } catch { /* not JSON */ }
      throw new Error(message);
    }
    const filename = /filename="([^"]+)"/i.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? fallback;
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }
}

export const sdkHistoryApi = new SdkHistoryApi();

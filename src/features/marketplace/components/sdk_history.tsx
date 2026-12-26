import { useCallback, useEffect, useState } from "react";
import { Download, LoaderCircle, Trash2 } from "lucide-react";
import { Button, ConfirmDialog } from "@/shared/ui/ui";
import { errorText, type DevKey } from "@/features/marketplace/api/market_api";
import { sdkHistoryApi, type BulkFormat, type SdkConversation, type SdkHistoryFilter } from "@/features/marketplace/api/sdk_history_api";

const fmtWhen = (iso: string) => new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

const BULK: { id: BulkFormat; label: string }[] = [
  { id: "jsonl", label: "JSONL (one conversation per line)" },
  { id: "csv", label: "CSV (one message per row)" },
  { id: "json", label: "JSON" },
  { id: "md", label: "Markdown" },
];

// "SDK history" on the Developer API page: conversations made with the SDK
// (kept out of the chat list), to download or delete.
export const SdkHistory = ({ keys, onError }: { keys: DevKey[] | null; onError: (message: string | null) => void }) => {
  const [items, setItems] = useState<SdkConversation[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [filter, setFilter] = useState<SdkHistoryFilter>({});
  const [format, setFormat] = useState<BulkFormat>("jsonl");
  const [busy, setBusy] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<SdkConversation | null>(null);

  const load = useCallback(async (cursor?: string) => {
    setBusy(cursor ? "more" : "load");
    try {
      const page = await sdkHistoryApi.list({ ...filter, cursor });
      setItems((list) => (cursor ? [...(list ?? []), ...page.conversations] : page.conversations));
      setNext(page.next_cursor);
    } catch (e) {
      onError(errorText(e));
      setItems((list) => list ?? []);
    } finally {
      setBusy(null);
    }
  }, [filter, onError]);

  useEffect(() => { void load(); }, [load]);

  const run = async (id: string, fn: () => Promise<void>) => {
    setBusy(id);
    onError(null);
    try { await fn(); } catch (e) { onError(errorText(e)); } finally { setBusy(null); }
  };

  const remove = () => deleting && run(`del:${deleting.id}`, async () => {
    await sdkHistoryApi.remove(deleting.id);
    setItems((list) => list?.filter((c) => c.id !== deleting.id) ?? null);
    setDeleting(null);
  });

  const keyName = (id: string | null) => (id ? keys?.find((k) => k.id === id)?.name ?? "Deleted key" : "—");

  return (
    <section className="ag_section">
      <div className="mk_api_head">
        <h2 className="mk_h2">SDK history</h2>
        <div className="mk_history_actions">
          <select className="ag_input" value={format} onChange={(e) => setFormat(e.target.value as BulkFormat)} aria-label="Download format">
            {BULK.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
          <Button onClick={() => void run("all", () => sdkHistoryApi.exportAll(format, filter))} busy={busy === "all"} disabled={!items?.length}>
            <Download size={15} /> Download all
          </Button>
        </div>
      </div>
      <p className="ag_muted ag_small">Conversations your code had through the SDK. They don't appear in your chat list. Downloads include every message and the files agents made (by id, for <code className="mk_mono">owl.files.download</code>).</p>
      <div className="mk_history_filters">
        <select className="ag_input" value={filter.keyId ?? ""} onChange={(e) => setFilter((f) => ({ ...f, keyId: e.target.value || undefined }))} aria-label="Filter by key">
          <option value="">All keys</option>
          {keys?.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
        </select>
        <label className="ag_small ag_muted">From <input type="date" className="ag_input" value={filter.since?.slice(0, 10) ?? ""} onChange={(e) => setFilter((f) => ({ ...f, since: e.target.value || undefined }))} /></label>
        <label className="ag_small ag_muted">To <input type="date" className="ag_input" value={filter.until?.slice(0, 10) ?? ""} onChange={(e) => setFilter((f) => ({ ...f, until: e.target.value ? `${e.target.value}T23:59:59.999Z` : undefined }))} /></label>
      </div>

      {!items ? (
        <div className="st_loading"><LoaderCircle size={18} className="spin" /> Loading…</div>
      ) : items.length ? (
        <div className="mk_table_wrap">
          <table className="mk_table">
            <thead><tr><th>Conversation</th><th>Agent</th><th>Key</th><th>Last message</th><th /></tr></thead>
            <tbody>
              {items.map((c) => (
                <tr key={c.id}>
                  <td title={c.id}>{c.title || "Untitled"}</td>
                  <td className="ag_muted">{c.agent ? c.agent.name ?? "Deleted agent" : "Model"}</td>
                  <td className="ag_muted">{keyName(c.api_key_id)}</td>
                  <td>{fmtWhen(c.updated_at)}</td>
                  <td className="mk_row_actions">
                    <button type="button" className="mk_icon_btn" disabled={busy === `md:${c.id}`} onClick={() => void run(`md:${c.id}`, () => sdkHistoryApi.exportOne(c.id, "md"))} title="Download as Markdown" aria-label={`Download ${c.title} as Markdown`}>
                      {busy === `md:${c.id}` ? <LoaderCircle size={14} className="spin" /> : <Download size={15} />}<span className="ag_small">MD</span>
                    </button>
                    <button type="button" className="mk_icon_btn" disabled={busy === `json:${c.id}`} onClick={() => void run(`json:${c.id}`, () => sdkHistoryApi.exportOne(c.id, "json"))} title="Download as JSON" aria-label={`Download ${c.title} as JSON`}>
                      {busy === `json:${c.id}` ? <LoaderCircle size={14} className="spin" /> : <Download size={15} />}<span className="ag_small">JSON</span>
                    </button>
                    <button type="button" className="mk_icon_btn" onClick={() => setDeleting(c)} title="Delete conversation" aria-label={`Delete ${c.title}`}><Trash2 size={15} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="ag_muted">{filter.keyId || filter.since || filter.until ? "No SDK conversations match these filters." : "No SDK conversations yet. They show up here once your code calls owl.call or owl.agents.run."}</p>}
      {next && <Button variant="ghost" onClick={() => void load(next)} busy={busy === "more"}>Load more</Button>}

      {deleting && (
        <ConfirmDialog
          title={`Delete "${deleting.title || "this conversation"}"?`}
          message="Its messages are deleted for good, and the SDK can't continue it any more."
          confirmLabel="Delete"
          onConfirm={() => void remove()}
          onCancel={() => setDeleting(null)}
          busy={busy === `del:${deleting.id}`}
        />
      )}
    </section>
  );
};

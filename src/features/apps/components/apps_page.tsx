import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AppWindow, ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { appsApi, type AppSummary } from "@/features/apps/api/apps_api";
import { Button, ConfirmDialog } from "@/shared/ui/ui";

// Custom apps: pages the user writes, each connected to an agent or project.
export const AppsPage = () => {
  const navigate = useNavigate();
  const [apps, setApps] = useState<AppSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<AppSummary | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    appsApi.list().then(setApps).catch((e) => setError(e instanceof Error ? e.message : "Couldn't load your apps"));
  }, []);

  const confirmDelete = async () => {
    if (!deleting) return;
    setBusy(true);
    try {
      await appsApi.remove(deleting.id);
      setApps((list) => (list ?? []).filter((a) => a.id !== deleting.id));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't delete");
    } finally {
      setDeleting(null);
      setBusy(false);
    }
  };

  return (
    <div className="ag_page">
      <header className="ag_page__header">
        <div>
          <h1 className="ag_page__title">Apps</h1>
          <p className="ag_page__subtitle">Write your own page for an agent or Agent Studio project, and open it at an address you choose. Only you can open your apps.</p>
        </div>
        <Button variant="primary" onClick={() => navigate("/apps/new")}><Plus size={16} /> New app</Button>
      </header>

      {error && <div className="ag_error" role="alert">{error}</div>}
      {apps === null && !error && <div className="ag_grid">{[0, 1].map((i) => <div key={i} className="ag_card ag_card--skeleton" />)}</div>}
      {apps?.length === 0 && (
        <div className="ag_empty">
          <span className="ag_empty__icon"><AppWindow size={22} /></span>
          <h2>No apps yet</h2>
          <p>A new app starts with a working form that you can change.</p>
        </div>
      )}
      {!!apps?.length && (
        <div className="ag_grid">
          {apps.map((a) => (
            <article key={a.id} className="ag_card">
              <h3 className="ag_card__name">{a.name}</h3>
              <p className="ag_mono ag_muted">/{a.slug}</p>
              <div className="ag_card__chips">
                <span className="ag_chip ag_chip--accent">{a.kind === "react" ? "React" : "HTML"}</span>
                <span className="ag_chip">{a.target_name ?? `${a.target_type === "agent" ? "Agent" : "Project"} no longer available`}</span>
              </div>
              <div className="ag_card__footer">
                <button type="button" className="ag_icon_btn" aria-label={`Delete ${a.name}`} title="Delete" onClick={() => setDeleting(a)}><Trash2 size={16} /></button>
                <div className="ag_card__actions">
                  <Button onClick={() => navigate(`/apps/${a.id}`)}><Pencil size={14} /> Edit</Button>
                  <a className="ag_btn ag_btn--primary ca_link" href={`/${a.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open</a>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {deleting && (
        <ConfirmDialog
          title={`Delete “${deleting.name}”?`}
          message={`Its code is deleted and /${deleting.slug} stops working. The agent or project it talks to stays.`}
          confirmLabel="Delete app"
          busy={busy}
          onConfirm={() => void confirmDelete()}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
};

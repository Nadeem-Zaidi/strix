import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { appsApi, type CustomApp } from "@/features/apps/api/apps_api";
import { AppFrame } from "@/features/apps/components/app_frame";
import { OwlLoader } from "@/shared/ui/owl_loader";

const OpenApp = ({ app }: { app: CustomApp }) => {
  const start = useCallback((input: unknown, signal: AbortSignal) => appsApi.run(app.id, input, signal), [app.id]);
  useEffect(() => {
    const before = document.title;
    document.title = app.name;
    return () => { document.title = before; };
  }, [app.name]);
  return <div className="ca_viewer"><AppFrame code={app} title={app.name} start={start} /></div>;
};

const LoadApp = ({ slug }: { slug: string }) => {
  const [app, setApp] = useState<CustomApp | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let current = true;
    appsApi.open(slug)
      .then((a) => { if (current) setApp(a); })
      .catch((e) => { if (current) setError(e instanceof Error ? e.message : "Couldn't open this page"); });
    return () => { current = false; };
  }, [slug]);

  if (app) return <OpenApp app={app} />;
  if (!error) return <OwlLoader />;
  const missing = error === "App not found";
  return (
    <main className="ca_missing">
      <h1>{missing ? "Nothing here" : "Couldn't open this app"}</h1>
      <p className="ag_muted">{missing ? `You don't have an app or page at /${slug}.` : error}</p>
      <p><Link to="/apps">Your apps</Link> · <Link to="/chathome">Chat</Link></p>
    </main>
  );
};

// /<address>: one of the user's custom apps, full page. App.tsx matches every
// other page first, so this also catches unknown addresses.
export const AppViewer = () => {
  const { slug = "" } = useParams();
  return <LoadApp key={slug} slug={slug} />;
};

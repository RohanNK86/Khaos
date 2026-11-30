import { redirect } from "next/navigation";
import { ActionForm } from "../../../components/ActionForm";
import { HubBar, NeedsApi } from "../../../components/hub";
import { Card, PageHeader } from "../../../components/ui";
import { hub, hubMe } from "../../../lib/hub";
import { publicApiUrl, requestSource } from "../../../lib/server";
import { devLogin } from "../actions";

export default async function HubLogin({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const source = await requestSource();
  if (source.mock) return <NeedsApi />;
  if (await hubMe()) redirect("/hub/me");
  const config = await hub.authConfig();
  return (
    <>
      <HubBar active="/hub/login" />
      <PageHeader title="Sign in to the MCPify Hub" subtitle="Publish tools, star and install them, earn credits." />
      {error && <p className="card mb-4 bg-red-200">{error}</p>}
      <div className="grid max-w-3xl gap-6">
        {config.github && (
          <Card>
            <a href={`${publicApiUrl()}/hub/auth/github`} className="btn btn-primary text-xl no-underline">
              Sign in with GitHub
            </a>
            <p className="mt-3 text-sm">We only read your public GitHub profile (name, login, avatar). Nothing is posted to GitHub.</p>
          </Card>
        )}
        {config.dev && (
          <Card title="Local sign-in (demo laptops)">
            <p className="mb-3 text-sm">GitHub sign-in is not configured on this machine, so you can pick a name. In local mode every user is a maintainer.</p>
            <ActionForm action={devLogin} hidden={{}} label="Sign in" variant="btn-primary">
              <input name="login" required pattern="[a-zA-Z0-9][a-zA-Z0-9-]{0,38}" placeholder="your-name" className="input" />
            </ActionForm>
          </Card>
        )}
        {!config.github && !config.dev && <p className="card">Sign-in is turned off on this server.</p>}
      </div>
    </>
  );
}

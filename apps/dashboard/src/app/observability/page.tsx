import { ObservabilityLive } from "../../components/ObservabilityLive";
import { PageHeader } from "../../components/ui";

export default function ObservabilityPage() {
  return (
    <>
      <PageHeader
        title="Observability"
        subtitle="Live traffic, errors, latency and active users, measured from real requests to the portals, this dashboard and the API. Refreshes every 2 seconds."
      />
      <ObservabilityLive />
    </>
  );
}

import { WeatherBoard } from "../../components/autopilot/WeatherBoard";
import { PageHeader } from "../../components/ui";
import { requestSource } from "../../lib/server";

export const metadata = { title: "Portal Weather · MCPify" };

export default async function WeatherPage() {
  const { client } = await requestSource();
  return (
    <>
      <PageHeader
        title="Portal Weather"
        subtitle="Canary dry runs of every tool. A small portal change is repaired before a citizen meets it; a big one is flagged for a human. Nothing is ever sent."
      />
      <WeatherBoard initial={await client.watchdog()} />
    </>
  );
}

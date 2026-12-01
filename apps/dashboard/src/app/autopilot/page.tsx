import { MissionControl } from "../../components/autopilot/MissionControl";
import { personas } from "../../lib/fixtures";
import { MCP_LIVE_URL, requestSource } from "../../lib/server";

export const metadata = { title: "Mission Control · MCPify Autopilot" };

export default async function AutopilotPage() {
  const { mock } = await requestSource();
  return (
    <div className="w-full">
      <div className="mb-6 flex animate-panel-in flex-wrap items-end justify-between gap-3 border-b border-ink pb-5">
        <div>
          <h1 className="text-[clamp(2.4rem,4.5vw,3.6rem)]">Mission Control</h1>
          <p className="mt-2 text-base text-neutral-700">Agents fill. Humans seal. One recording serves every citizen.</p>
        </div>
        <div className="flex gap-2">
          {mock && <span className="badge bg-yellow-200">mock API</span>}
          <span className="badge bg-white">synthetic people · demo amounts</span>
        </div>
      </div>
      <MissionControl personas={personas()} liveUrl={MCP_LIVE_URL} />
    </div>
  );
}

import { MissionControl } from "../../components/autopilot/MissionControl";
import { personas } from "../../lib/fixtures";
import { MCP_LIVE_URL, requestSource } from "../../lib/server";

export const metadata = { title: "Mission Control · MCPify Autopilot" };

export default async function AutopilotPage() {
  const { mock } = await requestSource();
  return (
    <div className="relative left-1/2 w-[min(1880px,calc(100vw-2rem))] -translate-x-1/2">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-5xl">Mission Control</h1>
          <p className="mt-1 text-xl">Agents fill. Humans seal. One recording serves every citizen.</p>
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

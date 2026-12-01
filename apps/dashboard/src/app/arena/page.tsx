import { Arena } from "../../components/autopilot/Arena";
import { PageHeader } from "../../components/ui";
import { labState } from "../../lib/lab";
import { requestSource } from "../../lib/server";

export const metadata = { title: "Injection Arena · MCPify" };

export default async function ArenaPage() {
  const { client } = await requestSource();
  const [lab, seal] = await Promise.all([labState().catch(() => null), client.sealStatus()]);
  return (
    <>
      <PageHeader
        title="Injection Arena"
        subtitle="Hide instructions in the portal, add a fake Submit button, then run the agent. MCPify fills the same verified values, reports the attack, and still waits for the person's seal."
      />
      <Arena initial={lab} sealOn={seal.enabled} />
    </>
  );
}

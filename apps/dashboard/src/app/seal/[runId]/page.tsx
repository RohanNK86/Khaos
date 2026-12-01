import { SealApprove } from "../../../components/SealApprove";
import { getRunDetail } from "../../../lib/runs";
import { orNotFound, requestSource } from "../../../lib/server";

export const metadata = { title: "Human Seal · MCPify" };

export default async function SealPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const { client } = await requestSource();
  const [detail, status] = await Promise.all([orNotFound(getRunDetail(client, runId)), client.sealStatus()]);
  return (
    <>
      {/* the citizen's page: calm and focused, without the owner's navigation */}
      <style>{".site-header{display:none}"}</style>
      <SealApprove initial={detail} status={status} />
    </>
  );
}

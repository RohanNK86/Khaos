import { SealSetup } from "../../../components/SealSetup";
import { requestSource } from "../../../lib/server";

export const metadata = { title: "Set up your Human Seal · MCPify" };

export default async function SealSetupPage() {
  const { client } = await requestSource();
  return (
    <>
      {/* the citizen's page: calm and focused, without the owner's navigation */}
      <style>{".site-header{display:none}"}</style>
      <SealSetup initial={await client.sealStatus()} />
    </>
  );
}

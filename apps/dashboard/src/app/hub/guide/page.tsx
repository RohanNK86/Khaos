import Link from "next/link";
import { CopyButton } from "../../../components/CopyButton";
import { HubBar } from "../../../components/hub";
import { Card, PageHeader } from "../../../components/ui";
import { guideCommands, recordsAsDryRun, taskName } from "../../../lib/guide";
import { hubMe } from "../../../lib/hub";
import { publicApiUrl, requestSource } from "../../../lib/server";

function Command({ text }: { text: string }) {
  return (
    <div className="mt-2 flex flex-wrap items-start gap-3">
      <pre className="code min-w-0 flex-1 whitespace-pre-wrap break-all">{text}</pre>
      <CopyButton text={text} />
    </div>
  );
}

function Step({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card title={<span><span className="text-orange">{String(n).padStart(2, "0")}</span> · {title}</span>}>
      <div className="flex flex-col gap-3">{children}</div>
    </Card>
  );
}

/** Ideas per demo portal, so a first-timer has something real to record. */
const IDEAS: Record<string, string[]> = {
  scholarship: ["check_application_status", "apply_scholarship"],
  fees: ["check_dues", "download_fee_receipt"],
  buspass: ["check_pass_status", "renew_bus_pass"],
  shop: ["track_order", "cancel_order"],
};

/** "Make a tool": how anyone records a task, compiles it and publishes it to the Hub (the recorder runs on their laptop). */
export default async function HubGuide({ searchParams }: { searchParams: Promise<{ site?: string; task?: string }> }) {
  const q = await searchParams;
  const source = await requestSource();
  const [me, sites] = await Promise.all([source.mock ? undefined : hubMe(), source.client.listSites()]);
  const site = sites.find((s) => s.slug === q.site) ?? sites.find((s) => s.slug === "buspass") ?? sites[0];
  const task = taskName(q.task) || IDEAS[site?.slug ?? ""]?.[0] || "";
  const cmd = guideCommands({ apiUrl: publicApiUrl(), slug: site?.slug ?? "<site>", origin: site?.origin ?? "<start url>", task });

  return (
    <>
      <HubBar me={me} active="/hub/guide" />
      <PageHeader
        title="Make a tool"
        subtitle="Do a task once on a website. MCPify turns it into a checked tool that every agent can use, and you get the credit."
        actions={
          <Link href="/hub/publish" className="btn btn-primary no-underline">
            Already recorded? Publish →
          </Link>
        }
      />

      <div className="grid gap-6 lg:grid-cols-[3fr_2fr]">
        <div className="flex flex-col gap-6">
          <Step n={1} title="Set up once (about 5 minutes)">
            <p>
              You need <b>Node.js 22 or newer</b> and <b>Git</b> on a laptop (macOS, Linux or Windows). The recorder opens a normal Chromium
              window on your computer.
            </p>
            <Command text={cmd.setup} />
          </Step>

          <Step n={2} title="Pick the website and name the task">
            <form className="flex flex-wrap items-end gap-3">
              <label className="flex flex-col font-bold">
                Website
                <select name="site" defaultValue={site?.slug} className="input mt-1">
                  {sites.map((s) => (
                    <option key={s.id} value={s.slug}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex min-w-56 flex-1 flex-col font-bold">
                Task name (what the tool does)
                <input name="task" defaultValue={task} placeholder="check_pass_status" className="input mt-1 font-mono" />
              </label>
              <button className="btn">Update the commands</button>
            </form>
            {site && IDEAS[site.slug] && (
              <p className="text-sm text-neutral-700">
                Ideas for this demo portal:{" "}
                {IDEAS[site.slug]!.map((idea, i) => (
                  <span key={idea}>
                    {i > 0 && ", "}
                    <Link href={`/hub/guide?site=${site.slug}&task=${idea}`} className="font-mono underline">
                      {idea}
                    </Link>
                  </span>
                ))}
                . A website that is not listed yet: ask for it on the <Link href="/hub/requests" className="underline">request board</Link>.
              </p>
            )}
          </Step>

          <Step n={3} title="Record the task once">
            <p>
              A browser opens on <b>{site?.origin}</b>. Do the task normally with <b>dummy data</b>, then press <kbd>Ctrl</kbd>+
              <kbd>Shift</kbd>+<kbd>S</kbd> (or type <code>done</code> in the terminal).
            </p>
            <Command text={cmd.record} />
            <details className="text-sm">
              <summary className="cursor-pointer font-bold">Windows PowerShell</summary>
              <Command text={cmd.recordWindows} />
            </details>
            <ul className="list-inside list-disc text-sm text-neutral-700">
              {site && recordsAsDryRun(site.slug) ? (
                <li>
                  This is a <b>real website</b>, so the command has <code>--dry-run</code>: every submit is blocked and nothing is sent. Record up to
                  the first button that sends data, then stop.
                </li>
              ) : (
                <li>
                  This is a <b>demo portal</b> (fake data, nothing real happens), so forms submit normally and you can record the whole task. On real
                  websites the guide adds <code>--dry-run</code> automatically.
                </li>
              )}
              <li>Passwords, OTPs and CAPTCHAs are masked in the recording and never stored.</li>
              <li>The recorder prints the file it saved and uploads the recording to MCPify.</li>
            </ul>
          </Step>

          <Step n={4} title="Turn it into a draft tool">
            <p>Paste the file path the recorder printed. Each click and field becomes a step with a check; inputs become parameters.</p>
            <Command text={cmd.compile} />
            <p className="text-sm text-neutral-700">
              <code>--no-llm</code> works without any AI key. Leave it out if you have one: Claude Haiku then writes nicer step names.
            </p>
          </Step>

          <Step n={5} title="Publish it on the Hub">
            <ol className="list-inside list-decimal">
              <li>{me ? <>You are signed in as <b>@{me.user.login}</b>.</> : <><Link href="/hub/login" className="underline">Sign in</Link> to the Hub.</>}</li>
              <li>
                Open <Link href="/hub/publish" className="font-bold underline">Publish</Link>, pick your draft, write one line about it and fill in{" "}
                <b>example inputs</b> (dummy values).
              </li>
              <li>
                MCPify runs a <b>health check</b> right away: a dry run with your example inputs. Passing earns your first credits.
              </li>
            </ol>
          </Step>

          <Step n={6} title="After publishing">
            <ul className="list-inside list-disc">
              <li>New tools run as <b>dry runs only</b> until a maintainer verifies them.</li>
              <li>People star and install your tool into their own MCP; every star and accepted answer earns credits.</li>
              <li>
                The website changed? Record again and use <b>Propose fix</b> on your tool page: it becomes the next version.
              </li>
              <li>The website&apos;s owner can <b>add your tool to their website</b> as an official tool (+75 credits for you).</li>
            </ul>
          </Step>
        </div>

        <div className="flex flex-col gap-6">
          <Card title="Practise on the demo portals">
            <p className="mb-3">Fake websites (three public-service portals and an online store), safe to use with dummy data. Each has the messy parts real sites have.</p>
            <ul className="flex flex-col gap-2">
              {sites.map((s) => (
                <li key={s.id}>
                  <a href={s.origin} target="_blank" rel="noreferrer" className="font-bold underline">
                    {s.name}
                  </a>
                  <span className="block text-sm text-neutral-700">
                    Demo OTPs: <a href={`${s.origin}/phone`} target="_blank" rel="noreferrer" className="underline">{s.origin}/phone</a>
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-neutral-700">
              Want to see self-repair? Each portal&apos;s <code>/__lab</code> page moves fields and renames buttons on purpose; run your tool again
              and watch it heal (or stop safely).
            </p>
          </Card>

          <Card title="Tips for a clean recording">
            <ul className="list-inside list-disc">
              <li>One task per recording, from its first page to its last.</li>
              <li>Type values instead of picking from browser autofill.</li>
              <li>Don&apos;t wander: every click you make becomes a step.</li>
              <li>Stop before the final submit if you only want a dry-run tool; MCPify always asks the person before submitting anyway.</li>
              <li>Name the task by what it does: <code>check_pass_status</code>, not <code>test1</code>.</li>
            </ul>
          </Card>

          <Card title="Rules">
            <ul className="list-inside list-disc">
              <li>Dummy data only. Never record with your real Aadhaar, bank, card or passwords.</li>
              <li>Real government or third-party websites: dry runs only, at human pace, a few runs at most.</li>
              <li>If a website blocks automation, respect it: don&apos;t publish tools for it.</li>
            </ul>
          </Card>

          <Card title="Stuck?">
            <p>
              Ask on <Link href="/hub/questions" className="underline">Q&amp;A</Link> (tag it <code>recording</code>). The most wanted questions get
              an AI explainer video.
            </p>
          </Card>
        </div>
      </div>
    </>
  );
}

import { describe, expect, it } from "vitest";
import { guideCommands, recordsAsDryRun, repoUrl, taskName } from "./guide";

describe("Make a tool guide", () => {
  const base = { apiUrl: "https://api.mcpify.xyz", slug: "buspass", origin: "https://buspass.mcpify.xyz", repo: "https://example.com/mcpify.git" };

  it("records demo portals normally (their forms must submit) and real websites as a dry run", () => {
    const c = guideCommands({ ...base, task: "check_pass_status" });
    expect(c.record).toBe(
      "API_URL=https://api.mcpify.xyz pnpm --filter @mcpify/recorder record --site buspass --task check_pass_status --url https://buspass.mcpify.xyz",
    );
    const real = guideCommands({ ...base, slug: "indiapost", origin: "https://www.indiapost.gov.in", task: "calculate_postage" });
    expect(real.record).toMatch(/--url https:\/\/www\.indiapost\.gov\.in --dry-run$/);
    expect(recordsAsDryRun("scholarship")).toBe(false);
    expect(recordsAsDryRun("indiapost")).toBe(true);
    expect(c.recordWindows).toMatch(/^\$env:API_URL="https:\/\/api\.mcpify\.xyz"; pnpm --filter @mcpify\/recorder record /);
  });

  it("compiles without an AI key and clones the given repo", () => {
    const c = guideCommands({ ...base, task: "x" });
    expect(c.compile).toBe("API_URL=https://api.mcpify.xyz pnpm --filter @mcpify/compiler compile --recording <recording file printed by the recorder> --no-llm");
    expect(c.setup.split("\n")[0]).toBe("git clone https://example.com/mcpify.git mcpify && cd mcpify");
  });

  it("turns any typed task into a recorder-safe snake_case name", () => {
    expect(taskName("Check Pass Status!")).toBe("check_pass_status");
    expect(taskName("  renew-bus pass ")).toBe("renew_bus_pass");
    expect(taskName("123 go")).toBe("");
    expect(taskName("$(rm -rf /)")).toBe("rm_rf");
    expect(guideCommands({ ...base, task: "" }).record).toContain("--task <task_name>");
  });

  it("uses the public repo unless MCPIFY_REPO_URL says otherwise", () => {
    expect(repoUrl({})).toBe("https://github.com/RohanNK86/Khaos.git");
    expect(repoUrl({ MCPIFY_REPO_URL: "https://git.example/fork.git" })).toBe("https://git.example/fork.git");
  });
});

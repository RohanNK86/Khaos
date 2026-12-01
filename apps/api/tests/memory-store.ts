/** The part of Store the RunManager and receipts use, in memory: lets run/seal/cascade tests run without Postgres. */
import type { AuditEvent, Receipt, RepairProposal, Run, Site, Tool } from "@mcpify/contracts";
import type { Store } from "../src/store.js";

export class MemoryStore {
  runs = new Map<string, Run>();
  receipts: Receipt[] = [];
  repairs: RepairProposal[] = [];
  auditLog: Omit<AuditEvent, "id" | "at">[] = [];
  constructor(public sites: Site[] = [], public tools: Tool[] = []) {}

  async saveRun(r: Run) { this.runs.set(r.id, structuredClone(r)); }
  async getRun(id: string) { return this.runs.get(id); }
  async audit(e: Omit<AuditEvent, "id" | "at">) { this.auditLog.push(e); }
  async getSite(id: string) { return this.sites.find((s) => s.id === id); }
  async receiptOfRun(runId: string) { return this.receipts.find((r) => r.runId === runId); }
  async saveReceipt(r: Receipt) { this.receipts.push(r); }
  async latestReceipt() { return this.receipts.at(-1); }
  async receiptsOldestFirst() { return [...this.receipts]; }
  async latestTool(id: string) { return this.tools.filter((t) => t.id === id).sort((a, b) => b.version - a.version)[0]; }
  /** Latest version of each tool. */
  async listOfficialTools(f: { status?: string } = {}) {
    const latest = new Map<string, Tool>();
    for (const t of this.tools) if ((latest.get(t.id)?.version ?? 0) < t.version) latest.set(t.id, t);
    return [...latest.values()].filter((t) => !f.status || t.status === f.status);
  }
  async listSites() { return this.sites; }
  async listRepairs() { return [...this.repairs].reverse(); }
  async saveRepair(r: RepairProposal) { this.repairs = [...this.repairs.filter((x) => x.id !== r.id), r]; }
  async getRepair(id: string) { return this.repairs.find((r) => r.id === id); }
  async insertToolVersion(t: Tool) { this.tools.push(t); return t; }

  /** Typed as the real Store for code under test (only the methods above are used). */
  asStore(): Store {
    return this as unknown as Store;
  }
}

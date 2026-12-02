import { metricsMiddleware } from "../shared/metrics.js";
import express, { type Request, type Response } from "express";
import { attrs, esc, page } from "../shared/html.js";
import { labRouter } from "../shared/lab.js";
import { OTP_TTL_MS, newOtp, phoneHtml, type Sms } from "../shared/phone.js";
import { apiUrlOf, formRow, input, mc, ownerScript, portalCtx, submit, type PortalCtx } from "../shared/portal.js";
import { SessionStore } from "../shared/session.js";
import { ORDERS, REFUND_METHODS, RETURN_REASONS, rupees, type Item, type Order } from "./data.js";

const PORTAL = "Demo Bazaar Online Store (DEMO)";
const TAGLINE = "Everyday things, delivered (fictional store) · Orders and Returns";
const NAV: [string, string][] = [["/", "Home"], ["/track", "Track Order"], ["/return/1", "Return an Item"], ["/phone", "Phone (SMS)"]];
const HEAD_STYLE = "<style>.hdr{background:linear-gradient(#5b2a86,#3a1658)}.sec{background:#5b2a86}</style>";
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export interface ReturnRequest {
  returnId: string; orderId: string; customer: string; item: string; reason: string;
  pickupDate: string; refundMethod: string; refundAmount: number; createdAt: string; status: string;
}
interface Draft { orderId?: string; sku?: string; reason?: string; pickupDate?: string; refund?: string }
type Errors = Record<string, string>;

const today = () => new Date().toISOString().slice(0, 10);

export function createShopPortal(opts: { apiUrl?: string } = {}) {
  const app = express();
  const sessions = new SessionStore();
  const apiUrl = apiUrlOf(opts.apiUrl);
  let returns: ReturnRequest[] = [];
  let sms: Sms[] = [];
  let nextReturn = 101;
  let lastOtpSid = "";

  app.disable("x-powered-by");
  app.use(metricsMiddleware("shop"));
  app.use(labRouter({
    mutations: new Set<string>(),
    knownMutations: {},
    state: () => ({ mutations: [], applications: returns, returns }),
    reset: () => { returns = []; sms = []; nextReturn = 101; sessions.clear(); },
    otpFor: (sid) => (sessions.get(sid === "latest" ? lastOtpSid : sid)?.otp as { code: string } | undefined)?.code,
    captchaFor: () => undefined,
  }));
  app.use(sessions.middleware());
  app.use(express.urlencoded({ extended: false }));

  const render = (c: PortalCtx, title: string, body: string) =>
    page({ portalName: PORTAL, tagline: TAGLINE, title, body, nav: NAV, footer: "Demo Bazaar (fictional store)", banner: "DEMO STORE: not a real shop. No order, payment or delivery here is real. Built for MCPify testing.", extraHead: HEAD_STYLE + ownerScript(c, apiUrl, "shop") });
  const draftOf = (c: PortalCtx): Draft => (c.s.draft ??= {}) as Draft;
  const orderOf = (d: Draft): Order | undefined => (d.orderId ? ORDERS[d.orderId] : undefined);
  const itemOf = (d: Draft): Item | undefined => orderOf(d)?.items.find((i) => i.sku === d.sku);
  const err = (id: string, e?: string) => (e ? `<span class="error" id="${id}_err">${esc(e)}</span>` : "");
  const select = (c: PortalCtx, id: string, name: string, key: string, options: { value: string; label: string }[], chosen?: string) =>
    `<select ${attrs({ id, name, "data-mcpify": mc(c, key) })}><option value="">--Select--</option>${options
      .map((o) => `<option ${attrs({ value: o.value, selected: o.value === chosen })}>${esc(o.label)}</option>`)
      .join("")}</select>`;
  /** Guards a return step: `ready` says whether the earlier steps are done. */
  const step = (ready: (d: Draft) => boolean, fn: (c: PortalCtx, d: Draft, req: Request, res: Response) => void) => (req: Request, res: Response) => {
    const c = portalCtx(req, res);
    const d = draftOf(c);
    if (!ready(d)) { res.redirect(303, "/return/1"); return; }
    fn(c, d, req, res);
  };
  /** Order lookup shared by tracking and returns: the order id must match the mobile number it was placed with. */
  const findOrder = (orderId: string, mobile: string): Order | undefined => {
    const o = ORDERS[orderId];
    return o && o.mobile === mobile ? o : undefined;
  };

  app.get("/", (req, res) => {
    const c = portalCtx(req, res);
    res.send(render(c, "Home", `<div class="sec">Welcome to Demo Bazaar</div>
<p>Track your order or return an item within 30 days of delivery. Keep your order ID (on the order e-mail) and the mobile number you ordered with ready.</p>
<ul><li><a id="lnkTrack" href="/track">Track my order</a></li><li><a id="lnkReturn" href="/return/1">Return an item</a></li></ul>
<p style="color:#555">Sample order for testing: <b>DB-ORD-100245</b>, mobile <b>9876543210</b>.</p>`));
  });

  // ── track an order (read-only) ─────────────────────────────────────────────
  const statusOf = (orderId: string, o: Order): string => {
    const r = returns.filter((x) => x.orderId === orderId).at(-1);
    return r ? `${o.status}. Return ${r.returnId}: ${r.status}, pickup on ${r.pickupDate}` : o.status;
  };
  const trackForm = (c: PortalCtx, v: { orderId?: string; mobile?: string }, result = "") => render(c, "Track Order", `
<form method="post" action="/track" id="frmTrack"><div class="sec">Track Your Order</div>
<table class="frm">
${formRow("Order ID", "txtTrackOrderId", input(c, { id: "txtTrackOrderId", name: "orderId", key: "order_id", value: v.orderId, extra: { maxlength: 13, placeholder: "DB-ORD-000000" } }))}
${formRow("Mobile Number", "txtTrackMobile", input(c, { id: "txtTrackMobile", name: "mobile", key: "mobile", value: v.mobile, extra: { maxlength: 10 } }))}
</table><p>${submit(c, "btnTrack", "track", "Track Order")}</p></form>${result}`);

  app.get("/track", (req, res) => { res.send(trackForm(portalCtx(req, res), {})); });
  app.post("/track", (req, res) => {
    const c = portalCtx(req, res);
    const orderId = String(req.body.orderId ?? "").trim().toUpperCase();
    const mobile = String(req.body.mobile ?? "").trim();
    const o = findOrder(orderId, mobile);
    res.send(trackForm(c, { orderId, mobile }, o
      ? `<table class="frm"><tr><td class="lbl">Order</td><td>${esc(orderId)} (placed ${esc(o.placedOn)})</td></tr>
<tr><td class="lbl">Items</td><td>${o.items.map((i) => `${esc(i.name)} (${rupees(i.price)})`).join("<br/>")}</td></tr>
<tr><td class="lbl">Status</td><td><span id="lblOrderStatus" class="info">${esc(statusOf(orderId, o))}</span></td></tr></table>`
      : `<p><span id="lblOrderStatus" class="error">No order found for this order ID and mobile number.</span></p>`));
  });

  // ── return step 1: find the order ──────────────────────────────────────────
  const page1 = (c: PortalCtx, v: { orderId?: string; mobile?: string }, e = "") => render(c, "Return - Step 1", `
<form method="post" action="/return/1" id="frmReturn1"><div class="sec">Step 1 of 4 : Find Your Order</div>
<table class="frm">
${formRow("Order ID", "txtOrderId", input(c, { id: "txtOrderId", name: "orderId", key: "order_id", value: v.orderId, extra: { maxlength: 13, placeholder: "DB-ORD-000000" } }))}
${formRow("Mobile Number", "txtMobile", input(c, { id: "txtMobile", name: "mobile", key: "mobile", value: v.mobile, extra: { maxlength: 10 } }))}
</table>${err("lblFind", e)}<p>${submit(c, "btnNext1", "next_1", "Next")}</p></form>`);

  app.get("/return/1", (req, res) => { res.send(page1(portalCtx(req, res), {})); });
  app.post("/return/1", (req, res) => {
    const c = portalCtx(req, res);
    const orderId = String(req.body.orderId ?? "").trim().toUpperCase();
    const mobile = String(req.body.mobile ?? "").trim();
    const o = findOrder(orderId, mobile);
    if (!o) { res.send(page1(c, { orderId, mobile }, "No order found for this order ID and mobile number")); return; }
    if (!o.delivered) { res.send(page1(c, { orderId, mobile }, "This order has not been delivered yet. You can return it after delivery.")); return; }
    if (!o.returnable) { res.send(page1(c, { orderId, mobile }, "The 30-day return window for this order has closed.")); return; }
    c.s.draft = { orderId } satisfies Draft;
    res.redirect(303, "/return/2");
  });

  // ── step 2: item and reason ────────────────────────────────────────────────
  const page2 = (c: PortalCtx, d: Draft, e: Errors = {}) => {
    const o = orderOf(d)!;
    return render(c, "Return - Step 2", `
<form method="post" action="/return/2" id="frmReturn2"><div class="sec">Step 2 of 4 : Item and Reason</div>
<table class="frm"><tr><td class="lbl">Customer</td><td id="lblCustomer">${esc(o.customer)}</td></tr>
${formRow("Item to return", "ddlItem", select(c, "ddlItem", "item", "item", o.items.map((i) => ({ value: i.sku, label: i.name })), d.sku), e.item)}
${formRow("Reason", "ddlReason", select(c, "ddlReason", "reason", "reason", RETURN_REASONS.map((r) => ({ value: r, label: r })), d.reason), e.reason)}
</table><p>${submit(c, "btnNext2", "next_2", "Next")}</p></form>`);
  };

  app.get("/return/2", step((d) => !!orderOf(d), (c, d, _req, res) => { res.send(page2(c, d)); }));
  app.post("/return/2", step((d) => !!orderOf(d), (c, d, req, res) => {
    const v: Draft = { ...d, sku: String(req.body.item ?? ""), reason: String(req.body.reason ?? "") };
    const e: Errors = {};
    if (!itemOf(v)) e.item = "Please select the item to return";
    if (!(RETURN_REASONS as readonly string[]).includes(v.reason!)) e.reason = "Please select a reason";
    if (Object.keys(e).length) { res.send(page2(c, v, e)); return; }
    c.s.draft = v;
    res.redirect(303, "/return/3");
  }));

  // ── step 3: pickup and refund ──────────────────────────────────────────────
  const readyFor3 = (d: Draft) => !!itemOf(d) && !!d.reason;
  const page3 = (c: PortalCtx, d: Draft, e: Errors = {}) => render(c, "Return - Step 3", `
<form method="post" action="/return/3" id="frmReturn3"><div class="sec">Step 3 of 4 : Pickup and Refund</div>
<table class="frm"><tr><td class="lbl">Item</td><td>${esc(itemOf(d)!.name)} (${rupees(itemOf(d)!.price)})</td></tr>
${formRow("Pickup Date", "txtPickupDate", input(c, { id: "txtPickupDate", name: "pickupDate", key: "pickup_date", type: "date", value: d.pickupDate }), e.pickup)}
${formRow("Refund To", "ddlRefund", select(c, "ddlRefund", "refundMethod", "refund_method", REFUND_METHODS.map((r) => ({ value: r, label: r })), d.refund), e.refund)}
</table><p style="color:#555">Our courier picks the item up from your delivery address between 10 am and 6 pm.</p>
<p>${submit(c, "btnNext3", "next_3", "Next")}</p></form>`);

  app.get("/return/3", step(readyFor3, (c, d, _req, res) => { res.send(page3(c, d)); }));
  app.post("/return/3", step(readyFor3, (c, d, req, res) => {
    const v: Draft = { ...d, pickupDate: String(req.body.pickupDate ?? "").trim(), refund: String(req.body.refundMethod ?? "") };
    const e: Errors = {};
    if (!DATE.test(v.pickupDate!) || Number.isNaN(Date.parse(v.pickupDate!))) e.pickup = "Please enter a valid pickup date";
    else if (v.pickupDate! < today()) e.pickup = "The pickup date cannot be in the past";
    if (!(REFUND_METHODS as readonly string[]).includes(v.refund!)) e.refund = "Please choose where the refund goes";
    if (Object.keys(e).length) { res.send(page3(c, v, e)); return; }
    c.s.draft = v;
    res.redirect(303, "/return/4");
  }));

  // ── step 4: OTP and submit ─────────────────────────────────────────────────
  const readyFor4 = (d: Draft) => readyFor3(d) && !!d.pickupDate && !!d.refund;
  const page4 = (c: PortalCtx, d: Draft, e: Errors = {}) => {
    const otp = c.s.otp as { exp: number } | undefined;
    const sent = otp && otp.exp > Date.now() ? `<br/><span class="info" id="lblOtpMsg">OTP has been sent to your registered mobile number. It is valid for 5 minutes.</span>` : "";
    const item = itemOf(d)!;
    return render(c, "Return - Step 4", `<div class="sec">Step 4 of 4 : Verify and Submit</div>
<table class="frm"><tr><td class="lbl">Item</td><td>${esc(item.name)}</td></tr><tr><td class="lbl">Reason</td><td>${esc(d.reason)}</td></tr>
<tr><td class="lbl">Pickup</td><td>${esc(d.pickupDate)}</td></tr><tr><td class="lbl">Refund</td><td>${rupees(item.price)} to ${esc(d.refund)}</td></tr></table>
<form method="post" action="/return/4/send-otp" id="frmOtp"><table class="frm"><tr><td class="lbl">Mobile verification</td>
<td>An OTP will be sent to the mobile number ending <b>${esc(orderOf(d)!.mobile.slice(-4))}</b>.<br/><br/>${submit(c, "btnSendOtp", "send_otp", "Send OTP")}${sent}</td></tr></table></form>
<form method="post" action="/return/4" id="frmReturn4"><table class="frm">
${formRow("Enter OTP", "txtOtp", input(c, { id: "txtOtp", name: "otp", key: "otp", extra: { maxlength: 6, autocomplete: "off" } }), e.otp)}
</table><p>${submit(c, "btnSubmit", "submit_return", "Submit Return")}</p></form>`);
  };

  app.get("/return/4", step(readyFor4, (c, d, _req, res) => { res.send(page4(c, d)); }));
  app.post("/return/4/send-otp", step(readyFor4, (c, d, _req, res) => {
    const code = newOtp();
    c.s.otp = { code, exp: Date.now() + OTP_TTL_MS };
    lastOtpSid = c.sid;
    const to = orderOf(d)!.mobile;
    sms.unshift({ to, text: `${code} is your OTP to confirm a return on ${PORTAL}. Valid for 5 minutes. Do not share it with anyone.`, at: new Date().toISOString() });
    console.log(`[portal:shop] OTP for ******${to.slice(-4)}: ${code}`);
    res.redirect(303, "/return/4");
  }));
  app.post("/return/4", step(readyFor4, (c, d, req, res) => {
    const otp = c.s.otp as { code: string; exp: number } | undefined;
    const typed = String(req.body.otp ?? "").trim();
    const e = !otp ? "Please click Send OTP first" : otp.exp < Date.now() ? "OTP expired. Click Send OTP again" : typed !== otp.code ? "Invalid OTP" : "";
    if (e) { res.send(page4(c, d, { otp: e })); return; }
    const item = itemOf(d)!;
    const returnId = `DB-RET-2026-${String(nextReturn++).padStart(6, "0")}`;
    returns.push({
      returnId, orderId: d.orderId!, customer: orderOf(d)!.customer, item: item.name, reason: d.reason!, pickupDate: d.pickupDate!,
      refundMethod: d.refund!, refundAmount: item.price, createdAt: new Date().toISOString(), status: "Pickup scheduled",
    });
    c.s.lastReturn = returnId;
    delete c.s.draft;
    delete c.s.otp;
    res.redirect(303, "/return/done");
  }));

  app.get("/return/done", (req, res) => {
    const c = portalCtx(req, res);
    const r = returns.find((x) => x.returnId === c.s.lastReturn);
    if (!r) { res.redirect(303, "/"); return; }
    res.send(render(c, "Return Requested", `<div class="sec">Return Requested Successfully</div>
<p style="font-size:16px">Return ID: <b><span id="lblReturnId">${esc(r.returnId)}</span></b></p>
<table class="frm"><tr><td class="lbl">Item</td><td>${esc(r.item)}</td></tr><tr><td class="lbl">Pickup</td><td>${esc(r.pickupDate)}, 10 am to 6 pm</td></tr>
<tr><td class="lbl">Refund</td><td><span id="lblRefund">${rupees(r.refundAmount)}</span> to ${esc(r.refundMethod)} after pickup</td></tr>
<tr><td class="lbl">Status</td><td>${esc(r.status)}</td></tr></table>`));
  });

  app.get("/phone", (_req, res) => { res.send(phoneHtml(sms)); });
  return app;
}

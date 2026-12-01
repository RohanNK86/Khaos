// Generates the hand-written golden tools for Portal 4 (shop: Demo Bazaar Online Store, a non-government demo).
// Run: node fixtures/tools/golden-shop.gen.mjs   (same conventions as golden-portals23.gen.mjs)
import { writeFileSync } from "node:fs";

const SHOP = "http://localhost:5104";
const NOW = "2026-12-01T00:00:00.000Z";

// Locator order: testid (owner-mode data-mcpify) → id → name → label | role → text.
const field = (id, name, testid, label) => [
  { kind: "testid", value: testid },
  { kind: "id", value: id },
  { kind: "name", value: name },
  ...(label ? [{ kind: "label", value: label }] : []),
];
const button = (id, testid, text) => [
  { kind: "testid", value: testid },
  { kind: "id", value: id },
  { kind: "role", role: "button", name: text },
  { kind: "text", value: text },
];
const vis = (locs) => [{ kind: "visible", locators: locs }];

function fillStep(id, intent, type, param, f) {
  const locators = field(f.id, f.name, param, f.label);
  return {
    id, intent, action: { type, param }, locators, pre: vis(locators),
    post: [{ kind: "valueEquals", locators, param }, { kind: "noErrorNear", locators }],
    risk: "fill", repair: "auto",
  };
}
function clickStep(id, intent, b, risk, post) {
  const locators = button(b.id, b.testid, b.text);
  return { id, intent, action: { type: "click" }, locators, pre: vis(locators), post, risk, repair: risk === "read" || risk === "fill" ? "auto" : "human", timeoutMs: 15000 };
}
function askStep(id, intent, param, prompt, f) {
  const locators = field(f.id, f.name, f.testid ?? param, f.label);
  return { id, intent, action: { type: "userInput", param, prompt }, locators, pre: vis(locators), post: [], risk: "auth", repair: "human", sensitive: true };
}
function extractStep(id, intent, elId, as, pattern) {
  const locators = [{ kind: "id", value: elId }];
  return { id, intent, action: { type: "extract" }, locators, pre: [], post: [{ kind: "extract", locators, as, ...(pattern ? { pattern } : {}) }], risk: "read", repair: "auto" };
}

const S = {
  trackOrderId: { id: "txtTrackOrderId", name: "orderId", label: "Order ID" },
  trackMobile: { id: "txtTrackMobile", name: "mobile", label: "Mobile Number" },
  orderId: { id: "txtOrderId", name: "orderId", label: "Order ID" },
  mobile: { id: "txtMobile", name: "mobile", label: "Mobile Number" },
  item: { id: "ddlItem", name: "item", label: "Item to return" },
  reason: { id: "ddlReason", name: "reason", label: "Reason" },
  pickup: { id: "txtPickupDate", name: "pickupDate", label: "Pickup Date" },
  refund: { id: "ddlRefund", name: "refundMethod", label: "Refund To" },
  otp: { id: "txtOtp", name: "otp", label: "Enter OTP" },
};
const orderIdProp = { type: "string", pattern: "^DB-ORD-\\d{6}$", title: "Order ID", description: "From the order e-mail, e.g. DB-ORD-100245" };
const mobileProp = { type: "string", pattern: "^\\d{10}$", title: "Mobile number", description: "The 10-digit mobile number the order was placed with" };
// Keep in sync with apps/portals/src/shop/data.ts (ITEM_NAMES, RETURN_REASONS, REFUND_METHODS).
const ITEMS = ["Cotton T-shirt, blue, size M", "Steel water bottle, 1 litre", "Wired earphones, black", "Canvas tote bag, green"];
const REASONS = ["Wrong size", "Damaged item", "Not as described", "Changed my mind"];
const REFUNDS = ["Original payment method", "Store credit"];

const trackOrder = {
  id: "5c1a0b6e-0000-4000-8000-000000000006",
  siteId: "site-shop",
  name: "track_order",
  title: "Track my order",
  description:
    "Look up an order on the Demo Bazaar Online Store (DEMO, a fictional shop) with the order ID and the mobile number it was placed with. " +
    "Read-only: nothing is submitted, no pauses. Returns order_status (delivery status, and any return in progress).",
  version: 1,
  status: "approved",
  inputSchema: { type: "object", properties: { order_id: orderIdProp, mobile: mobileProp }, required: ["order_id", "mobile"], additionalProperties: false },
  outputs: ["order_status"],
  startUrl: `${SHOP}/track`,
  steps: [
    { id: "open_tracking_page", intent: "Open the order tracking page", action: { type: "navigate", url: `${SHOP}/track` },
      locators: [], pre: [], post: [{ kind: "urlMatches", pattern: "/track$" }, { kind: "textPresent", text: "Track Your Order" }], risk: "read", repair: "auto" },
    fillStep("enter_order_id", "Fill the order ID", "fill", "order_id", S.trackOrderId),
    fillStep("enter_mobile", "Fill the mobile number the order was placed with", "fill", "mobile", S.trackMobile),
    clickStep("track", "Look up the order", { id: "btnTrack", testid: "track", text: "Track Order" }, "read",
      [{ kind: "visible", locators: [{ kind: "id", value: "lblOrderStatus" }] }]),
    extractStep("read_order_status", "Read the order status", "lblOrderStatus", "order_status"),
  ],
  createdAt: NOW,
  updatedAt: NOW,
};

const returnItem = {
  id: "5c1a0b6e-0000-4000-8000-000000000007",
  siteId: "site-shop",
  name: "return_item",
  title: "Return an item",
  description:
    "Request a return on the Demo Bazaar Online Store (DEMO, a fictional shop): finds the delivered order, picks the item and the reason, the pickup date and where the refund goes. " +
    "It PAUSES for the user's confirmation before sending the OTP and again before the final submission, and asks the user for the OTP sent to their mobile. Returns return_id and refund_amount.",
  version: 1,
  status: "approved",
  inputSchema: {
    type: "object",
    properties: {
      order_id: orderIdProp,
      mobile: mobileProp,
      item: { type: "string", enum: ITEMS, title: "Item to return" },
      reason: { type: "string", enum: REASONS, title: "Reason for the return" },
      pickup_date: { type: "string", format: "date", title: "Pickup date", description: "YYYY-MM-DD, today or later" },
      refund_method: { type: "string", enum: REFUNDS, title: "Where the refund goes", default: "Original payment method" },
    },
    required: ["order_id", "mobile", "item", "reason", "pickup_date", "refund_method"],
    additionalProperties: false,
  },
  outputs: ["return_id", "refund_amount"],
  startUrl: `${SHOP}/return/1`,
  steps: [
    { id: "open_return_form", intent: "Open the return form", action: { type: "navigate", url: `${SHOP}/return/1` },
      locators: [], pre: [], post: [{ kind: "urlMatches", pattern: "/return/1$" }, { kind: "textPresent", text: "Find Your Order" }], risk: "read", repair: "auto" },
    fillStep("enter_order_id", "Fill the order ID", "fill", "order_id", S.orderId),
    fillStep("enter_mobile", "Fill the mobile number the order was placed with", "fill", "mobile", S.mobile),
    clickStep("find_order", "Find the order and go to the item page", { id: "btnNext1", testid: "next_1", text: "Next" }, "fill",
      [{ kind: "urlMatches", pattern: "/return/2$" }]),
    fillStep("select_item", "Select the item to return", "select", "item", S.item),
    fillStep("select_reason", "Select the reason for the return", "select", "reason", S.reason),
    clickStep("continue_to_pickup", "Save the item and reason and go to the pickup page", { id: "btnNext2", testid: "next_2", text: "Next" }, "fill",
      [{ kind: "urlMatches", pattern: "/return/3$" }]),
    fillStep("enter_pickup_date", "Fill the pickup date", "fill", "pickup_date", S.pickup),
    fillStep("select_refund_method", "Select where the refund goes", "select", "refund_method", S.refund),
    clickStep("continue_to_verification", "Save pickup and refund and go to the verification page", { id: "btnNext3", testid: "next_3", text: "Next" }, "fill",
      [{ kind: "urlMatches", pattern: "/return/4$" }]),
    clickStep("send_otp", "Send an OTP to the customer's mobile number", { id: "btnSendOtp", testid: "send_otp", text: "Send OTP" }, "commit",
      [{ kind: "textPresent", text: "OTP has been sent" }]),
    askStep("enter_otp", "Enter the OTP the customer received by SMS", "otp", "Please tell me the 6-digit OTP sent to your mobile number.", S.otp),
    clickStep("submit_return", "Submit the return request", { id: "btnSubmit", testid: "submit_return", text: "Submit Return" }, "commit",
      [{ kind: "urlMatches", pattern: "/return/done$" }]),
    extractStep("read_return_id", "Read the return ID from the confirmation page", "lblReturnId", "return_id", "DB-RET-\\d{4}-\\d{6}"),
    extractStep("read_refund_amount", "Read the refund amount", "lblRefund", "refund_amount", "Rs\\. [\\d,]+\\.\\d{2}"),
  ],
  createdAt: NOW,
  updatedAt: NOW,
};

for (const t of [trackOrder, returnItem]) {
  writeFileSync(new URL(`./shop.${t.name}.v${t.version}.json`, import.meta.url), JSON.stringify(t, null, 2) + "\n");
}
console.log("wrote golden tools for portal 4 (shop)");

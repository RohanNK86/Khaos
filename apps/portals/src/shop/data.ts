/** Fictional data for Portal 4, an online store (not a government site). Every person, order and price is made up. */
export interface Item { sku: string; name: string; price: number }
export interface Order {
  customer: string;
  mobile: string;
  placedOn: string;
  /** Delivered orders can be returned (within the return window); others cannot yet. */
  delivered: boolean;
  status: string;
  returnable: boolean;
  items: Item[];
}

export const ORDERS: Record<string, Order> = {
  "DB-ORD-100245": {
    customer: "Asha Demo", mobile: "9876543210", placedOn: "2026-11-20", delivered: true, returnable: true,
    status: "Delivered on 2026-11-24",
    items: [
      { sku: "TSH-M-BLU", name: "Cotton T-shirt, blue, size M", price: 499 },
      { sku: "BTL-1L-STL", name: "Steel water bottle, 1 litre", price: 349 },
    ],
  },
  "DB-ORD-100311": {
    customer: "Ravi Demo", mobile: "9876501234", placedOn: "2026-11-29", delivered: false, returnable: false,
    status: "Shipped: arriving by 2026-12-04",
    items: [{ sku: "EAR-WRD-BLK", name: "Wired earphones, black", price: 299 }],
  },
  "DB-ORD-100377": {
    customer: "Meera Demo", mobile: "9988776655", placedOn: "2026-09-02", delivered: true, returnable: false,
    status: "Delivered on 2026-09-06 (return window closed)",
    items: [{ sku: "BAG-CNV-GRN", name: "Canvas tote bag, green", price: 399 }],
  },
};

export const RETURN_REASONS = ["Wrong size", "Damaged item", "Not as described", "Changed my mind"] as const;
export const REFUND_METHODS = ["Original payment method", "Store credit"] as const;
/** Every item name across the demo orders (the tool's `item` choices). */
export const ITEM_NAMES = [...new Set(Object.values(ORDERS).flatMap((o) => o.items.map((i) => i.name)))];

export const rupees = (n: number) => `Rs. ${n.toLocaleString("en-IN")}.00`;

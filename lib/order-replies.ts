import type { Order } from "./db";

const STATUS_LINE: Record<string, string> = {
  PENDING: "⏳ Pending – waiting for review",
  ACCEPTED: "✅ Accepted – in production",
  COMPLETED: "🎉 Completed – production done",
  REJECTED: "❌ Rejected",
};

function statusLine(o: Order) {
  if (o.status === "REJECTED") {
    const why =
      o.reason === "TOO_BIG"
        ? "order is larger than our total stock"
        : o.reason === "ALLOCATED"
          ? "stock was used by other orders"
          : null;
    return why ? `❌ Rejected – ${why}` : STATUS_LINE.REJECTED;
  }
  return STATUS_LINE[o.status] ?? o.status;
}

export const statusReply = (orders: Order[]) =>
  orders
    .map((o) => `*Order #${o.id}* · 🔧 ${o.product} × ${o.quantity}\n${statusLine(o)}`)
    .join("\n\n");

export const quantityReply = (orders: Order[]) =>
  orders
    .map((o) => `You ordered *${o.quantity}* × ${o.product} (Order #${o.id})`)
    .join("\n");

const SHORT_STATUS: Record<string, string> = {
  PENDING: "⏳ Pending",
  ACCEPTED: "✅ Accepted",
  COMPLETED: "🎉 Completed",
  REJECTED: "❌ Rejected",
};

// One compact line per order. `orders` may hold max+1 rows to detect "more".
export const listReply = (orders: Order[], max: number, product?: string) => {
  const title = product ? `📋 *Your ${product} orders*` : "📋 *Your orders*";
  const lines = orders
    .slice(0, max)
    .map(
      (o) => `#${o.id} · ${o.product} × ${o.quantity} · ${SHORT_STATUS[o.status] ?? o.status}`,
    );
  const more = orders.length > max ? `\n\nShowing your latest ${max}.` : "";
  return `${title}\n\n${lines.join("\n")}${more}`;
};

export const noOrdersReply =(product?: string) =>
  product
    ? `You haven't ordered *${product}* yet. 🤔\nSend *Hi* to place an order.`
    : "You don't have any orders yet. 🤔\nSend *Hi* to place an order.";

export const orderNotFoundReply = (id: number) =>
  `I couldn't find Order #${id} on your number. 🤔`;

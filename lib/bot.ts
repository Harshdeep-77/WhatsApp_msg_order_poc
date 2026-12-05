import {
  clearSession,
  getOrderForPhone,
  getOrdersByPhone,
  getSession,
  getStock,
  insertOrder,
  setSession,
} from "./db";
import { parseMessage } from "./intent";
import {
  listReply,
  noOrdersReply,
  orderNotFoundReply,
  quantityReply,
  statusReply,
} from "./order-replies";
import { getProduct, listProducts } from "./repositories/product";
import { sendButtons, sendList, sendText } from "./whatsapp";

const COMPANY = "Edquest";

const sendProductList = (to: string, intro: string) => {
  const products = listProducts().slice(0, 10); // WhatsApp lists allow max 10 rows
  if (products.length === 0)
    return sendText(to, "Sorry, no products are available right now. 🙏");

  return sendList(
    to,
    `${intro}\n\nPlease choose a product 👇`,
    products.map((p) => ({ id: "p" + p.id, title: `${p.id}. ${p.name}` })),
  );
};

const askConfirm = (to: string, product: string, qty: number) =>
  sendButtons(to, `📋 *${product} × ${qty}*\nConfirm your order?`, [
    ["confirm", "✅ Confirm"],
    ["change", "✏️ Change"],
    ["cancel", "❌ Cancel"],
  ]);

// Free-text questions like "where is my order?" or "how many Inner Shaft did I
// order?". Returns true if the message was answered.
async function answerQuery(from: string, msg: string): Promise<boolean> {
  console.log("answerQuery:", { from, msg });
  const products = listProducts();
  const q = await parseMessage(msg, products);
  console.log("Parsed message:", q);
  if (!["ORDER_STATUS", "ORDER_QUANTITY", "ORDER_LIST"].includes(q.intent)) return false;

  const reply = q.intent === "ORDER_STATUS" ? statusReply : quantityReply;

  if (q.orderId && q.intent !== "ORDER_LIST") {
    const o = getOrderForPhone(q.orderId, from); // scoped to the sender
    await sendText(from, o ? reply([o]) : orderNotFoundReply(q.orderId));
    return true;
  }

  if (q.productMentioned && q.productId === null) {
    const names = products.map((p) => `• ${p.name}`).join("\n");
    await sendText(from, `I couldn't find that product. 🤔\nWe have:\n${names}`);
    return true;
  }

  const product = products.find((p) => p.id === q.productId);

  if (q.intent === "ORDER_LIST") {
    const MAX = 10;
    const all = getOrdersByPhone(from, product?.name, MAX + 1); // +1 to detect "more"
    await sendText(
      from,
      all.length ? listReply(all, MAX, product?.name) : noOrdersReply(product?.name),
    );
    return true;
  }

  const orders = getOrdersByPhone(from, product?.name);
  await sendText(from, orders.length ? reply(orders) : noOrdersReply(product?.name));
  return true;
}

// Flow: PRODUCT -> QTY -> CONFIRM -> order saved
export async function handleMessage(from: string, input: string) {
  const msg = input.trim();
  const s = getSession(from);
  console.log("message is ",msg)

  // A greeting always (re)starts the flow
  if (/^(hi+|hello|hey|menu|start)$/i.test(msg)) {
    setSession(from, "PRODUCT");
    return sendProductList(from, `👋 *Welcome to ${COMPANY}!*`);
  }

  if (s?.step === "PRODUCT") {
  const id = Number(msg.replace(/^p/i, ""));
  const product = Number.isInteger(id) ? getProduct(id) : undefined;
  if (!product || !product.active)
    return sendProductList(from, "⚠️ Sorry, that isn't a valid option.");
  setSession(from, "QTY", product.name);
  return sendText(
    from,
    `🔧 *${product.name}*\nHow many units do you need? (e.g. 50)`,
  );
}

  if (s?.step === "QTY" && s.product) {
    const qty = Number(msg);
    if (!/^\d+$/.test(msg) && (await answerQuery(from, msg)))
      return sendText(from, `Now, how many *${s.product}* do you need? (e.g. 50)`);
    if (!Number.isInteger(qty) || qty <= 0)
      return sendText(
        from,
        "⚠️ Please enter a valid quantity as a whole number, e.g. *50*.",
      );
    const available = getStock(s.product);
    if (qty > available)
      return sendText(
        from,
        `⚠️ Sorry, we only have ${available} units of ${s.product} in stock.\nPlease enter ${available} or less.`,
      );
    setSession(from, "CONFIRM", s.product, qty);
    return askConfirm(from, s.product, qty);
  }

  if (s?.step === "CONFIRM" && s.product && s.qty) {
    const a = msg.toLowerCase();
    if (a === "confirm" || a === "yes") {
      const order = insertOrder(from, s.product, s.qty);
      clearSession(from);
      return sendText(
        from,
        `🎉 *Order #${order.id} Placed!*\n🔧 ${order.product} × ${order.quantity}\n\n🔔 We'll notify you when production is done.\nThank you! 🙏`,
      );
    }
    if (a === "change") {
      setSession(from, "PRODUCT");
      return sendProductList(from, "No problem! Let's pick again.");
    }
    if (a === "cancel" || a === "no") {
      clearSession(from);
      return sendText(
        from,
        `❌ *Order cancelled.*\nSend *Hi* whenever you want to order again.\n\n— ${COMPANY}`,
      );
    }
    return askConfirm(from, s.product, s.qty);
  }

  // No active step: try to understand free text (order status / quantity).
  if (await answerQuery(from, msg)) return;

  return sendText(from, `👋 Hello from *${COMPANY}*!\nSend *Hi* to place an order.`);
}

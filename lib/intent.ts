import { GoogleGenAI, Type } from "@google/genai";

// Gemini only CLASSIFIES the message. It never sees order data; all lookups
// are done by our own code, scoped to the sender's phone number.
export type Intent = "ORDER_STATUS" | "ORDER_QUANTITY" | "PLACE_ORDER" | "ORDER_LIST" | "UNKNOWN";

export type ParsedMessage = {
  intent: Intent;
  productId: number | null; // id from the products table, or null
  productMentioned: boolean; // user named a product (even if we don't sell it)
  orderId: number | null; // e.g. "order #12"
};

const MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash-lite";
const TIMEOUT_MS = 8000;

const g = globalThis as unknown as { __gemini?: GoogleGenAI };
function client(): GoogleGenAI | null {
  if (!process.env.GEMINI_API_KEY) return null;
  return (g.__gemini ??= new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }));
}

const INTENTS: Intent[] = [
  "ORDER_STATUS",
  "ORDER_QUANTITY",
  "ORDER_LIST",
  "PLACE_ORDER",
  "UNKNOWN",
];

function systemPrompt(products: { id: number; name: string }[]) {
  const list = products.map((p) => `${p.id} = ${p.name}`).join(", ");
  return `You classify WhatsApp messages sent by customers to an order-taking bot. Messages may be English, Hindi or Hinglish, with typos.

Intents:
- ORDER_STATUS: asks where their order is / its status / is it ready / done / accepted.
- ORDER_QUANTITY: asks how many units they ordered.
- PLACE_ORDER: wants to buy / place a new order.
- ORDER_LIST: wants to see ALL / the full list / history of their orders (e.g. "show all my orders", "mere saare order").
- UNKNOWN: anything else.


Products (id = name): ${list}
If the message refers to one of these products (any spelling or nickname), return its numeric id as product_id, otherwise null.
Set product_mentioned to true if the user names any specific product at all, even one not in the list.
If the message names an order number (e.g. "order #12"), return it as order_id, otherwise null.
Return only JSON.`;
}

// Cheap fallback when Gemini is unavailable (no key, rate limit, timeout).
function keywordFallback(
  text: string,
  products: { id: number; name: string }[],
): ParsedMessage {
  const t = text.toLowerCase();
  const orderId = Number(/#\s*(\d+)/.exec(t)?.[1] ?? /order\s+(\d+)/.exec(t)?.[1]) || null;
  let intent: Intent = "UNKNOWN";
  if (/all (my )?orders?|my orders|order list|history|sab order|saare order|sare order/.test(t))
  intent = "ORDER_LIST";
  else if (/how many|quantity|qty|kitna|kitne/.test(t)) intent = "ORDER_QUANTITY";
  else if (/status|where|ready|done|pending|track|kab|kahan/.test(t)) intent = "ORDER_STATUS";
  // Exact product name inside the text, e.g. "Inner Shaft status".
  const product = products.find((p) => t.includes(p.name.toLowerCase()));
  return { intent, productId: product?.id ?? null, productMentioned: !!product, orderId };
}

// Gemini's free tier sometimes answers 503 (busy) or 429 (rate limit). Those
// are temporary, so retry once after a short pause before giving up.
const isTemporary = (e: unknown) => {
  const status = (e as { status?: number })?.status;
  return status === 503 || status === 429;
};

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    if (!isTemporary(e)) throw e;
    await new Promise((r) => setTimeout(r, 1500));
    return fn();
  }
}

export async function parseMessage(
  text: string,
  products: { id: number; name: string }[],
): Promise<ParsedMessage> {
  const ai = client();
  if (!ai) return keywordFallback(text, products);

  try {
    const res = await withRetry(() => Promise.race([
      ai.models.generateContent({
        model: MODEL,
        contents: text.slice(0, 500),
        config: {
          systemInstruction: systemPrompt(products),
          responseMimeType: "application/json",
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              intent: { type: Type.STRING, enum: INTENTS },
              product_id: { type: Type.INTEGER, nullable: true },
              order_id: { type: Type.INTEGER, nullable: true },
              product_mentioned: { type: Type.BOOLEAN },
            },
            required: ["intent"],
          },
          temperature: 0,
        },
      }),
      new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("Gemini timeout")), TIMEOUT_MS),
      ),
    ]));

    const raw = JSON.parse(res.text ?? "{}");
    const intent: Intent = INTENTS.includes(raw.intent) ? raw.intent : "UNKNOWN";
    // Never trust the model: accept only ids that really exist.
    const productId = products.some((p) => p.id === raw.product_id) ? raw.product_id : null;
    const orderId = Number.isInteger(raw.order_id) && raw.order_id > 0 ? raw.order_id : null;
    return { intent, productId, productMentioned: raw.product_mentioned === true, orderId };
  } catch (e) {
    console.error("Gemini failed, using keyword fallback:", e);
    return keywordFallback(text, products);
  }
}

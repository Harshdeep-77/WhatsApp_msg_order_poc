type Result = { value: { name: string; quantity: number } } | { error: string };

// Never trust incoming JSON: check every field before it reaches SQL.
export function parseNewProduct(body: unknown): Result {
  if (typeof body !== "object" || body === null)
    return { error: "Body must be a JSON object" };

  const { name, quantity = 0 } = body as { name?: unknown; quantity?: unknown };

  if (typeof name !== "string" || !name.trim())
    return { error: "name is required" };
  if (name.trim().length > 60)
    return { error: "name must be 60 characters or less" };

  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity < 0)
    return { error: "quantity must be a whole number, 0 or more" };

  return { value: { name: name.trim(), quantity } };
}

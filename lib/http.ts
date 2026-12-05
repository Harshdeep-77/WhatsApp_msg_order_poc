// One response shape for the whole API: { data } on success, { error } on failure.
export const ok = (data: unknown, status = 200) =>
  Response.json({ data }, { status });

export const fail = (message: string, status = 400) =>
  Response.json({ error: message }, { status });
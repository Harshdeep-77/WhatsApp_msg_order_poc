"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

// Adds a product through POST /api/products, then refreshes the server-rendered list.
export default function AddProductForm() {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(data.get("name") ?? ""),
          quantity: Number(data.get("quantity") || 0),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error ?? "Could not add product");
        return;
      }
      form.reset();
      router.refresh();
    } catch {
      setError("Network error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      onSubmit={onSubmit}
      className="mb-4 rounded-lg border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
    >
      <h2 className="mb-3 text-sm font-semibold">Add product</h2>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex-1 text-xs text-zinc-500">
          Name
          <input
            name="name"
            required
            maxLength={60}
            className="mt-1 w-full min-w-40 rounded border border-zinc-300 bg-transparent px-2 py-1.5 text-sm text-inherit dark:border-zinc-700"
          />
        </label>
        <label className="w-32 text-xs text-zinc-500">
          Initial stock
          <input
            type="number"
            name="quantity"
            min={0}
            step={1}
            defaultValue={0}
            className="mt-1 w-full rounded border border-zinc-300 bg-transparent px-2 py-1.5 text-sm tabular-nums text-inherit dark:border-zinc-700"
          />
        </label>
        <button
          type="submit"
          disabled={busy}
          className="rounded bg-zinc-800 px-4 py-1.5 text-sm text-white hover:bg-zinc-700 disabled:opacity-50 dark:bg-zinc-200 dark:text-zinc-900"
        >
          {busy ? "Adding…" : "Add product"}
        </button>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </form>
  );
}

import { db } from "@/lib/db";

export type Product = {
  id: number;
  name: string;
  quantity: number;
  active: number; // 0 = inactive, 1 = active
  created_at: string;
};


export function listProducts(): Product[] {
  return db
    .prepare("SELECT * FROM products WHERE active = 1 ORDER BY id")
    .all() as Product[];
}

export type ProductWithStatus = Product & {
  pending: number; // orders waiting for allocation
  accepted: number; // allocated, in production
  completed: number; // production done
  rejected: number;
};

// Products with live stock (the `stock` table is what allocation reduces) and
// how many orders / units sit in each status.
export function listProductsWithStatus(): ProductWithStatus[] {
  return db
    .prepare(
      `SELECT p.id, p.name, p.active, p.created_at,
              COALESCE(s.quantity, p.quantity) AS quantity,
              COALESCE(SUM(o.status = 'PENDING'), 0)   AS pending,
              COALESCE(SUM(o.status = 'ACCEPTED'), 0)  AS accepted,
              COALESCE(SUM(o.status = 'COMPLETED'), 0) AS completed,
              COALESCE(SUM(o.status = 'REJECTED'), 0)  AS rejected
         FROM products p
         LEFT JOIN stock s  ON s.product = p.name
         LEFT JOIN orders o ON o.product = p.name
        WHERE p.active = 1
        GROUP BY p.id
        ORDER BY p.id`,
    )
    .all() as ProductWithStatus[];
}

export function getProduct(id:number): Product | undefined {
  return db
    .prepare("SELECT * FROM products WHERE id = ?")
    .get(id) as Product | undefined;
}

export function getProductByName(name: string): Product | undefined {
  return db.prepare("SELECT * FROM products WHERE name = ?").get(name) as
    | Product
    | undefined;
}

export function createProduct(name: string, quantity: number): Product {
  const product = db
    .prepare("INSERT INTO products (name, quantity) VALUES (?, ?) RETURNING *")
    .get(name, quantity) as Product;
  // Keep the legacy stock table in sync until we remove it.
  db.prepare("INSERT OR IGNORE INTO stock (product, quantity) VALUES (?, ?)").run(
    name,
    quantity,
  );
  return product;
}
import {connection} from "next/server";
import {fail ,ok} from "@/lib/http";
import { parseNewProduct } from "@/lib/validators/product";
import {listProducts,createProduct,getProductByName} from "@/lib/repositories/product";



// GET /api/products
 export async function GET(){
    await connection();
    return ok(listProducts());
}


// POST /api/products
export async function POST(req: Request){
    const body = await req.json().catch(()=>null);
    const parsed = parseNewProduct(body);
    if ("error" in parsed) return fail(parsed.error, 400);

    if (getProductByName(parsed.value.name))
    return fail("Product already exists", 409);

  return ok(createProduct(parsed.value.name, parsed.value.quantity), 201);
}
 
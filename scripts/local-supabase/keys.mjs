// Gera as chaves "anon" e "service_role" do Supabase local, assinadas com o
// segredo JWT local (HS256). Uso: node keys.mjs anon|service_role
import { createHmac } from "node:crypto";
const secret = process.env.LOCAL_JWT_SECRET;
const role = process.argv[2] ?? "anon";
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
const head = b64({ alg: "HS256", typ: "JWT" });
const body = b64({ iss: "supabase-local", role, iat: 1700000000, exp: 2000000000 });
const sig = createHmac("sha256", secret).update(`${head}.${body}`).digest("base64url");
process.stdout.write(`${head}.${body}.${sig}`);

import next from "eslint-config-next/core-web-vitals";
import ts from "eslint-config-next/typescript";

const config = [...next, ...ts, { ignores: [".next/**", "node_modules/**", "scripts/local-supabase/**", "tests/e2e/output/**"] }];
export default config;

// Converte erros do Supabase/PostgreSQL em mensagens claras para o usuário.
type DbError = { message?: string; code?: string; details?: string | null } | null | undefined;

export function friendlyError(error: DbError, fallback = "Não foi possível concluir a operação. Tente novamente.") {
  if (!error) return fallback;
  const msg = error.message ?? "";
  const code = error.code ?? "";
  if (code === "23505") {
    if (msg.includes("internal_code")) return "Já existe um produto com este código interno.";
    if (msg.includes("sku")) return "Já existe um produto com este SKU.";
    if (msg.includes("cnpj")) return "Já existe um cadastro com este CNPJ.";
    if (msg.includes("categories")) return "Já existe uma categoria com este nome.";
    if (msg.includes("warehouses")) return "Já existe um depósito com este código.";
    return "Já existe um registro com estes dados.";
  }
  if (code === "42501" || /row-level security|permission denied/i.test(msg)) return "Você não tem permissão para esta ação.";
  if (code === "23514") return "Algum valor informado é inválido. Confira os campos.";
  if (code === "23503") return "Um dos itens selecionados não está mais disponível.";
  if (code === "PGRST116") return "Registro não encontrado.";
  // Mensagens das nossas funções já estão em português (códigos P0001/P0002/28000).
  if (["P0001", "P0002", "28000"].includes(code) && msg) return msg;
  return fallback;
}

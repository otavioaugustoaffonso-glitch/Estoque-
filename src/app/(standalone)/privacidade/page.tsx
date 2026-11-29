import type { Metadata } from "next";
import { BRAND, PRIVACY_VERSION } from "@/lib/brand";

export const metadata: Metadata = { title: "Aviso de privacidade" };

// Texto-base. Itens marcados como PENDENTE devem ser preenchidos pelo
// controlador (empresa responsável pelo SaaS) antes da publicação comercial.
export default function PrivacyPage() {
  return (
    <article className="prose-sm max-w-none text-[14px] leading-relaxed text-ink-2 [&_h2]:mt-8 [&_h2]:mb-2 [&_h2]:text-[15px] [&_h2]:font-semibold [&_h2]:text-ink [&_li]:mt-1 [&_ul]:list-disc [&_ul]:pl-5">
      <p className="text-label">Versão {PRIVACY_VERSION}</p>
      <h1 className="mt-2 text-[24px] font-semibold tracking-[-0.015em] text-ink">Aviso de privacidade</h1>
      <p className="mt-3">
        Este aviso explica como o {BRAND.name} trata dados pessoais, conforme a Lei Geral de Proteção de Dados (Lei nº
        13.709/2018 — LGPD).
      </p>

      <h2>Quem é o responsável</h2>
      <p>
        Controlador dos dados das contas de usuário: <strong>PENDENTE (razão social e CNPJ do fornecedor do SaaS)</strong>.
        Encarregado (DPO): <strong>PENDENTE (nome e e-mail de contato)</strong>. Em relação aos dados cadastrados por cada
        empresa cliente (por exemplo, contatos de fornecedores), a empresa cliente é a controladora e o {BRAND.name} atua como
        operador.
      </p>

      <h2>Quais dados tratamos</h2>
      <ul>
        <li>Dados de conta: nome, e-mail, telefone (opcional) e senha (armazenada apenas como hash pelo provedor de autenticação).</li>
        <li>Registros de uso: ações realizadas no sistema (quem fez, o quê e quando), para auditoria e segurança.</li>
        <li>Dados de contato de fornecedores cadastrados pela empresa cliente (nome do contato, telefone, e-mail).</li>
      </ul>
      <p>Não tratamos dados pessoais sensíveis.</p>

      <h2>Para que usamos</h2>
      <ul>
        <li>Executar o contrato: autenticar usuários, operar o sistema e enviar alertas configurados (base legal: execução de contrato).</li>
        <li>Segurança e auditoria das operações de estoque (base legal: legítimo interesse e cumprimento de obrigação legal).</li>
      </ul>

      <h2>Compartilhamento</h2>
      <p>
        Usamos provedores de infraestrutura para hospedar o sistema e o banco de dados (Netlify e Supabase), e, quando
        configurado, um provedor de envio de e-mails. Não vendemos dados pessoais.
      </p>

      <h2>Por quanto tempo guardamos</h2>
      <p>
        Enquanto a conta estiver ativa e, após o encerramento, pelo prazo de <strong>PENDENTE</strong> para cumprimento de
        obrigações legais. Registros de auditoria podem ser mantidos de forma anonimizada.
      </p>

      <h2>Seus direitos</h2>
      <p>
        Você pode confirmar a existência de tratamento, acessar e baixar seus dados, corrigi-los e solicitar a exclusão, em{" "}
        <strong>Minha conta</strong>, ou pelo contato do encarregado.
      </p>

      <h2>Segurança</h2>
      <p>
        Os dados de cada empresa são isolados no banco de dados por regras de acesso por linha (Row Level Security), as conexões
        são criptografadas e o acesso é controlado por perfis.
      </p>
    </article>
  );
}

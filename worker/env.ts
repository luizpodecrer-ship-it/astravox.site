// Ligações e variáveis do Worker (configuradas em wrangler.jsonc e nos segredos do Cloudflare).
export interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  LIMITE_LOGIN?: RateLimit;
  LIMITE_PUBLICO?: RateLimit;
  LIMITE_IA?: RateLimit;
  LIMITE_AVISO?: RateLimit;
  // Segredos
  PROPOSTAS_USUARIO?: string;
  PROPOSTAS_SENHA?: string;
  ANTHROPIC_API_KEY?: string;
  WHATSAPP_TOKEN?: string;
  WHATSAPP_PHONE_NUMBER_ID?: string;
  AVISO_WHATSAPP_PARA?: string;
  WHATSAPP_TEMPLATE?: string;
  WHATSAPP_TEMPLATE_LANG?: string;
  WHATSAPP_API_VERSION?: string;
  // Variáveis públicas
  NETLIFY_ORIGIN?: string;
  SITE_URL?: string;
}

/** Lê variáveis pelo nome (para os módulos compartilhados com o Netlify). */
export const lerEnv = (env: Env) => (nome: string) => (env as unknown as Record<string, string | undefined>)[nome];

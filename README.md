# Site Astravox

Site institucional da Astravox em [Astro](https://astro.build) (estático, ~2 KB de JS).

```bash
npm install
npm run dev      # http://localhost:4321
npm run build    # gera dist/ para publicar
npm run og       # regenera ícones e imagem de compartilhamento
```

## Antes de publicar
Todos os dados ficam em `src/data/site.ts`. Troque tudo marcado com `TODO`:
domínio, e-mail, WhatsApp, cidade, redes sociais, números, cases e depoimentos.

## SEO incluído
- Title e meta description únicos por página; canonical; Open Graph e Twitter Card
- JSON-LD: Organization/ProfessionalService, WebSite, WebPage, BreadcrumbList, Service, FAQPage, ItemList
- Uma página por serviço (palavras-chave long tail), URLs amigáveis em português
- `sitemap-index.xml`, `robots.txt` e `llms.txt` (buscadores com IA) gerados no build
- HTML estático, fontes auto-hospedadas com preload, sem imagens pesadas: Core Web Vitals altos
- Google Analytics só carrega após consentimento (LGPD)

## Publicação
O site roda no **Cloudflare Workers** (projeto `astravox`, `wrangler.jsonc`): cada envio para o `main`
no GitHub gera um novo deploy (build `npm run build`, saída `dist`). O Worker (`worker/`) também:
redireciona `www.astravox.com.br` para `astravox.com.br` e atende a API das propostas.

## Painel de propostas (`/propostas`)
Editor privado de propostas comerciais com link para o cliente (`/p/<código>`), que atualiza em tempo real e permite aceitar.

- **Segredos (Cloudflare → Workers → astravox → Settings → Variables and Secrets):**
  `PROPOSTAS_USUARIO`, `PROPOSTAS_SENHA` (mín. 8 caracteres) e `ANTHROPIC_API_KEY` (botão “Escrever com IA”).
  Trocar a senha encerra todas as sessões. Enquanto os dois primeiros não existirem no Worker,
  a API é repassada ao Netlify (como antes), então a troca acontece sem tirar o painel do ar.
- **Dados:** banco **D1** `astravox-propostas` (criado sozinho no deploy): tabelas `propostas`, `visualizacoes` e `meta`.
  Na primeira chamada à API com os segredos cadastrados, o Worker copia uma única vez todas as propostas
  do Netlify (`/api/admin/exportar`) e marca `importado_netlify` na tabela `meta`.
- **Código:** `worker/` (Cloudflare: API, login, banco, cópia do Netlify), `shared/` (modelo, IA e aviso, usados
  pelos dois), `netlify/` (funções antigas, mantidas como origem da cópia), `src/pages/propostas/` (painel),
  `src/pages/p/` (página do cliente), `src/scripts/proposta/` (editor e renderização).
- **Testes:** `npm run test:worker` (Worker local com D1 local e um Netlify simulado) e
  `npm run test:propostas` (funções do Netlify). Nenhum dos dois toca em produção.
- Rascunhos só abrem para quem está logado; o cliente só vê a proposta com status *Enviada* (ou aceita/recusada).

### Aviso no WhatsApp quando o cliente aceita
Usa a API oficial do WhatsApp (Meta Cloud API), em `netlify/lib/avisos.mts`. Variáveis no Netlify (escopo Functions):
`WHATSAPP_TOKEN` (secreta), `WHATSAPP_PHONE_NUMBER_ID`, `AVISO_WHATSAPP_PARA` (seu número com 55 + DDD) e, opcionais,
`WHATSAPP_TEMPLATE` (padrão `proposta_aceita`), `WHATSAPP_TEMPLATE_LANG` (`pt_BR`), `WHATSAPP_API_VERSION` (`v23.0`).
O modelo de mensagem (categoria Utilidade) tem 4 variáveis: nome de quem aceitou, empresa, título da proposta e link do painel.
Sem as variáveis, nada é enviado. O botão "Testar aviso no WhatsApp" do painel confere a configuração.

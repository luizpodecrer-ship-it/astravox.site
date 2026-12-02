// llms.txt: resumo do site para buscadores com IA (ChatGPT, Claude, Perplexity, Google AI Overviews).
import type { APIRoute } from 'astro';
import { SITE, SERVICES, STATS, FAQ, CASES } from '../data/site';
export const GET: APIRoute = () => {
  const t = `# ${SITE.name}

> ${SITE.description}

## Fatos
${SITE.foundingYear ? `- Fundação: ${SITE.foundingYear}\n` : ''}- Atendimento remoto${SITE.address.city ? ` a partir de ${SITE.address.city}/${SITE.address.region}` : ''}
- Áreas atendidas: ${SITE.areaServed.join(', ')}
${STATS.map((s) => `- ${s.label}: ${s.value}`).join('\n')}

## Serviços
${SERVICES.map((s) => `- [${s.name}](${SITE.url}/servicos/${s.slug}/): ${s.short}`).join('\n')}

${CASES.length ? `## Cases\n${CASES.map((c) => `- ${c.title} (${c.category}): ${c.text} Resultado: ${c.result}.`).join('\n')}\n` : ''}
## Perguntas frequentes
${FAQ.map((f) => `- ${f.q} ${f.a}`).join('\n')}

## Contato
${SITE.email ? `- E-mail: ${SITE.email}\n` : ''}${SITE.whatsapp ? `- WhatsApp: botão "Conversar agora" em ${SITE.url}/contato/\n` : ''}- Página de contato: ${SITE.url}/contato/
`;
  return new Response(t, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};

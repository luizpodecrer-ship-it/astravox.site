// Aviso no WhatsApp: a lógica fica em shared/avisos.ts (igual no Cloudflare); aqui só lemos o ambiente do Netlify.
import { avisoConfigurado as conf, enviarAvisoWhatsApp as enviar } from '../../shared/avisos.ts';
const env = (n: string) => Netlify.env.get(n);
export const avisoConfigurado = () => conf(env);
export const enviarAvisoWhatsApp = (p: Parameters<typeof enviar>[1], siteUrl: string) => enviar(env, p, siteUrl);

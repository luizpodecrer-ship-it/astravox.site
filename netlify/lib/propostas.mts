// Armazenamento das propostas no Netlify Blobs (store "propostas").
// O modelo (tipos, validação, formato público) fica em shared/propostas.ts, igual ao do Cloudflare.
import { getStore } from '@netlify/blobs';
export * from '../../shared/propostas.ts';

export const store = () => getStore({ name: 'propostas', consistency: 'strong' });
export const viewsStore = () => getStore({ name: 'propostas-visualizacoes', consistency: 'strong' });

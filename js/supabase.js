// Cria a conexão com o Supabase usada por todas as páginas.
import { createClient } from 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.120.0/+esm';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './config.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// Retorna o perfil (nome, telefone, is_admin...) de quem está logado, ou null.
export async function perfilAtual() {
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) return null;
  const { data } = await supabase.from('perfis').select('*').eq('id', session.user.id).single();
  return data;
}

// Evita que textos vindos do banco sejam interpretados como HTML.
export function esc(texto) {
  const div = document.createElement('div');
  div.textContent = texto ?? '';
  return div.innerHTML;
}

export const formatarPreco = (valor) =>
  Number(valor).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

export const formatarData = (iso) => iso.split('-').reverse().join('/');

// Painel do restaurante: lista todas as reservas e permite confirmar/cancelar.
// Quem decide o que o admin pode ver é o banco (políticas RLS + função eh_admin).
import './layout.js';
import { supabase, perfilAtual, esc, formatarData } from './supabase.js';

const telas = {
  login: document.getElementById('tela-login'),
  negado: document.getElementById('tela-negado'),
  painel: document.getElementById('tela-painel'),
};
const formLogin = document.getElementById('form-login');
const botaoSair = document.getElementById('sair');
const filtroData = document.getElementById('filtro-data');
const filtroStatus = document.getElementById('filtro-status');
const linhas = document.getElementById('linhas');

filtroData.value = new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });

function mostrarTela(nome) {
  Object.entries(telas).forEach(([chave, el]) => el.classList.toggle('escondido', chave !== nome));
  botaoSair.classList.toggle('escondido', nome === 'login');
}

async function carregar() {
  const perfil = await perfilAtual();
  if (!perfil) return mostrarTela('login');
  if (!perfil.is_admin) return mostrarTela('negado');
  mostrarTela('painel');
  listar();
}

async function listar() {
  // "perfis(...)" traz junto os dados do cliente dono de cada reserva.
  let consulta = supabase
    .from('reservas')
    .select('*, perfis(nome, telefone, email)')
    .order('data')
    .order('horario');
  if (filtroData.value) consulta = consulta.gte('data', filtroData.value);
  if (filtroStatus.value) consulta = consulta.eq('status', filtroStatus.value);

  const { data, error } = await consulta;
  if (error) {
    linhas.innerHTML = '<tr><td colspan="8">Erro ao carregar reservas.</td></tr>';
    return;
  }

  document.getElementById('total-reservas').textContent = data.length;
  document.getElementById('total-pendentes').textContent = data.filter((r) => r.status === 'pendente').length;
  document.getElementById('total-pessoas').textContent = data
    .filter((r) => r.status !== 'cancelada')
    .reduce((soma, r) => soma + r.pessoas, 0);

  linhas.innerHTML = data.length
    ? data.map((r) => `
        <tr>
          <td>${formatarData(r.data)}</td>
          <td>${r.horario.slice(0, 5)}</td>
          <td>${esc(r.perfis.nome)}</td>
          <td>${esc(r.perfis.telefone)}<br><small>${esc(r.perfis.email)}</small></td>
          <td>${r.pessoas}</td>
          <td>${esc(r.observacoes) || '—'}</td>
          <td><span class="status status-${r.status}">${r.status}</span></td>
          <td class="acoes-admin">
            ${r.status !== 'confirmada' ? `<button class="btn btn-primario btn-pequeno" data-id="${r.id}" data-status="confirmada">Confirmar</button>` : ''}
            ${r.status !== 'cancelada' ? `<button class="btn btn-escuro btn-pequeno" data-id="${r.id}" data-status="cancelada">Cancelar</button>` : ''}
          </td>
        </tr>`).join('')
    : '<tr><td colspan="8">Nenhuma reserva com esses filtros.</td></tr>';
}

linhas.addEventListener('click', async (e) => {
  const botao = e.target.closest('button[data-id]');
  if (!botao) return;
  botao.disabled = true;
  const { error } = await supabase.from('reservas').update({ status: botao.dataset.status }).eq('id', botao.dataset.id);
  if (error) {
    botao.disabled = false;
    botao.textContent = 'Erro, tente de novo';
    return;
  }
  listar();
});

filtroData.addEventListener('change', listar);
filtroStatus.addEventListener('change', listar);

formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  const alerta = formLogin.querySelector('.alerta');
  alerta.className = 'alerta escondido';
  const { error } = await supabase.auth.signInWithPassword({
    email: formLogin.email.value.trim(),
    password: formLogin.senha.value,
  });
  if (error) {
    alerta.textContent = 'E-mail ou senha incorretos.';
    alerta.className = 'alerta erro';
    return;
  }
  formLogin.reset();
  carregar();
});

botaoSair.addEventListener('click', async () => {
  await supabase.auth.signOut();
  carregar();
});

carregar();

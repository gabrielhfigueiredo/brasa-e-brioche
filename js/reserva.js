// Página de reserva: cadastro/login do cliente, nova reserva e "minhas reservas".
import './layout.js';
import { supabase, perfilAtual, esc, formatarData } from './supabase.js';

const telaAuth = document.getElementById('tela-auth');
const telaCliente = document.getElementById('tela-cliente');
const formCadastro = document.getElementById('form-cadastro');
const formLogin = document.getElementById('form-login');
const formReserva = document.getElementById('form-reserva');
const lista = document.getElementById('minhas-reservas');

// Data de hoje no fuso de Brasília, no formato AAAA-MM-DD (o mesmo do <input type="date">).
const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const agoraHHMM = () => new Date().toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
const diaSemana = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('pt-BR', { weekday: 'long' });

function alerta(form, mensagem, tipo = 'erro') {
  const caixa = form.querySelector('.alerta');
  caixa.textContent = mensagem;
  caixa.className = `alerta ${tipo}`;
}

function limparAlerta(form) {
  form.querySelector('.alerta').className = 'alerta escondido';
}

// Mensagens de erro do Supabase traduzidas para o cliente.
function traduzirErro(erro) {
  const msg = erro.message || '';
  if (msg.includes('already registered')) return 'Este e-mail já possui uma conta. Use a aba "Já tenho conta".';
  if (msg.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.';
  if (msg.includes('Email not confirmed')) return 'Confirme seu e-mail pelo link que enviamos antes de entrar.';
  if (msg.includes('fechado_segunda')) return 'Não abrimos às segundas-feiras. Escolha outra data.';
  if (msg.includes('horario_funcionamento')) return 'Escolha um horário entre 18h e 22h30.';
  if (msg.includes('limite_reservas')) return 'Você já tem 3 reservas ativas. Cancele uma para fazer outra.';
  if (msg.includes('observacoes_tamanho')) return 'As observações podem ter no máximo 300 caracteres.';
  if (msg.includes('Database error saving new user')) return 'Confira seu nome e o telefone com DDD, ex.: (11) 91234-5678.';
  if (msg.includes('Password should')) return 'A senha precisa ter 8 ou mais caracteres, com letra maiúscula, minúscula, número e símbolo (ex.: !@#).';
  if (msg.includes('row-level security')) return 'Não foi possível salvar: verifique se a data não está no passado.';
  if (msg.toLowerCase().includes('rate limit')) return 'Muitas tentativas seguidas. Aguarde um minuto e tente de novo.';
  return 'Algo deu errado. Tente novamente.';
}

/* ------------ Link de confirmação com erro ------------ */
// Se o link do e-mail falhar, o Supabase volta para cá com o erro no endereço,
// ex.: reserva.html#error=access_denied&error_code=otp_expired
const erroLink = new URLSearchParams(location.hash.slice(1) || location.search);
if (erroLink.get('error')) {
  const aviso = document.getElementById('aviso-link');
  aviso.textContent = erroLink.get('error_code') === 'otp_expired'
    ? 'Esse link de confirmação expirou ou já foi usado. Se a sua conta ainda não foi confirmada, faça o cadastro de novo com o mesmo e-mail para receber um link novo.'
    : 'Não foi possível confirmar seu e-mail por esse link. Tente fazer o cadastro de novo com o mesmo e-mail.';
  aviso.classList.remove('escondido');
  history.replaceState(null, '', location.pathname); // limpa o erro do endereço
}

/* ------------ Opções do formulário de reserva ------------ */
const selectHorario = formReserva.horario;
for (let min = 18 * 60; min <= 22 * 60 + 30; min += 30) {
  const hhmm = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
  selectHorario.add(new Option(hhmm, hhmm));
}
for (let n = 1; n <= 12; n++) {
  formReserva.pessoas.add(new Option(n === 1 ? '1 pessoa' : `${n} pessoas`, n));
}
formReserva.pessoas.value = 2;
formReserva.data.min = hoje();

/* ------------ Troca entre "Criar conta" e "Já tenho conta" ------------ */
document.querySelectorAll('.auth .aba').forEach((aba) => aba.addEventListener('click', () => {
  document.querySelectorAll('.auth .aba').forEach((a) => a.classList.toggle('ativa', a === aba));
  formCadastro.classList.toggle('escondido', aba.dataset.form !== 'form-cadastro');
  formLogin.classList.toggle('escondido', aba.dataset.form !== 'form-login');
}));

/* ------------ Mostra a tela certa conforme o login ------------ */
async function carregarTela() {
  const perfil = await perfilAtual();
  telaAuth.classList.toggle('escondido', !!perfil);
  telaCliente.classList.toggle('escondido', !perfil);
  if (!perfil) return;

  document.getElementById('nome-cliente').textContent = perfil.nome.split(' ')[0];
  document.getElementById('link-admin').classList.toggle('escondido', !perfil.is_admin);
  await listarReservas(perfil.id);
}

/* ------------ Cadastro ------------ */
formCadastro.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparAlerta(formCadastro);
  const botao = formCadastro.querySelector('button');
  botao.disabled = true;

  const f = formCadastro;
  const { data, error } = await supabase.auth.signUp({
    email: f.email.value.trim(),
    password: f.senha.value,
    // Esses dados vão para o gatilho do banco, que cria o perfil.
    options: {
      data: { nome: f.nome.value.trim(), telefone: f.telefone.value.trim() },
      // Depois de clicar no link do e-mail, o cliente volta para esta página.
      emailRedirectTo: location.href.split('#')[0],
    },
  });
  botao.disabled = false;

  if (error) return alerta(f, traduzirErro(error));
  if (!data.session) {
    // Supabase com "confirmar e-mail" ligado: a conta só vale depois do clique no link.
    f.reset();
    return alerta(f, 'Conta criada! Enviamos um link de confirmação para o seu e-mail. Depois de confirmar, entre na aba "Já tenho conta".', 'ok');
  }
  carregarTela();
});

/* ------------ Login ------------ */
formLogin.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparAlerta(formLogin);
  const botao = formLogin.querySelector('button');
  botao.disabled = true;

  const { error } = await supabase.auth.signInWithPassword({
    email: formLogin.email.value.trim(),
    password: formLogin.senha.value,
  });
  botao.disabled = false;

  if (error) return alerta(formLogin, traduzirErro(error));
  formLogin.reset();
  carregarTela();
});

document.getElementById('sair').addEventListener('click', async () => {
  await supabase.auth.signOut();
  carregarTela();
});

/* ------------ Nova reserva ------------ */
formReserva.addEventListener('submit', async (e) => {
  e.preventDefault();
  limparAlerta(formReserva);
  const f = formReserva;
  const data = f.data.value;

  // Validações rápidas no navegador (o banco valida de novo por segurança).
  if (data < hoje()) return alerta(f, 'Escolha uma data a partir de hoje.');
  if (new Date(`${data}T12:00`).getDay() === 1) return alerta(f, 'Não abrimos às segundas-feiras. Escolha outra data.');
  if (data === hoje() && f.horario.value <= agoraHHMM()) return alerta(f, 'Esse horário de hoje já passou. Escolha um horário mais tarde.');

  const botao = f.querySelector('button');
  botao.disabled = true;
  const { error } = await supabase.from('reservas').insert({
    data,
    horario: f.horario.value,
    pessoas: Number(f.pessoas.value),
    observacoes: f.observacoes.value.trim() || null,
  });
  botao.disabled = false;

  if (error) return alerta(f, traduzirErro(error));
  alerta(f, `Reserva recebida para ${formatarData(data)} às ${f.horario.value}! Ela aparece como "pendente" até a nossa equipe confirmar.`, 'ok');
  f.reset();
  f.pessoas.value = 2;
  carregarTela();
});

/* ------------ Minhas reservas ------------ */
async function listarReservas(userId) {
  const { data, error } = await supabase
    .from('reservas')
    .select('*')
    .eq('user_id', userId)
    .order('data', { ascending: false })
    .order('horario');

  if (error) {
    lista.innerHTML = '<li class="dica">Não foi possível carregar suas reservas.</li>';
    return;
  }
  if (!data.length) {
    lista.innerHTML = '<li class="dica">Você ainda não tem reservas. Que tal marcar a primeira?</li>';
    return;
  }

  lista.innerHTML = data.map((r) => {
    const podeCancelar = r.status !== 'cancelada' && r.data >= hoje();
    return `
      <li class="reserva-item">
        <div>
          <strong>${formatarData(r.data)} · ${r.horario.slice(0, 5)}</strong>
          <small>${diaSemana(r.data)} · ${r.pessoas} ${r.pessoas === 1 ? 'pessoa' : 'pessoas'}</small>
          ${r.observacoes ? `<small>“${esc(r.observacoes)}”</small>` : ''}
          ${podeCancelar ? `<button class="btn-link" data-cancelar="${r.id}">Cancelar reserva</button>` : ''}
        </div>
        <span class="status status-${r.status}">${r.status}</span>
      </li>`;
  }).join('');
}

// Cancelamento em dois cliques, para evitar cancelar sem querer.
lista.addEventListener('click', async (e) => {
  const botao = e.target.closest('[data-cancelar]');
  if (!botao) return;
  if (!botao.dataset.confirmar) {
    botao.dataset.confirmar = '1';
    botao.textContent = 'Clique de novo para confirmar o cancelamento';
    return;
  }
  botao.disabled = true;
  const { error } = await supabase.from('reservas').update({ status: 'cancelada' }).eq('id', botao.dataset.cancelar);
  if (error) {
    botao.textContent = 'Erro ao cancelar. Tente de novo.';
    botao.disabled = false;
    delete botao.dataset.confirmar;
    return;
  }
  carregarTela();
});

carregarTela();

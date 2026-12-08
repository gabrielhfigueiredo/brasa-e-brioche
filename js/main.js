// Página inicial: carrossel do topo + cardápio vindo do banco.
import './layout.js';
import { supabase, esc, formatarPreco } from './supabase.js';

/* ---------------- Carrossel ---------------- */
const slides = [...document.querySelectorAll('.slide')];
const pontos = document.querySelector('.pontos');
const botaoPausar = document.querySelector('.pausar');
let atual = 0;
let timer = null;

slides.forEach(() => pontos.appendChild(document.createElement('span')));

function mostrar(indice) {
  atual = (indice + slides.length) % slides.length; // volta ao início depois do último
  slides.forEach((s, i) => s.classList.toggle('ativo', i === atual));
  [...pontos.children].forEach((p, i) => p.classList.toggle('ativo', i === atual));
}

function iniciar() {
  timer = setInterval(() => mostrar(atual + 1), 6000);
  botaoPausar.textContent = '❚❚';
  botaoPausar.setAttribute('aria-label', 'Pausar');
}

function parar() {
  clearInterval(timer);
  timer = null;
  botaoPausar.textContent = '▶';
  botaoPausar.setAttribute('aria-label', 'Continuar');
}

// Ao navegar manualmente, reinicia a contagem para o slide não trocar logo em seguida.
function navegar(indice) {
  mostrar(indice);
  if (timer) { clearInterval(timer); iniciar(); }
}

document.querySelector('.anterior').addEventListener('click', () => navegar(atual - 1));
document.querySelector('.proximo').addEventListener('click', () => navegar(atual + 1));
botaoPausar.addEventListener('click', () => (timer ? parar() : iniciar()));

mostrar(0);
iniciar();

/* ---------------- Cardápio ---------------- */
const grade = document.getElementById('grade-cardapio');
const abas = document.querySelectorAll('.aba');
let produtos = [];

function renderizar(categoria) {
  const itens = produtos.filter((p) => p.categoria === categoria);
  grade.innerHTML = itens.length
    ? itens.map((p) => `
        <article class="card">
          <img src="${esc(p.imagem)}?w=600&h=450&fit=crop&auto=format" alt="${esc(p.nome)}" loading="lazy">
          <div class="card-corpo">
            <h3>${esc(p.nome)}</h3>
            <p>${esc(p.descricao)}</p>
            <div class="card-rodape">
              <span class="preco">${formatarPreco(p.preco)}</span>
              ${p.categoria === 'vegano' ? '<span class="selo">100% vegetal</span>' : ''}
              ${p.categoria === 'vegetariano' ? '<span class="selo">sem carne</span>' : ''}
            </div>
          </div>
        </article>`).join('')
    : '<p class="mensagem-vazia">Nenhum item nesta categoria.</p>';
}

abas.forEach((aba) => aba.addEventListener('click', () => {
  abas.forEach((a) => a.classList.toggle('ativa', a === aba));
  renderizar(aba.dataset.categoria);
}));

const { data, error } = await supabase.from('produtos').select('*').order('ordem');
if (error) {
  grade.innerHTML = '<p class="mensagem-vazia">Não foi possível carregar o cardápio agora. Tente novamente mais tarde.</p>';
  console.error(error);
} else {
  produtos = data;
  renderizar('frango');
}

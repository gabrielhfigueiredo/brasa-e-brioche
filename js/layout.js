// Comportamentos comuns a todas as páginas: menu mobile e ano do rodapé.
const botao = document.querySelector('.menu-toggle');
const menu = document.querySelector('.menu');

botao.addEventListener('click', () => {
  const aberto = menu.classList.toggle('aberto');
  botao.setAttribute('aria-expanded', aberto);
});

// Fecha o menu ao clicar em um link (no celular).
menu.addEventListener('click', (e) => {
  if (e.target.closest('a')) menu.classList.remove('aberto');
});

document.querySelectorAll('.ano').forEach((el) => (el.textContent = new Date().getFullYear()));

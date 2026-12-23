// filtros.js: gaveta de filtros partilhada por todas as áreas (REDESENHO 2026-09-28, R6 + R7).
// Dono: F1 (infra). As áreas só descrevem os grupos e reagem a onToggle/onLimpar; os VALORES dos filtros
//   vivem no store de cada área, nunca aqui.
//
// API (contrato F1):
//   botaoFiltrosHTML(count)          botão de 3 listras (ui.setHeader põe-no à esquerda do título).
//   gavetaHTML({titulo, grupos})     <dialog id="pbg-gaveta"> com um dropdown por grupo, os selecionados
//                                    em pills com × e "Limpar filtros" no fim. A área põe esta string no
//                                    seu root. grupos: [{id, rotulo, opcoes:[{valor, rotulo}], selecionados[]}].
//   chipsAtivosHTML(grupos)          os selecionados em pills com × para o topo da página ('' sem nenhum).
//   contarSelecionados(grupos)       total de selecionados válidos (o número do botão).
//   bindGaveta(root, {onToggle(grupoId, valor), onLimpar()})   chamar DEPOIS DE CADA render da área.
//   abrirGaveta() / fecharGaveta()
//
// DECISÃO: <dialog> nativo com showModal(): fundo inert, foco preso no diálogo e Esc de graça (mesmo
//   padrão da ajuda do shell). Clicar no fundo escurecido também fecha. Ao fechar, o foco volta ao botão.
// DECISÃO: main.js redesenha a área inteira a cada pbg:change (root.innerHTML novo), o que destrói o
//   <dialog> aberto. Por isso o estado de abertura (aberta, dropdowns abertos, último elemento focado) é
//   deste módulo e bindGaveta() reabre e devolve o foco depois de cada render: tocar num filtro nunca
//   fecha a gaveta nem perde o foco.
// DECISÃO: um valor selecionado que não está nas opções do grupo (ex.: posição de outro mapa) não gera
//   pill nem conta: a área deve limpá-lo; aqui só nunca aparece como filtro fantasma.
// DECISÃO: sem imports (ui.js importa este módulo para o setHeader; evita o ciclo). esc e os 3 ícones
//   são cópias locais pequenas (mesmo precedente de home.js).

function esc(x) {
  return String(x ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function svg(d, size = 16) {
  return '<svg class="pbg-ic" aria-hidden="true" focusable="false" width="' + size + '" height="' + size + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
}
const IC_LISTRAS = '<path d="M3 6h18M7 12h10M10 18h4"/>';
const IC_X = '<path d="M18 6 6 18M6 6l12 12"/>';
const IC_CHEVRON = '<path d="m6 9 6 6 6-6"/>';

// Só os selecionados que existem nas opções do grupo, sem repetidos, na ordem das opções.
function validos(g) {
  const sel = new Set(Array.isArray(g && g.selecionados) ? g.selecionados : []);
  return (Array.isArray(g && g.opcoes) ? g.opcoes : []).filter((o) => sel.has(o.valor));
}

// DECISÃO (integração 2026-09-28): grupo com `fixo: true` é escolha única obrigatória (ex. Lado nas
//   Instas): não conta como filtro ativo e não gera pill removível (o × não teria o que remover).
export function contarSelecionados(grupos) {
  return (Array.isArray(grupos) ? grupos : []).reduce((n, g) => n + (g && g.fixo ? 0 : validos(g).length), 0);
}

export function botaoFiltrosHTML(count = 0) {
  const n = Number.isInteger(count) && count > 0 ? count : 0;
  const label = n ? `Filtros (${n} ${n === 1 ? 'ativo' : 'ativos'})` : 'Filtros';
  return '<button type="button" class="pbg-filtros-btn" data-filtros-abrir aria-haspopup="dialog" aria-controls="pbg-gaveta" aria-label="' + esc(label) + '" title="Filtros">'
    + svg(IC_LISTRAS, 20) + (n ? '<span class="pbg-filtros-count" aria-hidden="true">' + n + '</span>' : '') + '</button>';
}

function pillHTML(g, o) {
  return '<button type="button" class="flt-pill" data-filtro-remover="' + esc(g.id) + '" data-valor="' + esc(o.valor) + '" aria-label="' + esc('Remover filtro ' + g.rotulo + ': ' + o.rotulo) + '">'
    + '<span class="flt-pill-corpo"><span>' + esc(o.rotulo) + '</span>' + svg(IC_X, 14) + '</span></button>';
}

export function chipsAtivosHTML(grupos) {
  const gs = Array.isArray(grupos) ? grupos : [];
  const pills = gs.filter((g) => !(g && g.fixo)).flatMap((g) => validos(g).map((o) => pillHTML(g, o))).join('');
  if (!pills) return '';
  return '<div class="flt-ativos" role="group" aria-label="Filtros ativos">' + pills
    + '<button type="button" class="v-btn v-quiet flt-limpar" data-filtros-limpar>Limpar filtros</button></div>';
}

// Estado de UI da gaveta (ver DECISÃO no topo): sobrevive aos re-renders da área, nunca vai para o store.
let aberta = false;
const gruposAbertos = new Set();
let ultimoFoco = null; // seletor do último elemento focado (ou tocado) dentro da gaveta
let scrollGrupos = 0; // scroll da lista de grupos, reposto depois do re-render
let porRato = false; // último toque veio do rato/dedo (click com detail>0): repor o foco sem anel (R4)

function grupoHTML(g) {
  const sel = validos(g);
  const marcados = new Set(sel.map((o) => o.valor));
  const resumo = sel.length ? `${sel.length} ${sel.length === 1 ? 'selecionado' : 'selecionados'}` : 'Todos';
  const opcoes = (Array.isArray(g.opcoes) ? g.opcoes : []).map((o) => {
    const on = marcados.has(o.valor);
    return '<li><button type="button" class="flt-opcao" data-filtro-toggle="' + esc(g.id) + '" data-valor="' + esc(o.valor) + '" aria-pressed="' + on + '">'
      + '<span class="flt-check" aria-hidden="true"></span><span>' + esc(o.rotulo) + '</span></button></li>';
  }).join('');
  return '<section class="flt-grupo">'
    + '<details data-filtro-grupo="' + esc(g.id) + '"' + (gruposAbertos.has(String(g.id)) ? ' open' : '') + '>'
    + '<summary class="flt-campo" data-filtro-campo="' + esc(g.id) + '"><span class="flt-campo-rotulo">' + esc(g.rotulo) + '</span>'
    + '<span class="flt-campo-resumo">' + esc(resumo) + '</span>' + svg(IC_CHEVRON) + '</summary>'
    + '<ul class="flt-opcoes">' + (opcoes || '<li class="v-fine">Sem opções para este mapa.</li>') + '</ul></details>'
    + '</section>';
}

// RONDA 3 (achado 12): sem pills dentro da gaveta (marcar uma opção já não empurra os grupos de baixo; o
//   resumo do campo e os chips da página dizem o que está ativo) e, com `ver` (ex.: "Ver 12 plays"), um
//   botão no rodapé que mostra quantos resultados os filtros atuais dão e fecha a gaveta.
export function gavetaHTML({ titulo = 'Filtros', grupos = [], ver = '' } = {}) {
  const gs = Array.isArray(grupos) ? grupos : [];
  const n = contarSelecionados(gs);
  return '<dialog id="pbg-gaveta" class="flt-gaveta" aria-labelledby="pbg-gaveta-titulo">'
    + '<div class="flt-gaveta-corpo">'
    + '<div class="flt-gaveta-head"><h2 id="pbg-gaveta-titulo">' + esc(titulo) + '</h2>'
    + '<button type="button" class="v-btn v-quiet v-icon" data-filtros-fechar aria-label="Fechar filtros">' + svg(IC_X) + '</button></div>'
    + '<div class="flt-grupos">' + gs.map(grupoHTML).join('') + '</div>'
    + '<div class="flt-gaveta-foot"><button type="button" class="v-btn v-quiet flt-limpar" data-filtros-limpar' + (n ? '' : ' disabled') + '>Limpar filtros</button>'
    + (ver ? '<button type="button" class="v-btn v-primary flt-ver" data-filtros-fechar>' + esc(ver) + '</button>' : '') + '</div>'
    + '</div></dialog>';
}

function dialogo() {
  return typeof document !== 'undefined' ? document.getElementById('pbg-gaveta') : null;
}

function cssEsc(v) {
  return typeof CSS !== 'undefined' && CSS.escape ? CSS.escape(v) : String(v).replace(/["\\]/g, '\\$&');
}

// Seletor estável de um elemento da gaveta (todos os data-* com valor), para o encontrar de novo depois
// de um re-render; a pill removida já não existe, por isso guarda-se também o campo do grupo dela.
function chaveFoco(el) {
  const attrs = el.getAttributeNames().filter((k) => k.startsWith('data-'));
  if (!attrs.length) return el.id ? ['#' + cssEsc(el.id)] : null;
  const sel = attrs.map((k) => '[' + k + '="' + cssEsc(el.getAttribute(k)) + '"]').join('');
  const g = el.getAttribute('data-filtro-remover');
  return g !== null ? [sel, '[data-filtro-campo="' + cssEsc(g) + '"]'] : [sel];
}

function focarDentro(dlg, chave) {
  const alvos = Array.isArray(chave) ? chave : [];
  for (const s of alvos) {
    const el = dlg.querySelector(s);
    if (el && !el.disabled) { el.focus({ preventScroll: true, focusVisible: !porRato }); return; }
  }
  // DECISÃO (integração 2026-09-28): aberta com o rato, o foco vai para o próprio diálogo (tabindex -1)
  //   em vez do 1.º campo: o Chrome ignora `focusVisible:false` e pintava o anel vermelho no "Lado".
  //   Pelo teclado, continua a ir para o 1.º campo (com anel, como deve).
  if (porRato) { dlg.setAttribute('tabindex', '-1'); dlg.focus({ preventScroll: true }); return; }
  const primeiro = dlg.querySelector('.flt-campo') || dlg.querySelector('[data-filtros-fechar]');
  if (primeiro) primeiro.focus({ preventScroll: true });
}

function mostrar(dlg) {
  const chave = ultimoFoco; // lida antes: o showModal() foca o 1.º botão e o focusin reescreve ultimoFoco
  if (!dlg.open && typeof dlg.showModal === 'function') dlg.showModal();
  const lista = dlg.querySelector('.flt-grupos');
  if (lista) lista.scrollTop = scrollGrupos;
  focarDentro(dlg, chave);
}

export function abrirGaveta() {
  aberta = true;
  ultimoFoco = null;
  scrollGrupos = 0;
  porRato = false;
  const dlg = dialogo();
  if (dlg) mostrar(dlg);
}

export function fecharGaveta() {
  aberta = false;
  const dlg = dialogo();
  if (dlg && dlg.open) dlg.close(); // o evento close devolve o foco ao botão (ver ligarDialogo)
}

function ligarDialogo(dlg) {
  if (dlg.__fltLigado) return;
  dlg.__fltLigado = true;
  dlg.addEventListener('close', () => {
    aberta = false;
    ultimoFoco = null;
    const b = document.querySelector('[data-filtros-abrir]');
    if (b) b.focus();
  });
  // Clique no fundo escurecido: o alvo é o próprio <dialog> (o conteúdo ocupa-o todo).
  dlg.addEventListener('click', (e) => { if (e.target === dlg) fecharGaveta(); });
}

const ligados = new WeakMap(); // root -> handlers atuais (delegação ligada uma só vez por root)

export function bindGaveta(root, handlers = {}) {
  if (!root) return;
  if (!ligados.has(root)) {
    root.addEventListener('click', (e) => {
      const h = ligados.get(root) || {};
      const t = e.target.closest && e.target.closest('[data-filtro-toggle], [data-filtro-remover], [data-filtros-limpar], [data-filtros-fechar]');
      if (!t || !root.contains(t)) return;
      // Safari não foca botões ao clicar (sem focusin): guarda aqui o alvo e o scroll antes do re-render.
      const dlg = t.closest('#pbg-gaveta');
      if (dlg) {
        ultimoFoco = chaveFoco(t);
        porRato = e.detail > 0;
        const lista = dlg.querySelector('.flt-grupos');
        scrollGrupos = lista ? lista.scrollTop : 0;
      }
      if (t.hasAttribute('data-filtros-fechar')) fecharGaveta();
      else if (t.hasAttribute('data-filtros-limpar')) { if (h.onLimpar) h.onLimpar(); }
      else {
        const g = t.getAttribute('data-filtro-toggle') ?? t.getAttribute('data-filtro-remover');
        if (h.onToggle) h.onToggle(g, t.getAttribute('data-valor'));
      }
    });
    root.addEventListener('focusin', (e) => {
      if (e.target.closest && e.target.closest('#pbg-gaveta')) ultimoFoco = chaveFoco(e.target);
    });
    // "toggle" dos <details> não faz bubble: captura.
    root.addEventListener('toggle', (e) => {
      const d = e.target;
      if (!d || !d.matches || !d.matches('details[data-filtro-grupo]')) return;
      if (d.open) gruposAbertos.add(d.dataset.filtroGrupo);
      else gruposAbertos.delete(d.dataset.filtroGrupo);
    }, true);
  }
  ligados.set(root, handlers);
  const dlg = root.querySelector('#pbg-gaveta');
  if (!dlg) return;
  ligarDialogo(dlg);
  if (aberta) mostrar(dlg);
}

// Botão do cabeçalho (fora do root da área): delegação única no document.
if (typeof document !== 'undefined' && !document.__pbgFiltros) {
  document.__pbgFiltros = true;
  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-filtros-abrir]');
    if (b) abrirGaveta();
  });
  // Navegar para outra página fecha a gaveta (senão reabria-se sozinha no render seguinte). As
  //   escritas de filtros na URL usam replaceState, que não dispara hashchange.
  window.addEventListener('hashchange', () => { aberta = false; gruposAbertos.clear(); ultimoFoco = null; });
}

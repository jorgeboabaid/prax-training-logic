// ordem.js — ordem lógica partilhada de itens do plano/treino (Modo jogo + Treino, 2026-09-18). Módulo puro (sem DOM, sem store, sem Date.now()), mesmo espírito de rules.js/
// route.js: QUALQUER área pode importar (não é dono de nenhuma; não muta nada que recebe).
//
// Entrada: itens heterogéneos na forma { kind, item }, kind ∈ 'insta'|'call'|'play'|'spot'|'howto'|
// 'nota'. Chave de ordenação, nesta ordem de prioridade (cada uma cai no FIM do respetivo grupo quando
// o item não tem o campo ou o valor é desconhecido — anti-invenção, nunca inventa uma posição):
//   1. lado: TR antes de CT (item.side)
//   2. categoria: insta 0, call 1, play 2, spot 3, howto 4, nota 5
//   3. ronda: só calls (primeiro tipo reconhecido de item.tipos, mesma ordem de CALL_TIPO_ORDER em
//      companion.js: pistol 0, opening 1, force 2, eco 3, armado 4, outras 5) e plays (item.rondas[0]
//      quando presente; rondas vazio/ausente = fim do grupo, NUNCA infere economia); outros kinds fim.
//   4. site: A 0, B 1, Mid 2, Geral/sem site 3 — calls por item.alvo, plays por item.area, instas por
//      item.site; spots/howto/notas não têm site, ficam sempre em Geral.
//   5. participação: só plays (item.participacao) — solo 0, duo 1; resto fim (REDESENHO 2026-09-28: as
//      plays são só Solo ou Duo, "trio" saiu dos dados; um valor antigo cai no fim, como qualquer outro).
//   6. momento: só plays (item.tipo) — opening 0, mid 1, late 2; 'rush' e qualquer outro valor (incl.
//      null) caem no mesmo fim de grupo dos nulos — não se deu posição própria ao rush.
//   7. nome: alfabético pt-BR (item.name/nome/texto/role, conforme o kind), último desempate.
//
// API:
//   chaveOrdem(item, { kind, ignorarRonda }) -> array de valores comparáveis (chave composta, menor = primeiro)
//   ordemLogica(itens, { ignorarRonda }) -> array de { kind, item } ordenado; sort ESTÁVEL garantido por
//     um índice original como último desempate (não depende da estabilidade do sort nativo do motor).
//
// DECISÃO (REDESENHO 2026-09-28, F5): `ignorarRonda:true` neutraliza a 3.ª posição da chave (ronda = 0
//   para todos). Serve o Modo jogo, onde a secção JÁ é uma ronda (ou uma posição): uma call com vários
//   tipos aparece em cada grupo e a sua "primeira ronda" (pistol antes de force) não pode furar a fila
//   do grupo onde está, senão passava à frente das outras por causa de uma ronda que o grupo nem é.
//   A posição canónica (data/posicoes-mapa.json) NÃO entra na chave: a ordem das posições vem da lista
//   definida e cada área agrupa por ela (companion.js, groupPlaysByPosicao); a chave mantém o layout de
//   7 posições que js/treino.js lê por índice.

const SIDE_ORDEM = { TR: 0, CT: 1 };
const CATEGORIA_ORDEM = { insta: 0, call: 1, play: 2, spot: 3, howto: 4, nota: 5 };
const RONDA_ORDEM = { pistol: 0, opening: 1, force: 2, eco: 3, armado: 4, outras: 5 };
const SITE_ORDEM = { A: 0, B: 1, Mid: 2 };
const PARTICIPACAO_ORDEM = { solo: 0, duo: 1 };
const MOMENTO_ORDEM = { opening: 0, mid: 1, late: 2 };
const RONDA_TIPOS_CALL = ['pistol', 'opening', 'force', 'eco', 'armado'];

function bucket(map, key, fallback = Infinity) {
  if (key === null || key === undefined) return fallback;
  return Object.prototype.hasOwnProperty.call(map, key) ? map[key] : fallback;
}

// Ronda de uma call: primeiro tipo reconhecido de item.tipos, nesta ordem; sem nenhum -> 'outras' (5),
// mesma semântica de groupCallsByTipo em companion.js (nunca inventa um tipo).
// Tipos de ronda de uma call: `tipos[]` (curadoria) ou, nas calls legadas da biblioteca que só trazem
// `ronda` singular (pistol|full|force), a conversão full→armado. Partilhado com companion.js/calls.js
// para os três concordarem (2026-09-18: as 20 calls destaque legadas caíam todas em "Outras calls").
const RONDA_LEGADA = { pistol: 'pistol', full: 'armado', force: 'force', eco: 'eco' };
export function tiposDeCall(item) {
  if (Array.isArray(item && item.tipos) && item.tipos.length) return item.tipos;
  const r = item && RONDA_LEGADA[item.ronda];
  return r ? [r] : [];
}

function rondaDeCall(item) {
  const tipos = tiposDeCall(item);
  for (const t of RONDA_TIPOS_CALL) if (tipos.includes(t)) return RONDA_ORDEM[t];
  return RONDA_ORDEM.outras;
}

// Ronda de uma play: item.rondas[0] quando existir; vazio/ausente = fim do grupo (Infinity), nunca
// inferido a partir de outro campo.
function rondaDePlay(item) {
  const rondas = Array.isArray(item && item.rondas) ? item.rondas : [];
  return bucket(RONDA_ORDEM, rondas.length ? rondas[0] : null);
}

function siteDe(kind, item) {
  if (kind === 'call') return bucket(SITE_ORDEM, item && item.alvo, 3);
  if (kind === 'play') return bucket(SITE_ORDEM, item && item.area, 3);
  if (kind === 'insta') return bucket(SITE_ORDEM, item && item.site, 3);
  return 3; // spot/howto/nota: sem noção de site -> Geral
}

function nomeDe(kind, item) {
  if (!item) return '';
  if (kind === 'call') return typeof item.name === 'string' ? item.name : '';
  if (kind === 'howto') return (typeof item.role === 'string' && item.role) || (typeof item.roleId === 'string' && item.roleId) || '';
  if (kind === 'nota') return typeof item.texto === 'string' ? item.texto : '';
  return typeof item.nome === 'string' ? item.nome : '';
}

export function chaveOrdem(item, { kind, ignorarRonda = false } = {}) {
  const side = bucket(SIDE_ORDEM, item && item.side, 2);
  const categoria = bucket(CATEGORIA_ORDEM, kind, 6);
  const ronda = ignorarRonda ? 0 : kind === 'call' ? rondaDeCall(item) : kind === 'play' ? rondaDePlay(item) : Infinity;
  const site = siteDe(kind, item);
  const participacao = kind === 'play' ? bucket(PARTICIPACAO_ORDEM, item && item.participacao) : Infinity;
  const momento = kind === 'play' ? bucket(MOMENTO_ORDEM, item && item.tipo) : Infinity;
  const nome = nomeDe(kind, item);
  return [side, categoria, ronda, site, participacao, momento, nome];
}

function compareValor(a, b) {
  if (a === b) return 0;
  if (typeof a === 'string' || typeof b === 'string') return String(a).localeCompare(String(b), 'pt-BR');
  return a < b ? -1 : 1;
}

function compareChave(a, b) {
  for (let i = 0; i < a.length; i++) {
    const c = compareValor(a[i], b[i]);
    if (c !== 0) return c;
  }
  return 0;
}

// Sort estável por construção: o índice original é sempre o último desempate, independente de o motor
// JS ordenar de forma estável ou não.
export function ordemLogica(itens, { ignorarRonda = false } = {}) {
  const list = Array.isArray(itens) ? itens : [];
  const decorados = list.map((entry, idx) => ({
    entry,
    idx,
    chave: chaveOrdem(entry && entry.item, { kind: entry && entry.kind, ignorarRonda }),
  }));
  decorados.sort((a, b) => {
    const c = compareChave(a.chave, b.chave);
    return c !== 0 ? c : a.idx - b.idx;
  });
  return decorados.map((d) => d.entry);
}

export default { chaveOrdem, ordemLogica };

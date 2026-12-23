// route.js: parsing puro do hash "#/<area>[/<segmentos>][?query]" para a forma
//   { id, query, itemId, instaId, playbookId, maps, sides }, mais buildPath, o inverso (área+filtros/
//   id -> hash canónico). Sem DOM: não lê location/history (main.js e os módulos de área é que tocam
//   nisso); extraído para aqui só para ser testável em isolado (main.js tem `document.getElementById` a
//   correr already no import, por isso não é seguro importá-lo em tests/*.test.mjs — ver route.test.mjs).
//
// URLs PARTILHÁVEIS (RONDA URLs, 2026-09-15, "/ct e /tr nos links de tudo"):
//   segmentos opcionais depois do prefixo da área, sempre minúsculos, validados contra os 8 ids de mapa
//   (MAP_IDS) e os lados ct|tr (SIDE_IDS); vários valores no mesmo segmento juntam-se com "+"
//   (ex.: "inferno+mirage"). DECISÃO: cada segmento é classificado pelo CONTEÚDO (classifySegment),
//   nunca pela posição — "#/calls/mirage/tr" e "#/calls/tr/mirage" são equivalentes (ver teste "ordem
//   dos segmentos não importa").
//
//   Listas/plano (calls, playbook, instas, companion, howto): até 2 segmentos, um de mapa e um de lado, em
//   qualquer ordem, cada um opcional; devolvidos em `maps`/`sides` (arrays; `sides` já em maiúsculas, a
//   mesma forma usada no store). calls/playbook são multi-select (o módulo aplica `maps`/`sides` como o
//   valor INTEIRO desse eixo — "ausente no URL" = eixo vazio, nunca "só o que mudou": é assim que o
//   round-trip fica estável, ver DECISÃO em calls.js); instas/companion são singulares (o módulo usa só
//   o 1.º valor de cada array e preserva o que não vier no URL — não há "vazio" para um mapa/lado únicos).
//
//   Itens (item/instaitem/playbookitem, sob os prefixos "item"/"instas"/"playbook"): "#/<prefixo>/<lado>
//   /<id>" (lado cosmético, só para o link ficar legível — quem manda é o dado, o item corrige a URL
//   sozinho, ver item.js/insta-item.js/playbook-item.js) ou, por retrocompatibilidade total, só
//   "#/<prefixo>/<id>" (formato antigo). "instas" e "playbook" partilham o prefixo com a área de lista
//   homónima (RONDA PLAYBOOK/INSTA-ITEM, 2026-09-14): um segmento que não é mapa nem lado é sempre o id
//   (ids nunca coincidem com mapas/lados — convenção dos dados, nunca "map|..." nem "ct"/"tr" sozinhos).
//
// buildPath(area, {map|maps, side|sides, id}): o inverso de parseHash, usado por todos os geradores de
//   link internos e pelas próprias áreas para escrever a URL canónica de volta (history.replaceState).
//   Aceita string OU array em map(s)/side(s); ordena e dedupe para URLs estáveis; id é encodeURIComponent.

// REDESENHO 2026-09-28 (R1, contrato F1): lista fechada partilhada com o store (js/mapas-ids.js). Todas
//   as áreas menos calls passam a ser de UM só mapa: uma URL multi-mapa antiga ("inferno+nuke") usa o
//   1.º mapa escrito (ver MULTI_MAPA em parseHash). Calls fica multi-select como estava (escondida, mas
//   as rotas diretas continuam). Segmento com mapa fora da lista nunca chega a `maps`.
import { MAP_IDS } from './mapas-ids.js';

const MULTI_MAPA = ['calls'];
const SIDE_IDS = ['ct', 'tr'];

function splitPlus(seg) {
  return String(seg ?? '').split('+').map((s) => s.trim().toLowerCase()).filter(Boolean);
}

// Classifica um segmento do URL pelo CONTEÚDO (nunca pela posição): 'side' quando TODOS os valores
// (separados por "+") são ct/tr, 'map' quando TODOS são ids de mapa válidos, null quando não bate em
// nenhum dos dois (id de item, ou segmento desconhecido — o chamador decide o que fazer com isso).
export function classifySegment(seg) {
  const parts = splitPlus(seg);
  if (!parts.length) return null;
  if (parts.every((p) => SIDE_IDS.includes(p))) return { type: 'side', values: [...new Set(parts)] };
  if (parts.every((p) => MAP_IDS.includes(p))) return { type: 'map', values: [...new Set(parts)] };
  return null;
}

function decodeSeg(s) {
  try { return decodeURIComponent(s); } catch { return s; }
}

// Segmentos de uma área de lista/plano (calls, companion, howto; e o ramo lista de instas/playbook): cada
// segmento classificado por conteúdo, em qualquer ordem; devolve {maps, sides} (sides já em
// maiúsculas — a forma usada no store). Segmentos não reconhecidos são ignorados (uma lista não tem id).
function parseFilterSegments(segments) {
  const maps = [];
  const sides = [];
  for (const seg of segments) {
    const c = classifySegment(seg);
    if (!c) continue;
    if (c.type === 'map') maps.push(...c.values);
    else sides.push(...c.values.map((s) => s.toUpperCase()));
  }
  return { maps: [...new Set(maps)], sides: [...new Set(sides)] };
}

// "#/item/<id>" (antigo) ou "#/item/<lado>/<id>" (novo, lado cosmético e descartado aqui — quem confere
// é item.js, contra o dado real): devolve só o id, a decode do que sobrar depois de um eventual 1.º
// segmento de lado. Sem segmentos, null (link direto malformado).
function parseItemSegments(segments) {
  if (!segments.length) return null;
  if (segments.length === 1) return decodeSeg(segments[0]);
  const c0 = classifySegment(segments[0]);
  if (c0 && c0.type === 'side') return decodeSeg(segments.slice(1).join('/'));
  return decodeSeg(segments.join('/'));
}

// "instas"/"playbook" partilham o prefixo com a lista homónima (RONDA PLAYBOOK/INSTA-ITEM): decide
// entre lista (0-2 segmentos, todos mapa/lado) e detalhe (algum segmento não bate em nenhum -> é o id).
function parseSharedPrefix(segments) {
  if (!segments.length) return { mode: 'list', maps: [], sides: [] };
  if (segments.length === 1) {
    const c = classifySegment(segments[0]);
    if (c) return { mode: 'list', maps: c.type === 'map' ? c.values : [], sides: c.type === 'side' ? c.values.map((s) => s.toUpperCase()) : [] };
    return { mode: 'detail', id: decodeSeg(segments[0]) };
  }
  if (segments.length === 2) {
    const c0 = classifySegment(segments[0]);
    const c1 = classifySegment(segments[1]);
    if (c0 && c1 && c0.type !== c1.type) {
      const maps = c0.type === 'map' ? c0.values : c1.values;
      const sides = (c0.type === 'side' ? c0.values : c1.values).map((s) => s.toUpperCase());
      return { mode: 'list', maps, sides };
    }
    if (c0 && c0.type === 'side') return { mode: 'detail', id: decodeSeg(segments[1]) };
    return { mode: 'detail', id: decodeSeg(segments.join('/')) };
  }
  // 3+ segmentos: fora do que o esquema define; trata-se com o mesmo espírito (1.º segmento de lado
  // descarta-se, o resto vira id), sem nunca rebentar.
  const c0 = classifySegment(segments[0]);
  if (c0 && c0.type === 'side') return { mode: 'detail', id: decodeSeg(segments.slice(1).join('/')) };
  return { mode: 'detail', id: decodeSeg(segments.join('/')) };
}

// "curar" (Prax minimalista, 2026-12-07): "#/curar/<mapa>" é uma área de um só mapa como companion/howto
//   (parseFilterSegments); a ficha de uma ação vai na query ("?acao=<id>"), que parseHash já devolve.
// "posicoes" (RONDA POSIÇÕES, 2026-09-18): esquema PRÓPRIO, não o de parseSharedPrefix — lista tem até
// 2 segmentos (mapa+lado, qualquer ordem, como as outras); item tem SEMPRE mapa+lado+roleId (3 papéis
// distintos, nunca 2 como instas/playbook), porque o roleId sozinho não é único entre mapas/lados. Cada
// segmento é classificado pelo CONTEÚDO (mesmo princípio de classifySegment/parseFilterSegments): os que
// batem mapa/lado alimentam maps/sides; o único que sobra (se algum) é o roleId -> modo 'item'. Zero ou
// vários segmentos sem classificar nunca rebenta: com zero sobras fica 'list'; com mais de uma sobra,
// role.length > 1: a última decide o mesmo assim (caso fora do esquema, ver DECISÃO do resto do ficheiro).
function parsePosicoesSegments(segments) {
  const maps = [];
  const sides = [];
  const rest = [];
  for (const seg of segments) {
    const c = classifySegment(seg);
    if (c && c.type === 'map') maps.push(...c.values);
    else if (c && c.type === 'side') sides.push(...c.values.map((s) => s.toUpperCase()));
    else if (seg) rest.push(seg);
  }
  if (rest.length) return { mode: 'item', maps: [...new Set(maps)], sides: [...new Set(sides)], roleId: decodeSeg(rest.join('/')) };
  return { mode: 'list', maps: [...new Set(maps)], sides: [...new Set(sides)] };
}

export function parseHash(h, areas) {
  const q = h.includes('?') ? new URLSearchParams(h.slice(h.indexOf('?') + 1)) : new URLSearchParams();
  // O nome da área acaba em "/", "?" ou no fim do hash: "#/howto-bogus" não é "howto", cai na home.
  const m = h.match(/^#\/([a-z]+)(?=[/?]|$)/);
  let id = m && areas && areas[m[1]] ? m[1] : 'home';
  let itemId = null;
  let instaId = null;
  let playbookId = null;
  let roleId = null;
  let maps = [];
  let sides = [];
  // A partir daqui `m` está garantido não-null: id só pode ser um destes valores quando m[1] bateu
  // numa chave de `areas` (ver atribuição de `id` acima).
  if (id === 'item' || id === 'instas' || id === 'playbook' || id === 'calls' || id === 'companion' || id === 'posicoes' || id === 'howto' || id === 'curar') {
    const rest = h.slice(m[0].length); // tudo depois de "#/<area>": "/<segmentos>" (+ "?query", se houver)
    const path = rest.split('?')[0];
    const segments = path.split('/').filter(Boolean);
    if (id === 'item') {
      itemId = parseItemSegments(segments);
    } else if (id === 'instas') {
      const r = parseSharedPrefix(segments);
      if (r.mode === 'detail') { id = 'instaitem'; instaId = r.id; }
      else { maps = r.maps; sides = r.sides; }
    } else if (id === 'playbook') {
      const r = parseSharedPrefix(segments);
      if (r.mode === 'detail') { id = 'playbookitem'; playbookId = r.id; }
      else { maps = r.maps; sides = r.sides; }
    } else if (id === 'posicoes') {
      const r = parsePosicoesSegments(segments);
      if (r.mode === 'item') { id = 'posicaoitem'; roleId = r.roleId; maps = r.maps; sides = r.sides; }
      else { maps = r.maps; sides = r.sides; }
    } else {
      const r = parseFilterSegments(segments);
      maps = r.maps; sides = r.sides;
    }
  }
  if (!MULTI_MAPA.includes(id)) maps = maps.slice(0, 1);
  return { id, query: q, itemId, instaId, playbookId, roleId, maps, sides };
}

// ---------------------------------------------------------------------------
// buildPath: o inverso de parseHash (ver DECISÃO no topo). `area` é sempre o PREFIXO do URL ('calls',
// 'playbook', 'instas', 'companion', 'item' — nunca os ids internos 'playbookitem'/'instaitem', que não
// têm prefixo próprio: usa-se 'playbook'/'instas' também para as páginas de detalhe).
// ---------------------------------------------------------------------------

function toList(x) {
  return x === undefined || x === null || x === '' ? [] : (Array.isArray(x) ? x : [x]);
}

function normMaps(x) {
  return [...new Set(toList(x).map((s) => String(s).toLowerCase()).filter((s) => MAP_IDS.includes(s)))].sort();
}

function normSides(x) {
  return [...new Set(toList(x).map((s) => String(s).toLowerCase()).filter((s) => SIDE_IDS.includes(s)))].sort();
}

export function buildPath(area, opts = {}) {
  const maps = normMaps(opts.maps !== undefined ? opts.maps : opts.map);
  const sides = normSides(opts.sides !== undefined ? opts.sides : opts.side);
  const id = opts.id;
  // "posicoes" (ver DECISÃO em parsePosicoesSegments acima): roleId SEMPRE leva mapa+lado na URL (ao
  // contrário do ramo `id` abaixo, onde o lado é só cosmético) — um roleId sozinho não é único entre
  // mapas/lados (ex. "mid-player" existe em vários mapas), por isso os 3 segmentos são obrigatórios.
  if (opts.roleId !== undefined && opts.roleId !== null && opts.roleId !== '') {
    const segs = [];
    if (maps.length) segs.push(maps.join('+'));
    if (sides.length) segs.push(sides.join('+'));
    segs.push(encodeURIComponent(opts.roleId));
    return `#/${area}/${segs.join('/')}`;
  }
  if (id !== undefined && id !== null && id !== '') {
    const idSeg = encodeURIComponent(id);
    return sides.length ? `#/${area}/${sides.join('+')}/${idSeg}` : `#/${area}/${idSeg}`;
  }
  const segs = [];
  if (maps.length) segs.push(maps.join('+'));
  if (sides.length) segs.push(sides.join('+'));
  return segs.length ? `#/${area}/${segs.join('/')}` : `#/${area}`;
}

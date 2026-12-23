// store.js: estado + persistência em localStorage (chave pbg8.state).
// DECISÃO: set(mutator) entrega uma cópia profunda; aceita como resultado o próprio estado,
//   { state } (forma de recordResult) ou undefined (usa a cópia mutada).
// DECISÃO: o store carimba com Date.now() os ts/ids/startedAt deixados a null pelas regras puras.
// DECISÃO: corre também em Node (testes): sem window/document, persistência e eventos são no-op.

import { MAP_IDS } from './mapas-ids.js';
import { parseHash } from './route.js';

export const KEY = 'pbg8.state';
// REDESENHO 2026-09-28 (revisão do sol, aceite): NÃO sobe. load() descarta estados de outra versão; a
//   migração para as formas novas é silenciosa, dentro de normalize(), que já tolera campos em falta.
export const SCHEMA_VERSION = 1;

// CALLS (redesenho grid/filtros, 2026-09-14; filtros multi-select; 'eco'
//   acrescentado 2026-09-15 como tipo normal, mesma ordem do menu de filtros de calls.js): vocabulário
//   fechado de tipo e lado, usados para validar os arrays de state.calls.
const CALLS_TIPOS = ['pistol', 'opening', 'force', 'eco', 'armado'];
const CALLS_SIDES = ['CT', 'TR'];
// PLAYBOOK (REDESENHO 2026-09-28, R12): participação só solo|duo (sai trio; um 'trio' de um estado
//   antigo vira 'duo', a mesma reclassificação feita nos dados).
const PB_PARTICIPACOES = ['solo', 'duo'];
// NATUREZA (2026-09-16, "separar plays de agressão das de posicionamento"): vocabulário
//   fechado; play sem natureza (null) nunca é excluída pelo filtro (regra anti-invenção de playbook.js).
const PB_NATUREZAS = ['agressao', 'posicionamento'];
const PB_TIPOS = ['opening', 'rush', 'mid', 'late'];
// INSTAS (REDESENHO 2026-09-28, R10): tipo insta|util e granada, vocabulários fechados.
const INSTAS_TIPOS = ['insta', 'util'];
const INSTAS_GRANADAS = ['smoke', 'flash', 'molotov', 'he'];
// POSIÇÕES (RONDA POSIÇÕES, 2026-09-18): 'spot' (um spot de uma posição) e 'howto' (a camada "How to
// play" de um role) entram na mesma whitelist, para as playlists do Modo jogo aceitarem estes kinds.
// REDESENHO 2026-09-28: a mesma whitelist valida as refs das playlists de treino.
const PLAYLIST_KINDS = ['call', 'insta', 'play', 'spot', 'howto'];
const LADOS = ['CT', 'TR'];
// KIT (2026-12-07): estados de curadoria de uma ação (ver js/kit.js).
const KIT_ESTADOS = ['proposta', 'aprovada', 'fora'];

function isMapa(x) {
  return typeof x === 'string' && MAP_IDS.includes(x);
}

// TREINO (REDESENHO 2026-09-28, D5 + contrato F1): playlists de treino com nome, uma por mapa cada,
//   refs {kind,id}. O contexto antigo (map/side/positions/funcao/kinds/detail) morre: o mapa vem de
//   ui.mapa e os filtros do compositor antigo deixam de existir. session/summary/progress ficam na raiz.
function ctxTreino() {
  return { playlists: [] };
}
// COMPANION ("Modo jogo", RONDA MODO-JOGO 2026-09-15): contexto {map, side, playlists}; side é global
//   (não por mapa). playlists: { [mapId]: [{kind, id}] }.
//   REDESENHO 2026-09-28: `map` continua a existir e é escrito junto com ui.mapa por setMapa();
//   `roles` (ids antigos de roles, bloco 1 "Minha posição") NÃO migra: é reposto; o campo novo é
//   `posicao`: { [mapId]: { CT: posicaoId|null, TR: posicaoId|null } } (ids de data/posicoes-mapa.json).
function ctxCompanion() {
  return { map: null, side: null, playlists: {}, posicao: {} };
}
// PLAYBOOK (REDESENHO 2026-09-28): multi-select "vazio = todos" em cada eixo; o mapa sai daqui (vem de
//   ui.mapa, sempre um só) e `sites` dá lugar a `posicoes` (ids das posições R9 do mapa atual).
function ctxPlaybook() {
  return { sides: [], participacoes: [], naturezas: [], posicoes: [], tipos: [] };
}
// INSTAS (REDESENHO 2026-09-28, R10): lado exclusivo + filtros multi-select; o mapa vem de ui.mapa.
function ctxInstas() {
  return { side: 'CT', tipos: [], posicoes: [], granadas: [] };
}

export function defaultState() {
  return {
    schemaVersion: SCHEMA_VERSION,
    // TOKENS-V3: claro é o tema por defeito. REDESENHO 2026-09-28 (R1): `mapa` é o mapa atual, global e
    //   partilhado por todas as secções (id de MAP_IDS ou null = ainda por escolher; nunca "todos").
    ui: { sidebarCollapsed: false, theme: 'light', mapa: null, lado: 'CT' },
    treino: ctxTreino(),
    companion: ctxCompanion(),
    // CALLS (redesenho grid/filtros, 2026-09-14): whitelist estrita {maps, sides, tipos, sites}, todos
    //   arrays de strings; vazio = "todos". Fica como está no redesenho de 2026-09-28 (calls escondidas,
    //   rotas diretas continuam). Ver normalize() para a migração do formato singular antigo.
    calls: { maps: [], sides: [], tipos: [], sites: [] },
    playbook: ctxPlaybook(),
    instas: ctxInstas(),
    session: null,
    summary: null,
    progress: {},
    // NOTAS (dono COMPANION): notas manuais por mapa+lado, chave "<mapId>|<CT|TR>". Ver normalize().
    notas: {},
    // KIT (Prax minimalista, 2026-12-07): `kit` = curadoria local por ação { [acaoId]: {estado?, lembrete?} }
    //   (sobrepõe-se a data/kit.json até eu a passar para os dados); `acoes` = progresso por átomo
    //   { [atomoId]: {tentativas:[{ok, ts}], completaEm} } (átomo = ação ou spawn de uma sheet). Ver js/kit.js.
    kit: {},
    acoes: {},
    saveError: null,
  };
}

let state = defaultState();

function clone(obj) {
  if (typeof structuredClone === 'function') return structuredClone(obj);
  return JSON.parse(JSON.stringify(obj));
}

function storage() {
  try {
    if (typeof localStorage !== 'undefined') return localStorage;
  } catch (_) {
    /* acesso bloqueado */
  }
  return null;
}

function isObj(x) {
  return x !== null && typeof x === 'object' && !Array.isArray(x);
}

// Array de strings únicas que passam em `ok` (x => boolean); qualquer outra coisa vira [].
function lista(arr, ok) {
  return Array.isArray(arr) ? [...new Set(arr.filter((x) => typeof x === 'string' && ok(x)))] : [];
}

// REDESENHO 2026-09-28 (contrato F1): kind de um id de rascunho antigo, só pelo formato do id (o store
//   é síncrono e não tem o catálogo do Treino): "<mapa>|..." é call (catalog.calls; os plays legados da
//   biblioteca, também com "|", já não entram no Treino), "<mapa>-CT-..."/"<mapa>-TR-..." é insta
//   (data/instas.json), o resto é play (data/playbook.json, ids em minúsculas). Quem mostra a playlist
//   confere cada ref contra os dados e marca as desaparecidas como indisponíveis.
function kindDoIdAntigo(id) {
  if (id.includes('|')) return 'call';
  if (/^[a-z0-9]+-(CT|TR)-/.test(id)) return 'insta';
  return 'play';
}

// Id determinístico da playlist migrada do rascunho antigo drafts[map]: normalize corre em cada load() e
// em cada set(); com id fixo a migração nunca duplica (só cria se ainda não existir).
export function idMeuTreino(map) {
  return 'meu-treino-' + map;
}

function playlistTreino(p) {
  if (!isObj(p) || typeof p.id !== 'string' || !p.id || !isMapa(p.map)) return null;
  const refs = [];
  const vistos = new Set();
  for (const r of Array.isArray(p.refs) ? p.refs : []) {
    if (!isObj(r) || !PLAYLIST_KINDS.includes(r.kind) || typeof r.id !== 'string' || !r.id) continue;
    const k = r.kind + ' ' + r.id;
    if (vistos.has(k)) continue;
    vistos.add(k);
    refs.push({ kind: r.kind, id: r.id });
  }
  const nome = typeof p.nome === 'string' && p.nome.trim() ? p.nome.trim().slice(0, 60) : 'Meu treino';
  // criadaEm/atualizadaEm: número, senão 0 (mesma convenção das notas: normalize é pura, Date.now() só
  // no momento real de criar/editar, por quem escreve a playlist).
  const criadaEm = typeof p.criadaEm === 'number' ? p.criadaEm : 0;
  const atualizadaEm = typeof p.atualizadaEm === 'number' ? p.atualizadaEm : criadaEm;
  return { id: p.id, nome, map: p.map, ladoInicial: LADOS.includes(p.ladoInicial) ? p.ladoInicial : 'CT', refs, criadaEm, atualizadaEm };
}

// Fusão conservadora: só aceita ramos conhecidos; preenche o que falta com defaults.
function normalize(raw) {
  const base = defaultState();
  if (!isObj(raw)) return base;
  const out = base;
  if (isObj(raw.ui)) {
    out.ui.sidebarCollapsed = raw.ui.sidebarCollapsed === true;
    out.ui.theme = ['dark', 'light', 'system'].includes(raw.ui.theme) ? raw.ui.theme : 'light';
  }
  // ui.mapa (REDESENHO 2026-09-28, R1). Precedência em runtime: mapa válido do URL > ui.mapa > contexto
  //   legado (ver getMapa abaixo). Aqui só as duas últimas: ui.mapa válido fica; inválido cai para null;
  //   AUSENTE (estado de antes do redesenho) herda o 1.º mapa válido de companion.map e depois de
  //   playbook.maps[0], as únicas escolhas explícitas do utilizador no estado antigo (instas.map e
  //   treino.map nasciam 'inferno' por defeito, não dizem nada sobre a escolha: ignorados).
  if (isObj(raw.ui) && 'mapa' in raw.ui) {
    out.ui.mapa = isMapa(raw.ui.mapa) ? raw.ui.mapa : null;
  } else {
    const c = isObj(raw.companion) ? raw.companion.map : null;
    const pb = isObj(raw.playbook) && Array.isArray(raw.playbook.maps) ? raw.playbook.maps.find(isMapa) : null;
    out.ui.mapa = isMapa(c) ? c : (pb || null);
  }
  // ui.lado (RONDA 3, 2026-10-02, achado 6): o lado partilhado por Insta & Util e Posições (o Playbook
  //   tem a sua multisseleção e fica fora). Válido fica; ausente ou inválido herda instas.side (o lado que
  //   já estava escolhido em Insta & Util), senão 'CT'. O URL com lado continua a ganhar (quem lê decide).
  if (isObj(raw.ui) && LADOS.includes(raw.ui.lado)) out.ui.lado = raw.ui.lado;
  else if (isObj(raw.instas) && LADOS.includes(raw.instas.side)) out.ui.lado = raw.instas.side;
  // TREINO (REDESENHO 2026-09-28): só playlists (ids únicos). O contexto antigo (map/side/positions/
  //   funcao/kinds/detail) cai em silêncio. Cada rascunho antigo drafts[map] com ids vira UMA playlist
  //   "Meu treino" desse mapa (id determinístico, ver idMeuTreino), com refs inferidas pelo formato do id
  //   (kindDoIdAntigo) e lado inicial CT; um nome escrito pelo utilizador (diferente do automático
  //   "<Mapa> · meu treino") é preservado. drafts deixa de existir no estado.
  const vistas = new Set();
  const pls = isObj(raw.treino) && Array.isArray(raw.treino.playlists) ? raw.treino.playlists : [];
  for (const p of pls) {
    const ok = playlistTreino(p);
    if (!ok || vistas.has(ok.id)) continue;
    vistas.add(ok.id);
    out.treino.playlists.push(ok);
  }
  if (isObj(raw.drafts)) {
    for (const [mapId, d] of Object.entries(raw.drafts)) {
      if (!isMapa(mapId) || !isObj(d) || vistas.has(idMeuTreino(mapId))) continue;
      const ids = lista(d.ids, Boolean);
      if (!ids.length) continue;
      const nomeAntigo = typeof d.name === 'string' ? d.name.trim() : '';
      const nome = nomeAntigo && !/meu treino$/i.test(nomeAntigo) ? nomeAntigo : 'Meu treino';
      const p = playlistTreino({ id: idMeuTreino(mapId), nome, map: mapId, refs: ids.map((id) => ({ kind: kindDoIdAntigo(id), id })) });
      vistas.add(p.id);
      out.treino.playlists.push(p);
    }
  }
  // COMPANION ("Modo jogo"): whitelist estrita {map, side, playlists, posicao}. Campos de estados mais
  //   antigos (modo, positions/funcao/kinds/selected/focus) caem em silêncio, nunca apagam as playlists.
  //   REDESENHO 2026-09-28: mapas validados contra MAP_IDS (map, chaves de playlists e de posicao);
  //   `roles` (ids antigos) é descartado, `posicao` guarda ids de posição R9 (strings; quem confere se
  //   o id existe em data/posicoes-mapa.json é a UI, não o store).
  if (isObj(raw.companion)) {
    const c = raw.companion;
    out.companion.map = isMapa(c.map) ? c.map : null;
    out.companion.side = LADOS.includes(c.side) ? c.side : null;
    if (isObj(c.playlists)) {
      for (const [mapId, arr] of Object.entries(c.playlists)) {
        if (!isMapa(mapId) || !Array.isArray(arr)) continue;
        const items = [];
        const vistos = new Set(); // {kind,id} repetido: fica a primeira ocorrência, na ordem original
        for (const it of arr) {
          if (!isObj(it)) continue;
          if (!PLAYLIST_KINDS.includes(it.kind)) continue;
          if (typeof it.id !== 'string' || !it.id) continue;
          const chave = it.kind + '|' + it.id;
          if (vistos.has(chave)) continue;
          vistos.add(chave);
          items.push({ kind: it.kind, id: it.id });
        }
        if (items.length) out.companion.playlists[mapId] = items;
      }
    }
    if (isObj(c.posicao)) {
      for (const [mapId, sides] of Object.entries(c.posicao)) {
        if (!isMapa(mapId) || !isObj(sides)) continue;
        const entry = {
          CT: typeof sides.CT === 'string' && sides.CT ? sides.CT : null,
          TR: typeof sides.TR === 'string' && sides.TR ? sides.TR : null,
        };
        if (entry.CT || entry.TR) out.companion.posicao[mapId] = entry;
      }
    }
  }
  // PLAYBOOK (REDESENHO 2026-09-28): whitelist estrita {sides, participacoes, naturezas, posicoes,
  //   tipos}; maps (vira ui.mapa, ver acima) e sites (valores A/B/Mid, não são ids de posição) caem.
  if (isObj(raw.playbook)) {
    const c = raw.playbook;
    out.playbook.sides = lista(c.sides, (x) => CALLS_SIDES.includes(x));
    const part = Array.isArray(c.participacoes) ? c.participacoes.map((x) => (x === 'trio' ? 'duo' : x)) : [];
    out.playbook.participacoes = lista(part, (x) => PB_PARTICIPACOES.includes(x));
    out.playbook.naturezas = lista(c.naturezas, (x) => PB_NATUREZAS.includes(x));
    out.playbook.posicoes = lista(c.posicoes, Boolean);
    out.playbook.tipos = lista(c.tipos, (x) => PB_TIPOS.includes(x));
  }
  if (isObj(raw.calls)) {
    // Whitelist estrita (multi-select): só maps/sides/tipos/sites, cada um array de strings válidas.
    //   selected/ronda/focus de um estado antigo (de antes do redesenho) caem silenciosamente. Migração
    //   do formato singular anterior (map/side/tipo/site, todos string): só usado quando o array novo
    //   não está presente, e vira array de 1 elemento (ou vazio, no caso de tipo/site vazios/inválidos)
    //   — nunca os dois formatos se somam.
    const c = raw.calls;
    const maps = Array.isArray(c.maps)
      ? c.maps.filter((x) => typeof x === 'string')
      : (typeof c.map === 'string' ? [c.map] : []);
    out.calls.maps = [...new Set(maps)];
    const sides = Array.isArray(c.sides)
      ? c.sides.filter((x) => CALLS_SIDES.includes(x))
      : (CALLS_SIDES.includes(c.side) ? [c.side] : []);
    out.calls.sides = [...new Set(sides)];
    const tipos = Array.isArray(c.tipos)
      ? c.tipos.filter((x) => CALLS_TIPOS.includes(x))
      : (CALLS_TIPOS.includes(c.tipo) ? [c.tipo] : []);
    out.calls.tipos = [...new Set(tipos)];
    const sites = Array.isArray(c.sites)
      ? c.sites.filter((x) => typeof x === 'string')
      : (typeof c.site === 'string' && c.site ? [c.site] : []);
    out.calls.sites = [...new Set(sites)];
  }
  // INSTAS (REDESENHO 2026-09-28, R10): whitelist estrita {side, tipos, posicoes, granadas}; o map
  //   antigo cai (vem de ui.mapa).
  if (isObj(raw.instas)) {
    const c = raw.instas;
    if (LADOS.includes(c.side)) out.instas.side = c.side;
    out.instas.tipos = lista(c.tipos, (x) => INSTAS_TIPOS.includes(x));
    out.instas.posicoes = lista(c.posicoes, Boolean);
    out.instas.granadas = lista(c.granadas, (x) => INSTAS_GRANADAS.includes(x));
  }
  // instas.side segue sempre ui.lado (já resolvido acima, incluindo a herança de instas.side nos estados
  //   antigos sem ui.lado): nunca ficam contraditórios, ex. num import {ui:{lado:'TR'}, instas:{side:'CT'}}.
  out.instas.side = out.ui.lado;
  if (isObj(raw.session) && Array.isArray(raw.session.ids)) {
    const s = raw.session;
    out.session = {
      id: s.id ?? null,
      name: typeof s.name === 'string' ? s.name : '',
      map: typeof s.map === 'string' ? s.map : null,
      // REDESENHO 2026-09-28 (contrato F1): a sessão guarda a playlist de treino de origem (sem campo
      //   "ativa" em treino); null numa sessão antiga ou numa sessão avulsa (ex.: "Treinar pendentes").
      playlistId: typeof s.playlistId === 'string' && s.playlistId ? s.playlistId : null,
      ids: s.ids.filter((id) => typeof id === 'string'),
      versions: isObj(s.versions) ? { ...s.versions } : {},
      index: Number.isInteger(s.index) ? s.index : 0,
      results: Array.isArray(s.results) ? s.results.filter(isObj) : [],
      partner: s.partner === true,
      startedAt: s.startedAt ?? null,
      finishedAt: s.finishedAt ?? null,
    };
  }
  if (isObj(raw.summary) && Array.isArray(raw.summary.results)) {
    out.summary = {
      sessionId: raw.summary.sessionId ?? null,
      name: typeof raw.summary.name === 'string' ? raw.summary.name : '',
      map: typeof raw.summary.map === 'string' ? raw.summary.map : null,
      results: raw.summary.results.filter(isObj),
    };
  }
  // NOTAS (dono COMPANION): whitelist estrita. Chave só "<mapId>|<CT|TR>" (split em exatamente 2 partes,
  // mapId de MAP_IDS desde o redesenho de 2026-09-28); valor só array; nota só entra com id string e
  // texto string não vazio (truncado a 500), criadaEm número (senão 0: normalize é pura, Date.now() só
  // no store ao criar/editar de verdade), editadaEm número ou null. Entradas inválidas são descartadas
  // silenciosamente (sem cair para default).
  if (isObj(raw.notas)) {
    for (const [key, arr] of Object.entries(raw.notas)) {
      const parts = typeof key === 'string' ? key.split('|') : [];
      if (parts.length !== 2) continue;
      const [mapId, side] = parts;
      if (!isMapa(mapId) || !LADOS.includes(side)) continue;
      if (!Array.isArray(arr)) continue;
      const notas = [];
      for (const n of arr) {
        if (!isObj(n)) continue;
        if (typeof n.id !== 'string' || !n.id) continue;
        if (typeof n.texto !== 'string' || !n.texto.trim()) continue;
        const texto = n.texto.length > 500 ? n.texto.slice(0, 500) : n.texto;
        const criadaEm = typeof n.criadaEm === 'number' ? n.criadaEm : 0;
        const editadaEm = typeof n.editadaEm === 'number' ? n.editadaEm : null;
        notas.push({ id: n.id, texto, criadaEm, editadaEm });
      }
      if (notas.length) out.notas[key] = notas;
    }
  }
  // KIT (2026-12-07): whitelist estrita. Ids string não vazios; estado só do vocabulário; lembrete string
  //   (até 120); tentativas só {ok:boolean, ts:number|null}; completaEm número ou null.
  if (isObj(raw.kit)) {
    for (const [id, k] of Object.entries(raw.kit)) {
      if (!id || !isObj(k)) continue;
      const v = {};
      if (KIT_ESTADOS.includes(k.estado)) v.estado = k.estado;
      if (typeof k.lembrete === 'string' && k.lembrete.trim()) v.lembrete = k.lembrete.trim().slice(0, 120);
      if (Object.keys(v).length) out.kit[id] = v;
    }
  }
  if (isObj(raw.acoes)) {
    for (const [id, a] of Object.entries(raw.acoes)) {
      if (!id || !isObj(a)) continue;
      const tentativas = Array.isArray(a.tentativas)
        ? a.tentativas.filter((t) => isObj(t) && typeof t.ok === 'boolean').map((t) => ({ ok: t.ok, ts: typeof t.ts === 'number' ? t.ts : null }))
        : [];
      const completaEm = typeof a.completaEm === 'number' ? a.completaEm : null;
      if (tentativas.length || completaEm !== null) out.acoes[id] = { tentativas, completaEm };
    }
  }
  if (isObj(raw.progress)) {
    for (const [playId, g] of Object.entries(raw.progress)) {
      if (!isObj(g)) continue;
      out.progress[playId] = {
        success: g.success === true,
        successVersao: g.successVersao ?? null,
        ready: g.ready === true,
        readyVersao: g.readyVersao ?? null,
        origin: typeof g.origin === 'string' ? g.origin : null,
        readyOrigin: typeof g.readyOrigin === 'string' ? g.readyOrigin : null,
        readyAt: g.readyAt ?? null,
        attempts: Array.isArray(g.attempts) ? g.attempts.filter(isObj) : [],
      };
    }
  }
  return out;
}

// Carimba ts/ids em falta (as regras puras deixam-nos a null).
function stamp(s) {
  const now = Date.now();
  if (s.session) {
    if (s.session.id === null || s.session.id === undefined) s.session.id = 's' + now;
    if (s.session.startedAt === null || s.session.startedAt === undefined) s.session.startedAt = now;
    for (const r of s.session.results) if (r.ts === null || r.ts === undefined) r.ts = now;
  }
  if (s.summary) {
    if (s.summary.sessionId === null || s.summary.sessionId === undefined) s.summary.sessionId = 's' + now;
    for (const r of s.summary.results) if (r.ts === null || r.ts === undefined) r.ts = now;
  }
  for (const a of Object.values(s.acoes || {})) {
    for (const t of a.tentativas || []) if (t.ts === null || t.ts === undefined) t.ts = now;
  }
  for (const g of Object.values(s.progress || {})) {
    for (const a of g.attempts || []) if (a.ts === null || a.ts === undefined) a.ts = now;
    if (g.ready && (g.readyAt === null || g.readyAt === undefined)) g.readyAt = now;
  }
  return s;
}

function persist() {
  const ls = storage();
  if (!ls) {
    state.saveError = 'Este navegador não permite salvar dados. O progresso fica só nesta aba.';
    return;
  }
  try {
    const { saveError, ...rest } = state;
    ls.setItem(KEY, JSON.stringify(rest));
    state.saveError = null;
  } catch (err) {
    state.saveError = 'Não foi possível salvar: ' + (err && err.message ? err.message : String(err));
  }
}

function emit() {
  if (typeof document === 'undefined' || typeof CustomEvent === 'undefined') return;
  document.dispatchEvent(new CustomEvent('pbg:change', { detail: { state } }));
}

export function load() {
  const ls = storage();
  let raw = null;
  if (ls) {
    try {
      const txt = ls.getItem(KEY);
      if (txt) raw = JSON.parse(txt);
    } catch (_) {
      raw = null;
    }
  }
  if (raw && raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) {
    // Versão futura ou desconhecida: não destruir, mas partir de defaults.
    raw = null;
  }
  state = normalize(raw);
  return state;
}

export function get() {
  return state;
}

function adopt(result, draft) {
  if (isObj(result) && result.schemaVersion !== undefined) return result;
  if (isObj(result) && isObj(result.state) && result.state.schemaVersion !== undefined) return result.state;
  return draft;
}

// Aplica o mutador a uma cópia, persiste e emite pbg:change.
export function set(mutator) {
  const draft = clone(state);
  let result;
  try {
    result = typeof mutator === 'function' ? mutator(draft) : mutator;
  } catch (err) {
    console.error('store.set: mutador falhou', err);
    return state;
  }
  state = stamp(normalize(adopt(result, draft)));
  persist();
  emit();
  return state;
}

export function reset() {
  state = defaultState();
  persist();
  emit();
  return state;
}

export function exportJSON() {
  const { saveError, ...rest } = state;
  return JSON.stringify(rest, null, 2);
}

// Importa um JSON exportado; devolve { ok, reason? }.
export function importJSON(str) {
  let raw;
  try {
    raw = JSON.parse(str);
  } catch (_) {
    return { ok: false, reason: 'O arquivo não é um JSON válido.' };
  }
  if (!isObj(raw)) return { ok: false, reason: 'O conteúdo não é um estado do Prax.' };
  if (raw.schemaVersion !== undefined && raw.schemaVersion !== SCHEMA_VERSION) {
    return { ok: false, reason: 'Versão de dados incompatível (' + raw.schemaVersion + ').' };
  }
  state = stamp(normalize(raw));
  persist();
  emit();
  return { ok: true };
}

// NOTAS (dono COMPANION): CRUD do ramo state.notas, chave "<mapId>|<CT|TR>".
// DECISÃO: ficam aqui (não em rules.js) porque criadaEm/editadaEm precisam de Date.now() real no
//   momento exato da ação; usar o padrão genérico de stamp() (que promove null->now depois do
//   normalize) não dá para editadaEm, que também pode ser null legitimamente ("nunca editada") —
//   não há como distinguir esse null de um "acabou de editar, falta carimbar". Por isso o carimbo
//   nasce aqui, dentro do store, nunca em função pura (rules.js só lê com notasDoContexto).
function notaCtxKey(map, side) {
  return `${map}|${side}`;
}

export function addNota(map, side, texto) {
  const raw = String(texto ?? '');
  if (!raw.trim()) return state;
  const key = notaCtxKey(map, side);
  return set((s) => {
    if (!isObj(s.notas)) s.notas = {};
    if (!Array.isArray(s.notas[key])) s.notas[key] = [];
    const now = Date.now();
    const id = 'nt' + now + '-' + Math.random().toString(36).slice(2, 8);
    const texto2 = raw.length > 500 ? raw.slice(0, 500) : raw;
    s.notas[key].push({ id, texto: texto2, criadaEm: now, editadaEm: null });
    return s;
  });
}

export function updateNota(map, side, id, texto) {
  const raw = String(texto ?? '');
  if (!raw.trim()) return state;
  const key = notaCtxKey(map, side);
  return set((s) => {
    const list = s.notas && s.notas[key];
    if (!Array.isArray(list)) return s;
    const nota = list.find((n) => n.id === id);
    if (!nota) return s;
    nota.texto = raw.length > 500 ? raw.slice(0, 500) : raw;
    nota.editadaEm = Date.now();
    return s;
  });
}

export function deleteNota(map, side, id) {
  const key = notaCtxKey(map, side);
  return set((s) => {
    const list = s.notas && s.notas[key];
    if (!Array.isArray(list)) return s;
    s.notas[key] = list.filter((n) => n.id !== id);
    return s;
  });
}

// MAPA ATUAL (REDESENHO 2026-09-28, R1): ui.mapa é o mapa de todas as secções. setMapa escreve também
//   companion.map (o Modo jogo continua a ler o seu map, contrato F1); id fora de MAP_IDS (ou null)
//   limpa os dois. getMapa(urlMaps) aplica a precedência do contrato: o 1.º mapa VÁLIDO do URL
//   (route.maps) ganha a ui.mapa; sem URL válido, ui.mapa (que já trouxe o contexto legado na migração).
//   Não escreve nada: quem abre uma secção por URL decide se chama setMapa para o fixar.
export function setMapa(id) {
  const mapa = isMapa(id) ? id : null;
  return set((s) => {
    s.ui.mapa = mapa;
    s.companion.map = mapa;
  });
}

// LADO PARTILHADO (achado 6): setLado escreve ui.lado e instas.side juntos (instas.side fica coerente para
//   exports antigos); valor fora de CT/TR não faz nada.
export function setLado(lado) {
  if (!LADOS.includes(lado)) return state;
  return set((s) => {
    s.ui.lado = lado;
    s.instas.side = lado;
  });
}

export function getMapa(urlMaps = []) {
  const doUrl = Array.isArray(urlMaps) ? urlMaps.find(isMapa) : null;
  return doUrl || state.ui.mapa;
}

// VOLTAR À LISTA (RONDA 3, achado 3): o "Voltar ao playbook / às instas / às posições" dos detalhes era só um
//   link para a lista (perdia o scroll e criava um ciclo no histórico). Agora, se a entrada anterior do
//   histórico for a lista dessa área, o botão faz history.back() (o browser repõe o scroll); senão (entrada
//   direta por link) segue o href como antes. Vive aqui porque o store é carregado no arranque, antes de
//   qualquer área (o detalhe carrega depois do hashchange que interessa).
// CORREÇÃO pré-deploy (P2 do verificador): a rota anterior era uma variável global (sessionStorage) que
//   qualquer hashchange reescrevia, incluindo Back/Forward; um detalhe aberto por link direto podia então
//   fazer history.back() e sair do app. Agora a marca vive NA PRÓPRIA entrada do histórico
//   (history.state.pbgAnterior): só uma entrada sem marca (nova, ou a 1.ª da aba no arranque) é marcada,
//   uma vez; Back/Forward chegam a entradas já marcadas e nada muda. Sobrevive a um reload (o browser
//   guarda o history.state). Merge sempre: as chaves do Treino e da pré-visualização ficam intactas.

// Pura: a rota anterior `anterior` (hash) é a lista da área `area` ('playbook' | 'instas' | 'posicoes')?
export function voltarFazBack(anterior, area) {
  if (typeof anterior !== 'string' || !anterior.startsWith('#/') || typeof area !== 'string') return false;
  return parseHash(anterior, { [area]: true }).id === area;
}

// Pura: o state a gravar na entrada atual com a rota anterior `anterior`, ou null se ela já tem marca
//   (Back/Forward para uma entrada conhecida: não se mexe).
export function marcarEntrada(estado, anterior) {
  if (estado && typeof estado === 'object' && 'pbgAnterior' in estado) return null;
  return { ...(estado && typeof estado === 'object' ? estado : {}), pbgAnterior: anterior };
}

if (typeof window !== 'undefined' && typeof document !== 'undefined' && !document.__pbgVoltar) {
  document.__pbgVoltar = true;
  const marcar = (anterior) => {
    const novo = marcarEntrada(history.state, anterior);
    if (novo) history.replaceState(novo, '', location.href);
  };
  marcar(null); // 1.ª entrada desta página (link direto): não há lista antes dela
  window.addEventListener('hashchange', (e) => marcar(new URL(e.oldURL).hash));
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[data-voltar]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!voltarFazBack(history.state && history.state.pbgAnterior, a.dataset.voltar)) return;
    e.preventDefault();
    history.back();
  });
}

// Só para testes: limpa o estado em memória sem tocar no armazenamento.
export function _resetMemory() {
  state = defaultState();
  return state;
}

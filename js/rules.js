// rules.js: regras puras do Prax. Sem DOM, sem store, sem Date.now().
// DECISÃO: as funções que alteram estado mutam o objeto recebido (a cópia que o store.set entrega)
//   e devolvem esse mesmo objeto; recordResult devolve { ok, reason?, state } para poder recusar.
// DECISÃO: timestamps e ids de sessão ficam a null aqui; o store carimba-os com Date.now().
// REDESENHO 2026-09-28 (F4, Treino): o estado já não tem `drafts` nem o contexto antigo do compositor
//   (state.treino = { playlists }). Saem draft(), canStart() e visibleTreino(); startSession recebe a
//   lista de ids explícita (já na ordem de ordem-treino.js) e grava session.playlistId.

export const KINDS = ['solo', '2plus'];
export const OUTCOMES = ['success', 'repeat', 'skip', 'partial'];
export const FUNCOES = ['Suporte', 'Agressor', 'Âncora', 'Lurker'];

const indexCache = new WeakMap();

// Índice de plays por id, cacheado por catálogo.
function playIndex(catalog) {
  if (!catalog || !Array.isArray(catalog.plays)) return new Map();
  let idx = indexCache.get(catalog);
  if (!idx) {
    idx = new Map(catalog.plays.map((p) => [p.id, p]));
    indexCache.set(catalog, idx);
  }
  return idx;
}

export function findPlay(catalog, id) {
  return playIndex(catalog).get(id) || null;
}

export function findCall(catalog, id) {
  if (!catalog || !Array.isArray(catalog.calls)) return null;
  return catalog.calls.find((c) => c.id === id) || null;
}

function emptyProgress() {
  return { success: false, successVersao: null, ready: false, readyVersao: null, origin: null, readyOrigin: null, readyAt: null, attempts: [] };
}

function ensureProgress(state, playId) {
  if (!state.progress) state.progress = {};
  if (!state.progress[playId]) state.progress[playId] = emptyProgress();
  const g = state.progress[playId];
  if (!Array.isArray(g.attempts)) g.attempts = [];
  if (g.readyAt === undefined) g.readyAt = null;
  if (g.readyOrigin === undefined) g.readyOrigin = null;
  return g;
}

// Contexto: mapa, lado, posições (vazio = todas), função ('any' = não restringe), kinds (participação).
export function matchesContext(play, ctx, { participation = true } = {}) {
  if (!play || !ctx) return false;
  if (play.map !== ctx.map) return false;
  if (play.side !== ctx.side) return false;
  const positions = Array.isArray(ctx.positions) ? ctx.positions : [];
  if (positions.length && !positions.includes(play.positionId)) return false;
  const funcao = ctx.funcao || 'any';
  if (funcao !== 'any' && play.funcao !== funcao) return false;
  if (participation) {
    // Por classificar (participacao null/undefined): nunca passa, mesmo com Solo e 2+ ativos.
    if (play.participacao === null || play.participacao === undefined) return false;
    const kinds = Array.isArray(ctx.kinds) ? ctx.kinds : KINDS;
    if (!kinds.includes(play.participacao)) return false;
  }
  return true;
}

export function eligibleCompanion(play, state) {
  if (!play || !state || !state.progress) return false;
  const g = state.progress[play.id];
  if (!g) return false;
  return !!(
    g.success &&
    g.ready &&
    g.readyVersao === play.versaoTatica &&
    g.successVersao === play.versaoTatica
  );
}

// ÚNICA regra usada por lista, contagem, seleção e detalhe do Companion.
export function visibleCompanion(catalog, state) {
  const plays = (catalog && catalog.plays) || [];
  return plays.filter((p) => matchesContext(p, state.companion) && eligibleCompanion(p, state));
}

// NOTAS (dono COMPANION): chave do ramo state.notas para um mapa+lado.
export function notaKey(map, side) {
  return `${map}|${side}`;
}

// Notas manuais do contexto atual, mais recente primeiro. Pura: não lê Date.now(), não muta o state
// (as escritas — criar/editar/apagar — vivem em store.js, que carimba criadaEm/editadaEm de verdade).
export function notasDoContexto(state, map, side) {
  const key = notaKey(map, side);
  const list = (state && state.notas && state.notas[key]) || [];
  return [...list].sort((a, b) => (b.criadaEm || 0) - (a.criadaEm || 0));
}

// Nunca deixa kinds vazio; devolve false se recusou.
export function toggleKind(ctx, kind) {
  if (!ctx || !KINDS.includes(kind)) return false;
  if (!Array.isArray(ctx.kinds)) ctx.kinds = [...KINDS];
  if (ctx.kinds.includes(kind)) {
    if (ctx.kinds.length === 1) return false;
    ctx.kinds = ctx.kinds.filter((k) => k !== kind);
  } else {
    ctx.kinds = [...ctx.kinds, kind];
  }
  return true;
}

// Cópia da sequência + versões congeladas. `ids` é a lista explícita (a playlist de treino já ordenada
// por ordemTreino, ou os pendentes de um resumo); ids fora do catálogo ficam de fora; sem nenhum id válido
// não inicia (devolve o estado intacto). `playlistId` = playlist de origem (null numa sessão avulsa).
export function startSession(state, catalog, mapId, { ts = null, id = null, ids = [], name = null, playlistId = null } = {}) {
  const useIds = (Array.isArray(ids) ? ids : []).filter((pid) => !!findPlay(catalog, pid));
  if (!useIds.length) return state;
  const versions = {};
  for (const pid of useIds) versions[pid] = findPlay(catalog, pid).versaoTatica;
  state.session = {
    id,
    name: name || 'Treino',
    map: mapId,
    playlistId: typeof playlistId === 'string' && playlistId ? playlistId : null,
    ids: [...useIds],
    versions,
    index: 0,
    results: [],
    partner: false,
    startedAt: ts,
    finishedAt: null,
  };
  state.summary = null;
  return state;
}

function closeSession(state, ts) {
  const t = state.session;
  if (!t) return;
  t.finishedAt = ts;
  state.summary = { sessionId: t.id, name: t.name, map: t.map, results: [...t.results] };
  state.session = null;
}

// outcome ∈ success|repeat|skip|partial. DECISÃO (2026-10-02): success em 2plus já NÃO exige
//   coordenou (treinar o duo com o colega no servidor é irrealista); coordenou fica só como registo.
export function recordResult(state, catalog, outcome, { coordenou = false, ts = null } = {}) {
  const t = state.session;
  if (!t) return { ok: false, reason: 'Não há sessão em andamento.', state };
  if (!OUTCOMES.includes(outcome)) return { ok: false, reason: 'Resultado desconhecido.', state };
  const playId = t.ids[t.index];
  if (playId === undefined) return { ok: false, reason: 'A sessão já terminou.', state };
  const play = findPlay(catalog, playId);
  coordenou = coordenou === true;
  const versao = t.versions && t.versions[playId] !== undefined ? t.versions[playId] : play ? play.versaoTatica : null;
  t.results.push({ playId, outcome, versao, coordenou, ts });
  if (play) {
    const g = ensureProgress(state, playId);
    g.attempts.push({ outcome, versao, coordenou, ts });
    if (outcome === 'success') {
      // Só success cria evidência; partial/skip/repeat nunca mexem em ready.
      g.success = true;
      g.successVersao = versao;
      g.origin = 'Treino "' + t.name + '"';
    }
  }
  t.index += 1;
  t.partner = false;
  if (t.index >= t.ids.length) closeSession(state, ts);
  return { ok: true, state };
}

// Regista só o que foi informado; não conclui os restantes.
export function endSessionEarly(state, { ts = null } = {}) {
  if (!state.session) return state;
  closeSession(state, ts);
  return state;
}

export function canMarkReady(state, play) {
  if (!play || !state || !state.progress) return false;
  const g = state.progress[play.id];
  return !!(g && g.success && g.successVersao === play.versaoTatica);
}

// ready=true só com sucesso na versão atual (grava readyOrigin + readyAt, carimbado pelo store;
// NUNCA mexe em origin, que é a origem do TREINO e fica preservada); ready=false preserva attempts,
// success, origin e o histórico de readyAt/readyOrigin anteriores.
export function setReady(state, catalog, playId, ready, { ts = null } = {}) {
  const play = findPlay(catalog, playId);
  if (!play) return state;
  const g = ensureProgress(state, playId);
  if (ready) {
    if (!(g.success && g.successVersao === play.versaoTatica)) return state;
    g.ready = true;
    g.readyVersao = play.versaoTatica;
    g.readyOrigin = 'Confirmado no resumo da sessão';
    g.readyAt = ts;
  } else {
    g.ready = false;
    g.readyVersao = null;
  }
  return state;
}

// Rótulo de participação (UI em PT-BR).
export function kindLabel(play) {
  if (!play || play.participacao === null || play.participacao === undefined) return 'Por classificar';
  return play.participacao === 'solo' ? 'Solo' : '2+';
}

// COMPANION — playlists do modo custom (RONDA PLAYBOOK/COMPANION, 2026-09-14): funções puras,
// partilhadas por qualquer área que precise de ligar/desligar um item na playlist de um mapa
// (state.companion.playlists[mapId]), sem nenhuma área importar companion.js diretamente (regra
// transversal: só ui.js/rules.js/store.js entre áreas). `kind` é 'call'|'insta'|'play'.
export function isInPlaylist(playlist, kind, id) {
  return Array.isArray(playlist) && playlist.some((it) => it && it.kind === kind && it.id === id);
}

// Nunca muta a playlist recebida; devolve sempre um array novo.
export function togglePlaylistItem(playlist, kind, id) {
  const list = Array.isArray(playlist) ? playlist : [];
  const idx = list.findIndex((it) => it && it.kind === kind && it.id === id);
  if (idx >= 0) return [...list.slice(0, idx), ...list.slice(idx + 1)];
  return [...list, { kind, id }];
}

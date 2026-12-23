// Testes das regras puras (rules.js) e do store (store.js). Correr: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as rules from '../js/rules.js';
import * as store from '../js/store.js';

function play(id, extra = {}) {
  return {
    id,
    map: 'inferno',
    side: 'CT',
    positionId: 'ictbagg',
    position: 'B Aggressor',
    name: 'Play ' + id,
    description: 'desc',
    tipo: 'dominio',
    status: 'validada',
    utilTags: [],
    video: null,
    vdur: null,
    px: null,
    link: null,
    versaoTatica: 1,
    versaoEditorial: 1,
    participacao: 'solo',
    funcao: 'Suporte',
    situacao: null,
    prepare: null,
    execute: null,
    check: null,
    quando: null,
    faca: null,
    lembre: null,
    ...extra,
  };
}

function catalog() {
  return {
    versao: 8,
    maps: [{ id: 'inferno', name: 'Inferno' }, { id: 'mirage', name: 'Mirage' }],
    positions: [
      { id: 'ictbagg', map: 'inferno', side: 'CT', name: 'B Aggressor', short: 'B Aggr' },
      { id: 'ictmid', map: 'inferno', side: 'CT', name: 'Meio', short: 'Mid' },
    ],
    plays: [
      play('a'),
      play('b', { participacao: '2plus', funcao: 'Agressor' }),
      play('c', { positionId: 'ictmid', position: 'Meio', participacao: null, funcao: null }),
      play('d', { side: 'TR', participacao: 'solo' }),
      play('m', { map: 'mirage', participacao: 'solo' }),
    ],
    calls: [],
  };
}

function fresh() {
  return store.defaultState();
}

test('matchesContext: mapa, lado, posições, função e participação', () => {
  const c = catalog();
  const ctx = { map: 'inferno', side: 'CT', positions: [], funcao: 'any', kinds: ['solo', '2plus'] };
  assert.equal(rules.matchesContext(c.plays[0], ctx), true);
  assert.equal(rules.matchesContext(c.plays[3], ctx), false, 'lado TR não passa');
  assert.equal(rules.matchesContext(c.plays[4], ctx), false, 'mirage não passa');
  assert.equal(rules.matchesContext(c.plays[0], { ...ctx, positions: ['ictmid'] }), false);
  // c tem participacao null (por classificar): nunca passa com participation ligado, mesmo na posição certa.
  assert.equal(rules.matchesContext(c.plays[2], { ...ctx, positions: ['ictmid'] }), false);
  assert.equal(rules.matchesContext(c.plays[2], { ...ctx, positions: ['ictmid'] }, { participation: false }), true);
  assert.equal(rules.matchesContext(c.plays[0], { ...ctx, funcao: 'Agressor' }), false);
  assert.equal(rules.matchesContext(c.plays[1], { ...ctx, funcao: 'Agressor' }), true);
  assert.equal(rules.matchesContext(c.plays[1], { ...ctx, kinds: ['solo'] }), false);
  assert.equal(rules.matchesContext(c.plays[1], { ...ctx, kinds: ['solo'] }, { participation: false }), true);
});

test('participacao null: nunca passa nos filtros, mesmo com Solo e 2+ ativos', () => {
  const c = catalog();
  const base = { map: 'inferno', side: 'CT', positions: [], funcao: 'any' };
  assert.equal(rules.matchesContext(c.plays[2], { ...base, kinds: ['solo', '2plus'] }), false);
  assert.equal(rules.matchesContext(c.plays[2], { ...base, kinds: ['solo'] }), false);
  assert.equal(rules.matchesContext(c.plays[2], { ...base, kinds: ['2plus'] }), false);
  // Com participation desligado (usado para contar "por classificar"), o resto do contexto ainda se aplica.
  assert.equal(rules.matchesContext(c.plays[2], { ...base, kinds: ['solo', '2plus'] }, { participation: false }), true);
  assert.equal(rules.kindLabel(c.plays[2]), 'Por classificar');
  assert.equal(rules.kindLabel(c.plays[0]), 'Solo');
  assert.equal(rules.kindLabel(c.plays[1]), '2+');
});

test('toggleKind nunca deixa kinds vazio', () => {
  const ctx = { kinds: ['solo', '2plus'] };
  assert.equal(rules.toggleKind(ctx, 'solo'), true);
  assert.deepEqual(ctx.kinds, ['2plus']);
  assert.equal(rules.toggleKind(ctx, '2plus'), false);
  assert.deepEqual(ctx.kinds, ['2plus']);
  assert.equal(rules.toggleKind(ctx, 'solo'), true);
  assert.deepEqual(ctx.kinds.sort(), ['2plus', 'solo']);
});

test('sessão copia a sequência: mudar o array de ids recebido não muda a sessão', () => {
  const c = catalog();
  const s = fresh();
  const ids = ['a', 'b'];
  rules.startSession(s, c, 'inferno', { ids });
  assert.deepEqual(s.session.ids, ['a', 'b']);
  assert.deepEqual(s.session.versions, { a: 1, b: 1 });
  ids.push('c');
  ids.reverse();
  assert.deepEqual(s.session.ids, ['a', 'b']);
});

// DECISÃO (2026-10-02): treinar o duo com o colega é irrealista; success em 2plus não exige coordenou.
test('2plus: sucesso sem coordenou é aceite e regista coordenou=false', () => {
  const c = catalog();
  const s = fresh();
  rules.startSession(s, c, 'inferno', { ids: ['b'] });
  const r2 = rules.recordResult(s, c, 'success');
  assert.equal(r2.ok, true);
  assert.equal(s.progress.b.success, true);
  assert.equal(s.progress.b.attempts[0].coordenou, false);
  assert.equal(s.session, null, 'sessão de 1 item fecha');
  assert.equal(s.summary.results.length, 1);
});

test('skip/repeat/partial não criam prontidão nem apagam prontidão anterior', () => {
  const c = catalog();
  const s = fresh();
  s.progress.a = { success: true, successVersao: 1, ready: true, readyVersao: 1, origin: 'x', attempts: [] };
  rules.startSession(s, c, 'inferno', { ids: ['a', 'a', 'a', 'b'] });
  assert.equal(rules.recordResult(s, c, 'skip').ok, true);
  assert.equal(rules.recordResult(s, c, 'repeat').ok, true);
  assert.equal(rules.recordResult(s, c, 'partial').ok, true);
  assert.equal(s.progress.a.ready, true, 'prontidão anterior preservada');
  assert.equal(s.progress.a.attempts.length, 3);
  assert.equal(rules.recordResult(s, c, 'partial').ok, true);
  assert.equal(s.progress.b.success, false);
  assert.equal(s.progress.b.ready, false);
  assert.equal(rules.eligibleCompanion(c.plays[1], s), false);
});

test('setReady só com sucesso na versão atual; retirar preserva attempts', () => {
  const c = catalog();
  const s = fresh();
  rules.setReady(s, c, 'a', true);
  assert.equal(s.progress.a.ready, false, 'sem sucesso não fica pronta');
  s.progress.a = { success: true, successVersao: 1, ready: false, readyVersao: null, origin: 'Treino "x"', readyOrigin: null, attempts: [{ outcome: 'success', versao: 1, coordenou: false, ts: 1 }] };
  rules.setReady(s, c, 'a', true);
  assert.equal(s.progress.a.ready, true);
  assert.equal(s.progress.a.origin, 'Treino "x"', 'setReady nunca apaga a origem do treino');
  assert.equal(s.progress.a.readyOrigin, 'Confirmado no resumo da sessão');
  assert.equal(rules.eligibleCompanion(c.plays[0], s), true);
  // Versão tática nova invalida a prontidão sem apagar histórico.
  const c2 = catalog();
  c2.plays[0].versaoTatica = 2;
  assert.equal(rules.eligibleCompanion(c2.plays[0], s), false);
  rules.setReady(s, c2, 'a', true);
  assert.equal(s.progress.a.readyVersao, 1, 'não sobe para v2 sem sucesso em v2');
  // Retirar prontidão.
  rules.setReady(s, c, 'a', false);
  assert.equal(s.progress.a.ready, false);
  assert.equal(s.progress.a.success, true);
  assert.equal(s.progress.a.attempts.length, 1);
});

test('visibleCompanion usa contexto + elegibilidade', () => {
  const c = catalog();
  const s = fresh();
  // matchesContext/visibleCompanion continuam genéricos (aceitam qualquer ctx com map/side/positions/
  // funcao/kinds); state.companion, desde a reescrita "plano de jogo" (2026-09-14), já não traz esta
  // forma por omissão (virou {map, modo, playlists}, ver store.js) — este teste monta o ctx à mão, só
  // para continuar a cobrir matchesContext/visibleCompanion como funções puras genéricas.
  s.companion = { map: 'inferno', side: 'CT', positions: [], funcao: 'any', kinds: ['solo', '2plus'] };
  s.progress.a = { success: true, successVersao: 1, ready: true, readyVersao: 1, origin: 'x', attempts: [] };
  s.progress.b = { success: true, successVersao: 1, ready: false, readyVersao: null, origin: 'x', attempts: [] };
  assert.deepEqual(rules.visibleCompanion(c, s).map((p) => p.id), ['a']);
  s.companion.kinds = ['2plus'];
  assert.deepEqual(rules.visibleCompanion(c, s), []);
});

test('endSessionEarly regista só o informado', () => {
  const c = catalog();
  const s = fresh();
  rules.startSession(s, c, 'inferno', { ids: ['a', 'b', 'c'] });
  rules.recordResult(s, c, 'success');
  rules.endSessionEarly(s);
  assert.equal(s.session, null);
  assert.equal(s.summary.results.length, 1);
  assert.equal(s.progress.b, undefined);
  assert.equal(s.progress.c, undefined);
});

test('store.set aplica mutador, carimba ts e devolve novo objeto', () => {
  store._resetMemory();
  const c = catalog();
  const before = store.get();
  store.set((s) => {
    rules.startSession(s, c, 'inferno', { ids: ['a'] });
  });
  const after = store.get();
  assert.notEqual(before, after);
  assert.ok(after.session.id);
  assert.ok(after.session.startedAt > 0);
  const res = [];
  store.set((s) => {
    res.push(rules.recordResult(s, c, 'success'));
  });
  assert.equal(res[0].ok, true);
  assert.ok(store.get().progress.a.attempts[0].ts > 0);
  assert.equal(store.get().session, null);
  // Mutador que devolve { ok, state } também é aceite.
  store.set((s) => rules.recordResult(s, c, 'skip'));
  assert.equal(store.get().session, null);
  assert.ok(store.get().progress.a.attempts.length >= 1, 'o estado anterior sobrevive ao mutador que devolve { ok, state }');
});

test('store.importJSON rejeita lixo e aceita export', () => {
  store._resetMemory();
  assert.equal(store.importJSON('{nope').ok, false);
  assert.equal(store.importJSON('{"schemaVersion":99}').ok, false);
  store.set((s) => {
    s.ui.mapa = 'mirage';
  });
  const txt = store.exportJSON();
  store._resetMemory();
  assert.equal(store.get().ui.mapa, null);
  assert.equal(store.importJSON(txt).ok, true);
  assert.equal(store.get().ui.mapa, 'mirage');
  // Em Node não há localStorage: o store avisa em vez de rebentar.
  const se = store.get().saveError;
  assert.ok(se === null || typeof se === 'string');
});

// ---------- COMPANION playlists (RONDA PLAYBOOK/COMPANION, 2026-09-14) ----------

test('isInPlaylist: falso em playlist vazia/inválida, verdadeiro só com o mesmo kind+id', () => {
  assert.equal(rules.isInPlaylist([], 'call', 'x'), false);
  assert.equal(rules.isInPlaylist(null, 'call', 'x'), false);
  assert.equal(rules.isInPlaylist([{ kind: 'insta', id: 'x' }], 'call', 'x'), false);
  assert.equal(rules.isInPlaylist([{ kind: 'call', id: 'y' }], 'call', 'x'), false);
  assert.equal(rules.isInPlaylist([{ kind: 'call', id: 'x' }], 'call', 'x'), true);
});

test('togglePlaylistItem: adiciona quando falta, remove quando já está, nunca muta o array recebido', () => {
  const original = [{ kind: 'call', id: 'a' }];
  const added = rules.togglePlaylistItem(original, 'insta', 'b');
  assert.deepEqual(added, [{ kind: 'call', id: 'a' }, { kind: 'insta', id: 'b' }]);
  assert.equal(original.length, 1, 'não muta o array original');
  const removed = rules.togglePlaylistItem(added, 'call', 'a');
  assert.deepEqual(removed, [{ kind: 'insta', id: 'b' }]);
});

test('togglePlaylistItem: playlist ausente (undefined/null) começa vazia', () => {
  assert.deepEqual(rules.togglePlaylistItem(undefined, 'play', 'p1'), [{ kind: 'play', id: 'p1' }]);
});

// ---------- store: whitelist e migração de state.companion ("Modo jogo", RONDA MODO-JOGO 2026-09-15) ----------

test('defaultState: companion novo é {map:null, side:null, playlists:{}, posicao:{}}', () => {
  const s = store.defaultState();
  assert.deepEqual(s.companion, { map: null, side: null, playlists: {}, posicao: {} });
});

test('normalize (via importJSON): aceita companion válido, incluindo playlists por mapa', () => {
  const raw = {
    schemaVersion: 1,
    companion: {
      map: 'ancient',
      side: 'TR',
      playlists: { ancient: [{ kind: 'call', id: 'c1' }, { kind: 'play', id: 'p1' }] },
    },
  };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion, {
    map: 'ancient', side: 'TR', playlists: { ancient: [{ kind: 'call', id: 'c1' }, { kind: 'play', id: 'p1' }] }, posicao: {},
  });
});

test('normalize: companion.side só aceita "CT"/"TR"; qualquer outro valor (incluindo ausente) vira null', () => {
  const r1 = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'nuke', side: 'lixo' } }));
  assert.equal(r1.ok, true);
  assert.equal(store.get().companion.side, null);
  const r2 = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'nuke' } }));
  assert.equal(r2.ok, true);
  assert.equal(store.get().companion.side, null);
  const r3 = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'nuke', side: 'TR' } }));
  assert.equal(r3.ok, true);
  assert.equal(store.get().companion.side, 'TR');
});

test('normalize: playlists descarta entradas malformadas (kind inválido, id ausente, item não-objeto) mantendo as válidas', () => {
  const raw = {
    schemaVersion: 1,
    companion: {
      map: 'inferno',
      side: 'CT',
      playlists: {
        inferno: [
          { kind: 'call', id: 'ok1' },
          { kind: 'bomba', id: 'x' }, // kind fora do vocabulário
          { kind: 'play' }, // sem id
          'lixo', // não é objeto
          { kind: 'insta', id: 'ok2' },
        ],
      },
    },
  };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion.playlists, { inferno: [{ kind: 'call', id: 'ok1' }, { kind: 'insta', id: 'ok2' }] });
});

test('normalize: companion.posicao aceita {mapId:{CT,TR}} com strings/null; entradas malformadas caem em silêncio (mapas validados contra MAP_IDS)', () => {
  const raw = {
    schemaVersion: 1,
    companion: {
      map: 'inferno',
      side: 'CT',
      posicao: {
        inferno: { CT: 'mid-player', TR: null },
        nuke: { CT: 123, TR: 'awp-player' }, // CT não é string -> vira null, TR sobrevive
        '': { CT: 'x', TR: 'y' }, // mapId vazio -> descartado
        foo: { CT: 'x', TR: 'y' }, // mapa fora de MAP_IDS -> descartado
        mirage: { CT: null, TR: null }, // sem nenhuma posição -> descartado (entry.CT||entry.TR falso)
        ancient: 'nao-e-objeto', // sides não é objeto -> descartado
      },
    },
  };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion.posicao, {
    inferno: { CT: 'mid-player', TR: null },
    nuke: { CT: null, TR: 'awp-player' },
  });
});

test('normalize: companion.posicao ausente devolve {} (nunca rebenta) e companion.roles antigo é descartado', () => {
  const r = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'inferno', side: 'CT' } }));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion.posicao, {});
  const r2 = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'inferno', side: 'CT', roles: { inferno: { CT: 'mid-player', TR: null } } } }));
  assert.equal(r2.ok, true);
  assert.deepEqual(store.get().companion.posicao, {}, 'roles não migra para posicao');
  assert.equal('roles' in store.get().companion, false);
});

test('normalize: companion.map e chaves de playlists fora de MAP_IDS caem em silêncio', () => {
  const r = store.importJSON(JSON.stringify({ schemaVersion: 1, companion: { map: 'foo', playlists: { foo: [{ kind: 'call', id: 'x' }], inferno: [{ kind: 'call', id: 'ok' }] } } }));
  assert.equal(r.ok, true);
  assert.equal(store.get().companion.map, null);
  assert.deepEqual(store.get().companion.playlists, { inferno: [{ kind: 'call', id: 'ok' }] });
});

test('normalize: estado antigo com "modo" (reescrita "plano de jogo", 2026-09-14) preserva as playlists; modo cai silenciosamente, side fica null até escolher no wizard', () => {
  const raw = {
    schemaVersion: 1,
    companion: { map: 'inferno', modo: 'custom', playlists: { inferno: [{ kind: 'call', id: 'c1' }] } },
  };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion, { map: 'inferno', side: null, playlists: { inferno: [{ kind: 'call', id: 'c1' }] }, posicao: {} });
  assert.equal('modo' in store.get().companion, false);
});

test('normalize: um estado ainda mais antigo de companion (positions/funcao/kinds/selected/focus, de antes da reescrita de 2026-09-14) não rebenta; side "CT"/"TR" sobrevive (mesmo campo/sentido de sempre), o resto cai silenciosamente', () => {
  const raw = { schemaVersion: 1, companion: { map: 'inferno', side: 'CT', positions: ['a'], funcao: 'Suporte', kinds: ['solo'], selected: 'x', focus: true } };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().companion, { map: 'inferno', side: 'CT', playlists: {}, posicao: {} });
});

// ---------- store: whitelist de state.playbook (área nova) ----------

test('defaultState: playbook novo é {sides:[],participacoes:[],naturezas:[],posicoes:[],tipos:[]}', () => {
  const s = store.defaultState();
  assert.deepEqual(s.playbook, { sides: [], participacoes: [], naturezas: [], posicoes: [], tipos: [] });
});

test('normalize: playbook aceita arrays válidos e filtra vocabulário inválido; maps/sites antigos caem', () => {
  const raw = {
    schemaVersion: 1,
    playbook: { maps: ['inferno', 'nuke'], sides: ['CT', 'BOMB'], participacoes: ['solo', 'quinteto'], tipos: ['opening', 'lixo'], sites: ['A', 'Mid'], naturezas: ['agressao', 'lixo'], posicoes: ['b-aggr', 'b-aggr', 'mid'] },
  };
  const r = store.importJSON(JSON.stringify(raw));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().playbook, { sides: ['CT'], participacoes: ['solo'], naturezas: ['agressao'], posicoes: ['b-aggr', 'mid'], tipos: ['opening'] });
});

test("normalize: playbook.participacoes 'trio' antigo vira 'duo' (sem duplicar)", () => {
  const r = store.importJSON(JSON.stringify({ schemaVersion: 1, playbook: { participacoes: ['trio', 'solo', 'duo'] } }));
  assert.equal(r.ok, true);
  assert.deepEqual(store.get().playbook.participacoes, ['duo', 'solo']);
});

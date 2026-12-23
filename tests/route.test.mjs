// Testes de js/route.js: parseHash (URLs partilháveis com mapa/lado, RONDA URLs 2026-09-15) e o seu
// inverso buildPath. Correr: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHash, buildPath, classifySegment } from '../js/route.js';

const AREAS = { home: 1, treino: 1, companion: 1, calls: 1, playbook: 1, instas: 1, cfgs: 1, item: 1, instaitem: 1, playbookitem: 1, posicoes: 1, posicaoitem: 1, howto: 1 };

function parse(h) {
  return parseHash(h, AREAS);
}

// ---------- classifySegment ----------

test('classifySegment: reconhece lado, mapa, combinações com "+" e ignora o resto', () => {
  assert.deepEqual(classifySegment('ct'), { type: 'side', values: ['ct'] });
  assert.deepEqual(classifySegment('TR'), { type: 'side', values: ['tr'] });
  assert.deepEqual(classifySegment('ct+tr'), { type: 'side', values: ['ct', 'tr'] });
  assert.deepEqual(classifySegment('mirage'), { type: 'map', values: ['mirage'] });
  assert.deepEqual(classifySegment('inferno+mirage'), { type: 'map', values: ['inferno', 'mirage'] });
  assert.equal(classifySegment('mirage+ct'), null); // misto: nem tudo mapa, nem tudo lado
  assert.equal(classifySegment('nao-existe'), null);
  assert.equal(classifySegment(''), null);
  assert.equal(classifySegment(null), null);
});

// ---------- parseHash: home / áreas simples sem segmentos ----------

test('parseHash: hash vazio ou desconhecido cai em home, sem rebentar', () => {
  assert.equal(parse('').id, 'home');
  assert.equal(parse('#/naoexiste').id, 'home');
  assert.deepEqual(parse('#/naoexiste').maps, []);
});

test('parseHash: áreas sem segmentos (treino, cfgs) continuam neutras', () => {
  const r = parse('#/treino');
  assert.equal(r.id, 'treino');
  assert.deepEqual(r.maps, []);
  assert.deepEqual(r.sides, []);
});

// ---------- parseHash: listas (calls/playbook/companion) ----------

test('parseHash: #/calls/<mapa>/<lado> escreve maps e sides (maiúsculas)', () => {
  const r = parse('#/calls/mirage/tr');
  assert.equal(r.id, 'calls');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['TR']);
});

test('parseHash: ordem dos segmentos não importa (lado antes do mapa)', () => {
  const r = parse('#/calls/tr/mirage');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['TR']);
});

test('parseHash: só mapa ou só lado, sem o outro segmento', () => {
  assert.deepEqual(parse('#/calls/mirage'), { ...parse('#/calls/mirage'), maps: ['mirage'], sides: [] });
  assert.deepEqual(parse('#/calls/tr').sides, ['TR']);
  assert.deepEqual(parse('#/calls/tr').maps, []);
});

test('parseHash: vários valores com "+", ordenados e sem duplicar na leitura', () => {
  const r = parse('#/calls/inferno+mirage/ct+tr');
  assert.deepEqual(r.maps, ['inferno', 'mirage']);
  assert.deepEqual(r.sides, ['CT', 'TR']);
});

test('parseHash: #/calls bare (sem segmentos) devolve maps/sides vazios', () => {
  const r = parse('#/calls');
  assert.equal(r.id, 'calls');
  assert.deepEqual(r.maps, []);
  assert.deepEqual(r.sides, []);
});

test('parseHash: playbook segue exatamente o mesmo esquema de calls', () => {
  const r = parse('#/playbook/ancient/ct');
  assert.equal(r.id, 'playbook');
  assert.deepEqual(r.maps, ['ancient']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/companion/<mapa>/<lado> escreve maps/sides (o módulo usa só o 1.º valor)', () => {
  const r = parse('#/companion/nuke/ct');
  assert.equal(r.id, 'companion');
  assert.deepEqual(r.maps, ['nuke']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: segmento desconhecido numa lista é ignorado, nunca rebenta', () => {
  const r = parse('#/calls/lixo-nenhum');
  assert.equal(r.id, 'calls');
  assert.deepEqual(r.maps, []);
  assert.deepEqual(r.sides, []);
});

// ---------- parseHash: instas/playbook — lista OU detalhe sob o mesmo prefixo ----------

test('parseHash: #/instas sem segmentos continua a lista normal', () => {
  const r = parse('#/instas');
  assert.equal(r.id, 'instas');
  assert.equal(r.instaId, null);
});

test('parseHash: #/instas/<mapa>/<lado> é lista filtrada, nunca detalhe', () => {
  const r = parse('#/instas/inferno/ct');
  assert.equal(r.id, 'instas');
  assert.equal(r.instaId, null);
  assert.deepEqual(r.maps, ['inferno']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/instas/<id> (retrocompat) continua a abrir o detalhe', () => {
  const r = parse('#/instas/inferno-CT-banana-smoke-1');
  assert.equal(r.id, 'instaitem');
  assert.equal(r.instaId, 'inferno-CT-banana-smoke-1');
});

test('parseHash: #/instas/<lado>/<id> (novo formato) abre o detalhe com o id certo', () => {
  const r = parse('#/instas/tr/mirage-TR-window-sheet');
  assert.equal(r.id, 'instaitem');
  assert.equal(r.instaId, 'mirage-TR-window-sheet');
});

test('parseHash: #/instas/<id>?spawn=2 preserva a query no detalhe', () => {
  const r = parse('#/instas/tr/mirage-TR-window-sheet?spawn=2');
  assert.equal(r.id, 'instaitem');
  assert.equal(r.instaId, 'mirage-TR-window-sheet');
  assert.equal(r.query.get('spawn'), '2');
});

test('parseHash: playbook replica lista-ou-detalhe (retrocompat + novo formato)', () => {
  const legacy = parse('#/playbook/ancient-tr-duo-b-ramp');
  assert.equal(legacy.id, 'playbookitem');
  assert.equal(legacy.playbookId, 'ancient-tr-duo-b-ramp');

  const novo = parse('#/playbook/ct/ancient-tr-duo-b-ramp');
  assert.equal(novo.id, 'playbookitem');
  assert.equal(novo.playbookId, 'ancient-tr-duo-b-ramp');

  const lista = parse('#/playbook/ancient/ct');
  assert.equal(lista.id, 'playbook');
  assert.equal(lista.playbookId, null);
});

// ---------- parseHash: posicoes — lista (0-2 segmentos mapa/lado) OU item (SEMPRE mapa+lado+roleId) ----------

test('parseHash: #/posicoes sem segmentos é a lista normal', () => {
  const r = parse('#/posicoes');
  assert.equal(r.id, 'posicoes');
  assert.equal(r.roleId, null);
  assert.deepEqual(r.maps, []);
  assert.deepEqual(r.sides, []);
});

test('parseHash: #/posicoes/<mapa>/<lado> é lista filtrada, nunca item', () => {
  const r = parse('#/posicoes/mirage/ct');
  assert.equal(r.id, 'posicoes');
  assert.equal(r.roleId, null);
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/posicoes/<lado>/<mapa> — ordem não importa, mesmo esquema das outras listas', () => {
  const r = parse('#/posicoes/ct/mirage');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/posicoes/<mapa>/<lado>/<roleId> é sempre item (3.º segmento), nunca lista', () => {
  const r = parse('#/posicoes/mirage/ct/connector-player');
  assert.equal(r.id, 'posicaoitem');
  assert.equal(r.roleId, 'connector-player');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/posicoes/<lado>/<mapa>/<roleId> — o roleId é o segmento que não classifica, em qualquer ordem', () => {
  const r = parse('#/posicoes/ct/mirage/connector-player');
  assert.equal(r.id, 'posicaoitem');
  assert.equal(r.roleId, 'connector-player');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['CT']);
});

test('parseHash: #/posicoes/<roleId> com roleId codificado é decodificado', () => {
  const r = parse('#/posicoes/mirage/ct/role%20com%20espaco');
  assert.equal(r.roleId, 'role com espaco');
});

// ---------- parseHash: item (nunca é lista) ----------

test('parseHash: #/item/<id> (antigo) continua a funcionar', () => {
  const r = parse('#/item/call%7Cnuke%7Ctr-rush-a');
  assert.equal(r.id, 'item');
  assert.equal(r.itemId, 'call|nuke|tr-rush-a');
});

test('parseHash: #/item/<lado>/<id> (novo) extrai o id certo, lado é só cosmético', () => {
  const r = parse('#/item/tr/call%7Cnuke%7Ctr-rush-a');
  assert.equal(r.id, 'item');
  assert.equal(r.itemId, 'call|nuke|tr-rush-a');
});

test('parseHash: #/item sem id devolve itemId null (link malformado, vazio honesto)', () => {
  assert.equal(parse('#/item').itemId, null);
  assert.equal(parse('#/item/').itemId, null);
});

// ---------- buildPath ----------

test('buildPath: lista com maps/sides, ordenados e deduplicados', () => {
  assert.equal(buildPath('calls', { maps: ['mirage', 'inferno', 'inferno'], sides: ['TR', 'CT'] }), '#/calls/inferno+mirage/ct+tr');
});

test('buildPath: só mapa, ou só lado, ou nenhum', () => {
  assert.equal(buildPath('calls', { maps: ['mirage'] }), '#/calls/mirage');
  assert.equal(buildPath('calls', { sides: ['TR'] }), '#/calls/tr');
  assert.equal(buildPath('calls', {}), '#/calls');
  assert.equal(buildPath('calls', { maps: [], sides: [] }), '#/calls');
});

test('buildPath: aceita string solta em map/side (áreas singulares)', () => {
  assert.equal(buildPath('instas', { map: 'inferno', side: 'CT' }), '#/instas/inferno/ct');
  assert.equal(buildPath('companion', { map: 'nuke', side: 'ct' }), '#/companion/nuke/ct');
});

test('buildPath: ignora valores inválidos sem rebentar', () => {
  assert.equal(buildPath('calls', { maps: ['nao-existe'], sides: ['xx'] }), '#/calls');
});

test('buildPath: item com id (encodeURIComponent) e lado cosmético opcional', () => {
  assert.equal(buildPath('item', { id: 'call|nuke|tr-rush-a', side: 'TR' }), '#/item/tr/call%7Cnuke%7Ctr-rush-a');
  assert.equal(buildPath('item', { id: 'call|nuke|tr-rush-a' }), '#/item/call%7Cnuke%7Ctr-rush-a');
});

test('buildPath: instas/playbook usam o mesmo prefixo da lista para o detalhe', () => {
  assert.equal(buildPath('instas', { id: 'inferno-CT-banana-smoke-1', side: 'CT' }), '#/instas/ct/inferno-CT-banana-smoke-1');
  assert.equal(buildPath('playbook', { id: 'ancient-tr-duo-b-ramp', side: 'TR' }), '#/playbook/tr/ancient-tr-duo-b-ramp');
});

test('buildPath: posicoes com roleId leva SEMPRE mapa+lado (roleId não é único sozinho)', () => {
  assert.equal(buildPath('posicoes', { map: 'mirage', side: 'CT', roleId: 'connector-player' }), '#/posicoes/mirage/ct/connector-player');
});

test('buildPath: posicoes com roleId mas sem mapa/lado — só o roleId (caso degradado, nunca rebenta)', () => {
  assert.equal(buildPath('posicoes', { roleId: 'connector-player' }), '#/posicoes/connector-player');
});

// ---------- round-trip parseHash <-> buildPath ----------

test('round-trip: buildPath(parseHash(h)) reproduz o mesmo hash para listas', () => {
  for (const h of ['#/calls', '#/calls/mirage', '#/calls/tr', '#/calls/inferno+mirage/ct+tr']) {
    const r = parse(h);
    assert.equal(buildPath('calls', { maps: r.maps, sides: r.sides }), h);
  }
});

test('round-trip: buildPath(parseHash(h)) reproduz o formato canónico para itens', () => {
  const r = parse('#/item/tr/call%7Cnuke%7Ctr-rush-a');
  assert.equal(buildPath('item', { id: r.itemId, side: 'TR' }), '#/item/tr/call%7Cnuke%7Ctr-rush-a');
});

test('round-trip: posicoes reproduz o mesmo hash para lista e para item', () => {
  for (const h of ['#/posicoes', '#/posicoes/mirage', '#/posicoes/ct', '#/posicoes/mirage/ct']) {
    const r = parse(h);
    assert.equal(buildPath('posicoes', { maps: r.maps, sides: r.sides }), h);
  }
  const r = parse('#/posicoes/mirage/ct/connector-player');
  assert.equal(buildPath('posicoes', { map: r.maps[0], side: r.sides[0], roleId: r.roleId }), '#/posicoes/mirage/ct/connector-player');
});

// ---------- REDESENHO 2026-09-28 (R1): um só mapa por área; lista fechada MAP_IDS ----------

test('parseHash: URL multi-mapa legada usa o 1.º mapa escrito nas áreas de um só mapa', () => {
  assert.deepEqual(parse('#/playbook/inferno+nuke/ct').maps, ['inferno']);
  assert.deepEqual(parse('#/playbook/nuke+inferno').maps, ['nuke']);
  assert.deepEqual(parse('#/instas/mirage+dust2/tr').maps, ['mirage']);
  assert.deepEqual(parse('#/companion/ancient+nuke/ct').maps, ['ancient']);
  assert.deepEqual(parse('#/posicoes/cache+inferno/ct').maps, ['cache']);
  const it = parse('#/posicoes/cache+inferno/ct/b-anchor');
  assert.equal(it.id, 'posicaoitem');
  assert.deepEqual(it.maps, ['cache']);
  assert.equal(it.roleId, 'b-anchor');
});

test('parseHash: calls continua multi-mapa (escondida, mas a rota direta mantém-se)', () => {
  assert.deepEqual(parse('#/calls/inferno+nuke/ct').maps, ['inferno', 'nuke']);
});

test('parseHash: mapa inválido nunca chega a maps (lista fechada), em qualquer área', () => {
  assert.deepEqual(parse('#/companion/de_dust2/ct').maps, []);
  assert.deepEqual(parse('#/companion/de_dust2/ct').sides, ['CT']);
  assert.deepEqual(parse('#/calls/inferno+xpto').maps, []);
  assert.deepEqual(parse('#/posicoes/xpto/ct').maps, []);
  assert.deepEqual(parse('#/playbook/INFERNO').maps, ['inferno']); // maiúsculas normalizam para o id
  // Em instas/playbook um segmento que não é mapa nem lado é o id do item (nunca um mapa).
  const r = parse('#/playbook/xpto');
  assert.equal(r.id, 'playbookitem');
  assert.deepEqual(r.maps, []);
});

// ---------- howto: lista de um só mapa e um só lado (#/howto[/<mapa>[/<lado>]]) ----------

test('parseHash: #/howto sem segmentos, com mapa, e com mapa+lado em qualquer ordem', () => {
  assert.deepEqual([parse('#/howto').id, parse('#/howto').maps, parse('#/howto').sides], ['howto', [], []]);
  const r = parse('#/howto/mirage/ct');
  assert.equal(r.id, 'howto');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, ['CT']);
  assert.deepEqual(parse('#/howto/tr/dust2').maps, ['dust2']);
  assert.deepEqual(parse('#/howto/tr/dust2').sides, ['TR']);
});

test('parseHash: howto é de um só mapa e ignora segmentos que não são mapa nem lado', () => {
  assert.deepEqual(parse('#/howto/inferno+mirage').maps, ['inferno']);
  const r = parse('#/howto/mirage/xpto');
  assert.equal(r.id, 'howto');
  assert.deepEqual(r.maps, ['mirage']);
  assert.deepEqual(r.sides, []);
});

test('buildPath: howto e round-trip com parseHash', () => {
  assert.equal(buildPath('howto'), '#/howto');
  assert.equal(buildPath('howto', { map: 'mirage' }), '#/howto/mirage');
  const h = buildPath('howto', { map: 'dust2', side: 'TR' });
  assert.equal(h, '#/howto/dust2/tr');
  const r = parse(h);
  assert.deepEqual([r.id, r.maps, r.sides], ['howto', ['dust2'], ['TR']]);
});

// Revisão do sol (2026-10-04): o nome da área tem de acabar em "/", "?" ou no fim do hash.
test('parseHash: um prefixo válido seguido de lixo não é a área; cai na home', () => {
  assert.equal(parse('#/howto-bogus').id, 'home');
  assert.equal(parse('#/howto123').id, 'home');
  assert.equal(parse('#/playbookx').id, 'home');
  assert.equal(parse('#/howto').id, 'howto');
  assert.equal(parse('#/howto?entrada=mapa').id, 'howto');
  assert.equal(parse('#/howto/mirage/ct').id, 'howto');
});

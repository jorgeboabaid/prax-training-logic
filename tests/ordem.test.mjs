// Testes de js/ordem.js (ordem lógica partilhada Modo jogo/Treino 2026-09-18): chave
// composta lado -> categoria -> ronda -> site -> participação -> momento -> nome; nulos sempre no fim
// do grupo; sort estável (empates preservam a ordem de entrada); mistura TR/CT. REDESENHO 2026-09-28:
// participação só solo|duo (trio saiu) e `ignorarRonda` (a secção do Modo jogo já é a ronda). Correr:
// node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chaveOrdem, ordemLogica, tiposDeCall } from '../js/ordem.js';

function call(id, extra = {}) {
  return { id, name: 'Call ' + id, side: 'CT', alvo: null, tipos: [], ...extra };
}
function play(id, extra = {}) {
  return { id, nome: 'Play ' + id, side: 'CT', area: null, participacao: null, tipo: null, rondas: [], ...extra };
}
function insta(id, extra = {}) {
  return { id, nome: 'Insta ' + id, side: 'CT', site: null, ...extra };
}

// ---------- chaveOrdem: nulos sempre no fim do grupo ----------

test('chaveOrdem: call sem tipos cai em "outras" (5), não em Infinity', () => {
  const [, , ronda] = chaveOrdem(call('a'), { kind: 'call' });
  assert.equal(ronda, 5);
});

test('chaveOrdem: play sem rondas cai no FIM do grupo (Infinity), diferente de "outras"', () => {
  const [, , ronda] = chaveOrdem(play('a'), { kind: 'play' });
  assert.equal(ronda, Infinity);
});

test('chaveOrdem: play com rondas[0] reconhecida usa o bucket certo', () => {
  const [, , ronda] = chaveOrdem(play('a', { rondas: ['eco'] }), { kind: 'play' });
  assert.equal(ronda, 3);
});

test('chaveOrdem: site desconhecido/ausente cai em Geral (3), nunca inventa A/B/Mid', () => {
  assert.equal(chaveOrdem(call('a', { alvo: null }), { kind: 'call' })[3], 3);
  assert.equal(chaveOrdem(call('a', { alvo: 'Apps' }), { kind: 'call' })[3], 3);
  assert.equal(chaveOrdem(call('a', { alvo: 'A' }), { kind: 'call' })[3], 0);
  assert.equal(chaveOrdem(play('a', { area: 'B' }), { kind: 'play' })[3], 1);
  assert.equal(chaveOrdem(insta('a', { site: 'Mid' }), { kind: 'insta' })[3], 2);
});

test('chaveOrdem: site só se aplica a call/play/insta; spot/howto/nota ficam sempre em Geral (3)', () => {
  assert.equal(chaveOrdem({ id: 's1' }, { kind: 'spot' })[3], 3);
  assert.equal(chaveOrdem({ id: 'h1' }, { kind: 'howto' })[3], 3);
  assert.equal(chaveOrdem({ id: 'n1' }, { kind: 'nota' })[3], 3);
});

test('chaveOrdem: participação e momento só existem para plays; outros kinds ficam sempre no fim (Infinity)', () => {
  const kCall = chaveOrdem(call('a'), { kind: 'call' });
  assert.equal(kCall[4], Infinity);
  assert.equal(kCall[5], Infinity);
  const kPlaySolo = chaveOrdem(play('a', { participacao: 'solo' }), { kind: 'play' });
  assert.equal(kPlaySolo[4], 0);
  const kPlayDuo = chaveOrdem(play('a', { participacao: 'duo' }), { kind: 'play' });
  assert.equal(kPlayDuo[4], 1);
});

test('chaveOrdem: participação sem "trio" (REDESENHO 2026-09-28): valor antigo ou desconhecido cai no fim, atrás de duo', () => {
  const trio = chaveOrdem(play('a', { participacao: 'trio' }), { kind: 'play' })[4];
  assert.equal(trio, Infinity);
  assert.ok(chaveOrdem(play('a', { participacao: 'duo' }), { kind: 'play' })[4] < trio);
  assert.equal(chaveOrdem(play('a', { participacao: null }), { kind: 'play' })[4], Infinity);
});

test('chaveOrdem: ignorarRonda neutraliza só a 3.ª posição (ronda = 0); o resto da chave fica igual', () => {
  const c = call('a', { alvo: 'B', tipos: ['eco'] });
  const normal = chaveOrdem(c, { kind: 'call' });
  const neutra = chaveOrdem(c, { kind: 'call', ignorarRonda: true });
  assert.equal(normal[2], 3);
  assert.equal(neutra[2], 0);
  assert.deepEqual(neutra.filter((_, i) => i !== 2), normal.filter((_, i) => i !== 2));
  assert.equal(chaveOrdem(play('p'), { kind: 'play', ignorarRonda: true })[2], 0);
});

test('chaveOrdem: momento reconhece só opening/mid/late; "rush" e null caem no mesmo fim de grupo', () => {
  assert.equal(chaveOrdem(play('a', { tipo: 'opening' }), { kind: 'play' })[5], 0);
  assert.equal(chaveOrdem(play('a', { tipo: 'mid' }), { kind: 'play' })[5], 1);
  assert.equal(chaveOrdem(play('a', { tipo: 'late' }), { kind: 'play' })[5], 2);
  assert.equal(chaveOrdem(play('a', { tipo: 'rush' }), { kind: 'play' })[5], Infinity);
  assert.equal(chaveOrdem(play('a', { tipo: null }), { kind: 'play' })[5], Infinity);
});

test('chaveOrdem: categoria segue insta/call/play/spot/howto/nota, nesta ordem', () => {
  assert.equal(chaveOrdem({}, { kind: 'insta' })[1], 0);
  assert.equal(chaveOrdem({}, { kind: 'call' })[1], 1);
  assert.equal(chaveOrdem({}, { kind: 'play' })[1], 2);
  assert.equal(chaveOrdem({}, { kind: 'spot' })[1], 3);
  assert.equal(chaveOrdem({}, { kind: 'howto' })[1], 4);
  assert.equal(chaveOrdem({}, { kind: 'nota' })[1], 5);
});

test('chaveOrdem: lado TR antes de CT; lado desconhecido cai depois dos dois', () => {
  assert.ok(chaveOrdem({ side: 'TR' }, { kind: 'call' })[0] < chaveOrdem({ side: 'CT' }, { kind: 'call' })[0]);
  assert.ok(chaveOrdem({ side: 'CT' }, { kind: 'call' })[0] < chaveOrdem({ side: null }, { kind: 'call' })[0]);
});

// ---------- ordemLogica: mistura TR/CT, empates estáveis ----------

test('ordemLogica: TR sempre antes de CT, categoria insta antes de call antes de play', () => {
  const itens = [
    { kind: 'play', item: play('p1', { side: 'CT' }) },
    { kind: 'call', item: call('c1', { side: 'TR' }) },
    { kind: 'insta', item: insta('i1', { side: 'CT' }) },
    { kind: 'call', item: call('c2', { side: 'CT' }) },
  ];
  const out = ordemLogica(itens).map((x) => x.item.id);
  assert.deepEqual(out, ['c1', 'i1', 'c2', 'p1']);
});

test('ordemLogica: dentro de calls do mesmo grupo, ordena por site A -> B -> Mid -> Geral', () => {
  const itens = [
    { kind: 'call', item: call('mid', { alvo: 'Mid' }) },
    { kind: 'call', item: call('a', { alvo: 'A' }) },
    { kind: 'call', item: call('geral', { alvo: null }) },
    { kind: 'call', item: call('b', { alvo: 'B' }) },
  ];
  assert.deepEqual(ordemLogica(itens).map((x) => x.item.id), ['a', 'b', 'mid', 'geral']);
});

test('ordemLogica: plays do mesmo site ordenam solo -> duo (participação desconhecida no fim)', () => {
  const itens = [
    { kind: 'play', item: play('velha', { area: 'A', participacao: 'trio' }) },
    { kind: 'play', item: play('duo1', { area: 'A', participacao: 'duo' }) },
    { kind: 'play', item: play('solo1', { area: 'A', participacao: 'solo' }) },
  ];
  assert.deepEqual(ordemLogica(itens).map((x) => x.item.id), ['solo1', 'duo1', 'velha']);
});

test('ordemLogica: sem ignorarRonda, uma call pistol+force fura a fila do grupo force; com ignorarRonda ordena só por site', () => {
  // Cenário do Modo jogo: a mesma call vive em vários grupos de ronda. No grupo "force" a call
  // pistol+force (ronda 0 na chave) passava à frente da call B só de force, apesar do site.
  const itens = [
    { kind: 'call', item: call('so-force-a', { alvo: 'A', tipos: ['force'] }) },
    { kind: 'call', item: call('pistol-force-b', { alvo: 'B', tipos: ['pistol', 'force'] }) },
  ];
  assert.deepEqual(ordemLogica(itens).map((x) => x.item.id), ['pistol-force-b', 'so-force-a']);
  assert.deepEqual(ordemLogica(itens, { ignorarRonda: true }).map((x) => x.item.id), ['so-force-a', 'pistol-force-b']);
});

test('ordemLogica: sort ESTÁVEL, empate total preserva a ordem de entrada', () => {
  const itens = [
    { kind: 'call', item: call('primeiro') },
    { kind: 'call', item: call('segundo') },
    { kind: 'call', item: call('terceiro') },
  ];
  // Mesmo side/categoria/ronda/site/nome-vazio (todos "Call X" únicos, mas para testar empate real uso nomes iguais)
  const empatados = itens.map((it) => ({ kind: it.kind, item: { ...it.item, name: 'Mesmo nome' } }));
  assert.deepEqual(ordemLogica(empatados).map((x) => x.item.id), ['primeiro', 'segundo', 'terceiro']);
});

test('ordemLogica: array vazio/inválido nunca rebenta', () => {
  assert.deepEqual(ordemLogica([]), []);
  assert.deepEqual(ordemLogica(null), []);
  assert.deepEqual(ordemLogica(undefined), []);
});

test('ordemLogica: nome é o último desempate (alfabético pt-BR)', () => {
  const itens = [
    { kind: 'insta', item: insta('z', { nome: 'Zebra' }) },
    { kind: 'insta', item: insta('a', { nome: 'Abelha' }) },
  ];
  assert.deepEqual(ordemLogica(itens).map((x) => x.item.id), ['a', 'z']);
});

test('tiposDeCall: usa tipos[] quando existe; call legada só com ronda converte full para armado', () => {
  assert.deepEqual(tiposDeCall({ tipos: ['pistol', 'force'] }), ['pistol', 'force']);
  assert.deepEqual(tiposDeCall({ ronda: 'full' }), ['armado']);
  assert.deepEqual(tiposDeCall({ ronda: 'pistol', tipos: [] }), ['pistol']);
  assert.deepEqual(tiposDeCall({}), []);
});

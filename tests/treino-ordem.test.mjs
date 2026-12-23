// Testes puros da ordem do modo focado do Treino (REDESENHO 2026-09-28, R11): js/ordem-treino.js.
// Hierarquia: lado inicial → insta smokes do lado → posição a posição (ordem de posicoes-mapa.json) →
// dentro da posição utils → spots → plays (solo antes de duo, depois nome) → "Geral" no fim do lado →
// o outro lado igual. Correr: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ordemTreino, secoesTreino, outroLado } from '../js/ordem-treino.js';

const POS = {
  CT: [{ id: 'a-anchor', nome: 'A Anchor', site: 'A' }, { id: 'mid', nome: 'Mid', site: 'Mid' }, { id: 'b-cave', nome: 'B Cave', site: 'B' }, { id: 'b-ramp', nome: 'B Ramp', site: 'B' }],
  TR: [{ id: 'a-site', nome: 'A Site', site: 'A' }, { id: 'mid', nome: 'Mid', site: 'Mid' }, { id: 'cave', nome: 'Cave', site: 'B' }, { id: 'ramp', nome: 'Ramp', site: 'B' }],
};

function it(id, kind, side, posicaoId, extra = {}) {
  return { id, kind, side, posicaoId, map: 'ancient', nome: extra.nome || id, participacaoOrigem: kind === 'play' ? 'solo' : 'solo', ...extra };
}
const ids = (xs) => xs.map((x) => x.id);

test('hierarquia completa: CT (instas, posições, geral) e depois TR', () => {
  const itens = [
    it('tr-play-ramp', 'play', 'TR', 'ramp'),
    it('ct-play-bramp-duo', 'play', 'CT', 'b-ramp', { participacaoOrigem: 'duo', nome: 'A duo' }),
    it('ct-play-bramp-solo', 'play', 'CT', 'b-ramp', { nome: 'Z solo' }),
    it('ct-util-bramp', 'util', 'CT', 'b-ramp'),
    it('ct-spot-bramp', 'spot', 'CT', 'b-ramp'),
    it('ct-insta-bcave', 'insta', 'CT', 'b-cave'),
    it('ct-insta-mid', 'insta', 'CT', 'mid'),
    it('ct-play-aanchor', 'play', 'CT', 'a-anchor'),
    it('ct-play-semposicao', 'play', 'CT', null),
    it('tr-insta-mid', 'insta', 'TR', 'mid'),
    it('tr-play-asite', 'play', 'TR', 'a-site'),
  ];
  assert.deepEqual(ids(ordemTreino(itens, { ladoInicial: 'CT', posicoes: POS })), [
    'ct-insta-mid', 'ct-insta-bcave',                // insta smokes do CT, pela ordem das posições
    'ct-play-aanchor',                                // A Anchor
    'ct-util-bramp', 'ct-spot-bramp', 'ct-play-bramp-solo', 'ct-play-bramp-duo', // B Ramp: util → spot → solo → duo
    'ct-play-semposicao',                             // Geral no fim do CT
    'tr-insta-mid', 'tr-play-asite', 'tr-play-ramp',  // TR
  ]);
});

test('ladoInicial TR: TR inteiro primeiro, depois CT', () => {
  const itens = [it('c1', 'play', 'CT', 'mid'), it('t1', 'play', 'TR', 'mid'), it('ci', 'insta', 'CT', 'mid'), it('ti', 'insta', 'TR', 'mid')];
  assert.deepEqual(ids(ordemTreino(itens, { ladoInicial: 'TR', posicoes: POS })), ['ti', 't1', 'ci', 'c1']);
});

test('ladoInicial inválido ou ausente cai para CT', () => {
  const itens = [it('t1', 'play', 'TR', 'mid'), it('c1', 'play', 'CT', 'mid')];
  assert.deepEqual(ids(ordemTreino(itens, { ladoInicial: 'XX', posicoes: POS })), ['c1', 't1']);
  assert.deepEqual(ids(ordemTreino(itens)), ['c1', 't1']);
  assert.equal(outroLado('CT'), 'TR');
  assert.equal(outroLado('TR'), 'CT');
});

test('nunca intercala posições: A e B ficam cada uma no seu bloco, mesmo com nomes cruzados', () => {
  const itens = [
    it('b1', 'play', 'CT', 'b-cave', { nome: 'Aaa' }),
    it('a1', 'play', 'CT', 'a-anchor', { nome: 'Zzz' }),
    it('b2', 'util', 'CT', 'b-cave', { nome: 'Mmm' }),
    it('a2', 'util', 'CT', 'a-anchor', { nome: 'Bbb' }),
  ];
  const secoes = secoesTreino(itens, { posicoes: POS });
  assert.deepEqual(secoes.map((s) => s.id), ['CT:pos:a-anchor', 'CT:pos:b-cave']);
  assert.deepEqual(secoes.map((s) => s.site), ['A', 'B']);
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS })), ['a2', 'a1', 'b2', 'b1']);
});

test('secções vazias não aparecem; nomes e tipos das secções', () => {
  const itens = [it('i', 'insta', 'CT', 'mid'), it('g', 'util', 'CT', 'inexistente'), it('m', 'play', 'CT', 'mid')];
  const secoes = secoesTreino(itens, { posicoes: POS });
  assert.deepEqual(secoes.map((s) => [s.id, s.tipo, s.nome]), [
    ['CT:insta', 'insta', 'Insta smokes'],
    ['CT:pos:mid', 'posicao', 'Mid'],
    ['CT:geral', 'geral', 'Geral'],
  ]);
});

test('posições vazias ou nulas: tudo o que não é insta cai em Geral, por kind/participação/nome', () => {
  const itens = [it('p-duo', 'play', 'CT', 'mid', { participacaoOrigem: 'duo' }), it('p-solo', 'play', 'CT', 'mid'), it('u', 'util', 'CT', 'mid'), it('i', 'insta', 'CT', 'mid')];
  for (const posicoes of [null, {}, { CT: [], TR: [] }, { CT: 'lixo' }]) {
    assert.deepEqual(ids(ordemTreino(itens, { posicoes })), ['i', 'u', 'p-solo', 'p-duo'], JSON.stringify(posicoes));
  }
});

test('nulos e lixo: itens nulos, sem lado ou de outro mapa são rejeitados; entrada não array = []', () => {
  assert.deepEqual(ordemTreino(null), []);
  assert.deepEqual(ordemTreino(undefined, { posicoes: POS }), []);
  assert.deepEqual(ordemTreino('x'), []);
  const itens = [null, undefined, 3, it('sem-lado', 'play', null, 'mid'), it('lado-x', 'play', 'T', 'mid'), it('ok', 'play', 'CT', 'mid'), it('outro', 'play', 'CT', 'mid', { map: 'inferno' })];
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS })), ['ok', 'outro']);
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS, map: 'ancient' })), ['ok']);
});

test('posições duplicadas ou sem id na lista do mapa não criam secções extra', () => {
  const pos = { CT: [{ id: 'mid', nome: 'Mid' }, null, { nome: 'sem id' }, { id: 'mid', nome: 'Mid de novo' }], TR: [] };
  const secoes = secoesTreino([it('m', 'play', 'CT', 'mid')], { posicoes: pos });
  assert.deepEqual(secoes.map((s) => [s.id, s.nome]), [['CT:pos:mid', 'Mid']]);
});

test('participação: solo antes de duo antes de sem participação; kind desconhecido no fim da posição', () => {
  const itens = [
    it('call', 'call', 'CT', 'mid'),
    it('sem', 'play', 'CT', 'mid', { participacaoOrigem: null, participacao: null }),
    it('duo', 'play', 'CT', 'mid', { participacaoOrigem: 'duo' }),
    it('2plus', 'play', 'CT', 'mid', { participacaoOrigem: undefined, participacao: '2plus', nome: 'zz' }),
    it('solo', 'play', 'CT', 'mid'),
  ];
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS })), ['solo', 'duo', '2plus', 'sem', 'call']);
});

test('estável: empates totais mantêm a ordem de entrada; não muta a entrada', () => {
  const itens = [it('x1', 'play', 'CT', 'mid', { nome: 'Igual' }), it('x2', 'play', 'CT', 'mid', { nome: 'Igual' }), it('x3', 'play', 'CT', 'mid', { nome: 'Igual' })];
  const copia = [...itens];
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS })), ['x1', 'x2', 'x3']);
  assert.deepEqual(ids(ordemTreino([...itens].reverse(), { posicoes: POS })), ['x3', 'x2', 'x1']);
  assert.deepEqual(itens, copia);
});

test('nome ordena em pt-BR (acentos) dentro do mesmo kind e participação', () => {
  const itens = [it('b', 'util', 'CT', 'mid', { nome: 'Ângulo' }), it('a', 'util', 'CT', 'mid', { nome: 'Beco' }), it('c', 'util', 'CT', 'mid', { nome: 'azul' })];
  assert.deepEqual(ids(ordemTreino(itens, { posicoes: POS })), ['b', 'c', 'a']);
});

test('insta smokes: uma só secção por lado, ordenadas pela posição e depois nome; insta sem posição no fim', () => {
  const itens = [it('i-sem', 'insta', 'CT', null, { nome: 'A' }), it('i-b', 'insta', 'CT', 'b-cave', { nome: 'A' }), it('i-a2', 'insta', 'CT', 'a-anchor', { nome: 'Z' }), it('i-a1', 'insta', 'CT', 'a-anchor', { nome: 'B' })];
  const secoes = secoesTreino(itens, { posicoes: POS });
  assert.equal(secoes.length, 1);
  assert.deepEqual(ids(secoes[0].itens), ['i-a1', 'i-a2', 'i-b', 'i-sem']);
});

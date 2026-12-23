// Testes das funções puras de markup de js/filtros.js (gaveta de filtros, REDESENHO 2026-09-28).
// Correr: node --test tests/*.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { botaoFiltrosHTML, gavetaHTML, chipsAtivosHTML, contarSelecionados } from '../js/filtros.js';

const grupos = () => [
  { id: 'lado', rotulo: 'Lado', opcoes: [{ valor: 'CT', rotulo: 'CT' }, { valor: 'TR', rotulo: 'TR' }], selecionados: ['TR'] },
  { id: 'posicao', rotulo: 'Posição', opcoes: [{ valor: 'a-site', rotulo: 'A Site' }, { valor: 'mid', rotulo: 'Mid <b>' }], selecionados: ['mid', 'a-site', 'mid', 'de-outro-mapa'] },
  { id: 'granada', rotulo: 'Granada', opcoes: [{ valor: 'he', rotulo: 'HE' }], selecionados: [] },
];

test('contarSelecionados: só selecionados que existem nas opções, sem repetidos', () => {
  assert.equal(contarSelecionados(grupos()), 3);
  assert.equal(contarSelecionados([]), 0);
  assert.equal(contarSelecionados(null), 0);
  assert.equal(contarSelecionados([{ id: 'x', rotulo: 'X' }]), 0);
});

test('botaoFiltrosHTML: 3 listras, abre a gaveta, rótulo acessível com a contagem', () => {
  const b0 = botaoFiltrosHTML(0);
  assert.match(b0, /data-filtros-abrir/);
  assert.match(b0, /aria-controls="pbg-gaveta"/);
  assert.match(b0, /aria-haspopup="dialog"/);
  assert.match(b0, /aria-label="Filtros"/);
  assert.doesNotMatch(b0, /pbg-filtros-count/);
  assert.match(botaoFiltrosHTML(1), /aria-label="Filtros \(1 ativo\)"/);
  const b3 = botaoFiltrosHTML(3);
  assert.match(b3, /aria-label="Filtros \(3 ativos\)"/);
  assert.match(b3, /<span class="pbg-filtros-count" aria-hidden="true">3<\/span>/);
  assert.doesNotMatch(botaoFiltrosHTML(-2), /pbg-filtros-count/);
  assert.doesNotMatch(botaoFiltrosHTML('3<x>'), /<x>/);
});

test('gavetaHTML: dialog modal rotulado, um dropdown por grupo, resumo com contagem, Limpar no fim', () => {
  const h = gavetaHTML({ titulo: 'Filtros', grupos: grupos() });
  assert.match(h, /^<dialog id="pbg-gaveta" class="flt-gaveta" aria-labelledby="pbg-gaveta-titulo">/);
  assert.equal((h.match(/<details data-filtro-grupo=/g) || []).length, 3);
  assert.match(h, /<span class="flt-campo-resumo">1 selecionado<\/span>/);
  assert.match(h, /<span class="flt-campo-resumo">2 selecionados<\/span>/);
  assert.match(h, /<span class="flt-campo-resumo">Todos<\/span>/);
  assert.match(h, /data-filtro-toggle="lado" data-valor="TR" aria-pressed="true"/);
  assert.match(h, /data-filtro-toggle="lado" data-valor="CT" aria-pressed="false"/);
  assert.ok(h.indexOf('data-filtros-limpar') > h.lastIndexOf('flt-grupo'));
  assert.doesNotMatch(h, /data-filtros-limpar disabled/);
  assert.match(gavetaHTML({ grupos: [grupos()[2]] }), /data-filtros-limpar disabled/);
});

test('gavetaHTML: sem pills dentro da gaveta (sem salto de layout); os chips da página continuam', () => {
  const h = gavetaHTML({ grupos: grupos() });
  assert.doesNotMatch(h, /data-filtro-remover|flt-pills/);
  const c = chipsAtivosHTML(grupos());
  const pills = [...c.matchAll(/data-filtro-remover="([^"]+)" data-valor="([^"]+)"/g)].map((m) => m[1] + ':' + m[2]);
  assert.deepEqual(pills, ['lado:TR', 'posicao:a-site', 'posicao:mid']);
  assert.doesNotMatch(c, /de-outro-mapa/);
});

test('gavetaHTML: `ver` põe no rodapé um botão que fecha e diz quantos resultados ficam', () => {
  const h = gavetaHTML({ grupos: grupos(), ver: 'Ver 12 plays' });
  assert.match(h, /<button type="button" class="v-btn v-primary flt-ver" data-filtros-fechar>Ver 12 plays<\/button><\/div><\/div><\/dialog>$/);
  assert.doesNotMatch(gavetaHTML({ grupos: grupos() }), /flt-ver/);
  assert.match(gavetaHTML({ ver: '<b>' }), /&lt;b&gt;/);
});

test('gavetaHTML/chipsAtivosHTML: todo o texto é escapado (título, rótulos, valores)', () => {
  const g = [{ id: 'g"x', rotulo: '<img src=x onerror=alert(1)>', opcoes: [{ valor: 'v"><script>', rotulo: 'a & b' }], selecionados: ['v"><script>'] }];
  const h = gavetaHTML({ titulo: '<i>Filtros</i>', grupos: g }) + chipsAtivosHTML(g);
  assert.doesNotMatch(h, /<script>|<img|<i>/);
  assert.match(h, /&lt;i&gt;Filtros&lt;\/i&gt;/);
  assert.match(h, /a &amp; b/);
  assert.match(h, /data-filtro-toggle="g&quot;x" data-valor="v&quot;&gt;&lt;script&gt;"/);
  assert.match(gavetaHTML({ grupos: grupos() }), /Mid &lt;b&gt;/);
});

test('chipsAtivosHTML: vazio sem selecionados; senão pills + Limpar filtros', () => {
  assert.equal(chipsAtivosHTML([]), '');
  assert.equal(chipsAtivosHTML([grupos()[2]]), '');
  const h = chipsAtivosHTML(grupos());
  assert.match(h, /^<div class="flt-ativos" role="group" aria-label="Filtros ativos">/);
  assert.equal((h.match(/class="flt-pill"/g) || []).length, 3);
  assert.match(h, /data-filtros-limpar>Limpar filtros<\/button>/);
});

test('gavetaHTML: grupo sem opções diz que não há opções, sem rebentar', () => {
  const h = gavetaHTML({ grupos: [{ id: 'posicao', rotulo: 'Posição', opcoes: [], selecionados: ['x'] }] });
  assert.match(h, /Sem opções para este mapa\./);
  assert.match(h, /data-filtros-limpar disabled/);
  assert.match(gavetaHTML(), /<div class="flt-grupos"><\/div>/);
});

test('grupo fixo (escolha única obrigatória) não conta nem gera pill removível', () => {
  const grupos = [
    { id: 'lado', rotulo: 'Lado', fixo: true, opcoes: [{ valor: 'CT', rotulo: 'CT' }], selecionados: ['CT'] },
    { id: 'tipo', rotulo: 'Tipo', opcoes: [{ valor: 'insta', rotulo: 'Insta' }], selecionados: ['insta'] },
  ];
  assert.equal(contarSelecionados(grupos), 1);
  const html = chipsAtivosHTML(grupos);
  assert.ok(!html.includes('data-filtro-remover="lado"'));
  assert.ok(html.includes('data-filtro-remover="tipo"'));
});

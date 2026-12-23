// mapas-ids.js: lista fechada dos ids de mapa (os 8 de data/catalog.json "maps", na mesma ordem).
// DECISÃO (REDESENHO 2026-09-28, contrato F1): módulo SEM dependências, para store.js, route.js e as
//   áreas validarem mapas contra a mesma lista sem ciclos de import (store não pode importar route/ui).
//   Mapa novo no catálogo = acrescentar aqui também (tests/store-migracao.test.mjs confere o catálogo).

export const MAP_IDS = ['inferno', 'nuke', 'ancient', 'mirage', 'dust2', 'anubis', 'overpass', 'cache'];

// MAPAS EM CONSTRUÇÃO (2026-11-28): mapas com menos de CONTEUDO_MINIMO itens
//   (instas de data/instas.json + plays de data/playbook.json) levam o selo "Em construção" nos seletores
//   de mapa. Lista escrita à mão para não obrigar os seletores a carregar os dados; tests/mapas-em-construcao
//   confere-a contra os dados e falha quando um mapa passa a linha (para atualizar aqui).
export const CONTEUDO_MINIMO = 10;
export const MAPAS_EM_CONSTRUCAO = ['nuke', 'dust2', 'overpass', 'cache'];
export const SELO_EM_CONSTRUCAO = '<span class="mapa-em-construcao">Em construção</span>';
export const emConstrucao = (id) => MAPAS_EM_CONSTRUCAO.includes(id);

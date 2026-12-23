// ordem-treino.js: ordem do modo focado do Treino (REDESENHO 2026-09-28, R11). Dono: F4. Pura: sem DOM,
//   sem store, sem fetch. A MESMA função monta as secções do wizard (todos os itens do mapa) e a ordem da
//   sessão (só os itens da playlist), por isso o que se vê ao escolher é a ordem em que vai treinar.
//
// Hierarquia : 1. LADO (ladoInicial primeiro, CT por defeito; depois o outro);
//   2. Insta smokes do lado; 3. posição a posição, na ordem de data/posicoes-mapa.json, uma de cada vez;
//   dentro da posição: utilitárias → posições (spots) → plays (solo antes de duo, depois nome).
//
// DECISÃO: cada posição tem um só site (A/B/Mid) e é um grupo contíguo, por isso plays do bombsite A e
//   do B nunca se intercalam; a ordem ENTRE posições é a da lista de posições (não se reordena por site).
// DECISÃO: as insta smokes (kind 'insta') formam UMA secção por lado, qualquer que seja a posição delas;
//   lá dentro seguem a ordem das posições (A e B continuam separados) e depois o nome.
// DECISÃO: item sem posição conhecida no lado (posicaoId null ou fora da lista do lado) cai numa secção
//   "Geral" no fim do lado, com a mesma ordem interna; nunca desaparece.
// DECISÃO: item nulo, sem lado CT/TR, ou de outro mapa (quando `map` é dado) é rejeitado: não tem lugar
//   na hierarquia, e como o wizard usa esta mesma função nunca é oferecido para escolher.
// DECISÃO: ordenação estável (Array.prototype.sort é estável): empates mantêm a ordem de entrada.

export const LADOS = ['CT', 'TR'];

const RANK_KIND = { util: 0, spot: 1, play: 2 }; // kind desconhecido vai para o fim da posição (3)
const RANK_PART = { solo: 0, duo: 1, '2plus': 1 }; // sem participação vai depois de duo (2)

export function outroLado(lado) {
  return lado === 'TR' ? 'CT' : 'TR';
}

function nomeDe(it) {
  return String(it.nome ?? it.name ?? '');
}

function rankKind(it) {
  return RANK_KIND[it.kind] ?? 3;
}

function rankPart(it) {
  const p = it.participacaoOrigem ?? it.participacao;
  return RANK_PART[p] ?? 2;
}

function ordenar(lista, chaves) {
  return [...lista].sort((a, b) => {
    for (const k of chaves) {
      const x = k(a), y = k(b);
      if (typeof x === 'string' || typeof y === 'string') {
        const c = String(x).localeCompare(String(y), 'pt-BR');
        if (c) return c;
      } else if (x !== y) return x < y ? -1 : 1;
    }
    return 0;
  });
}

// Secções pela ordem de treino: [{ id, lado, tipo:'insta'|'posicao'|'geral', posicaoId, nome, site, itens }].
// Secções vazias não aparecem. `posicoes` = entrada do mapa em data/posicoes-mapa.json ({CT:[...],TR:[...]}).
export function secoesTreino(itens, { ladoInicial = 'CT', posicoes = null, map = null } = {}) {
  const inicio = LADOS.includes(ladoInicial) ? ladoInicial : 'CT';
  const validos = (Array.isArray(itens) ? itens : []).filter((it) =>
    it && typeof it === 'object' && LADOS.includes(it.side) && (!map || it.map === map));
  const secoes = [];
  for (const lado of [inicio, outroLado(inicio)]) {
    const doLado = validos.filter((it) => it.side === lado);
    const pos = [];
    const idx = new Map();
    for (const p of (posicoes && Array.isArray(posicoes[lado]) ? posicoes[lado] : [])) {
      if (!p || typeof p.id !== 'string' || !p.id || idx.has(p.id)) continue;
      idx.set(p.id, pos.length);
      pos.push(p);
    }
    const posIdx = (it) => (idx.has(it.posicaoId) ? idx.get(it.posicaoId) : pos.length);
    const interna = [rankKind, rankPart, nomeDe];

    const instas = doLado.filter((it) => it.kind === 'insta');
    if (instas.length) {
      secoes.push({ id: `${lado}:insta`, lado, tipo: 'insta', posicaoId: null, nome: 'Insta smokes', site: null, itens: ordenar(instas, [posIdx, nomeDe]) });
    }
    const resto = doLado.filter((it) => it.kind !== 'insta');
    for (const p of pos) {
      const daPos = resto.filter((it) => it.posicaoId === p.id);
      if (daPos.length) {
        secoes.push({ id: `${lado}:pos:${p.id}`, lado, tipo: 'posicao', posicaoId: p.id, nome: String(p.nome || p.id), site: p.site || null, itens: ordenar(daPos, interna) });
      }
    }
    const geral = resto.filter((it) => !idx.has(it.posicaoId));
    if (geral.length) {
      secoes.push({ id: `${lado}:geral`, lado, tipo: 'geral', posicaoId: null, nome: 'Geral', site: null, itens: ordenar(geral, interna) });
    }
  }
  return secoes;
}

// Lista plana pela ordem de treino (a sessão copia os ids por esta ordem).
export function ordemTreino(itens, opts = {}) {
  return secoesTreino(itens, opts).flatMap((s) => s.itens);
}

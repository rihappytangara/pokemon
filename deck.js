/* Construtor de deck com a base de cartas TCGdex (https://tcgdex.dev).
 * Expõe window.Deck com: iniciar(elementos), texto(), validar(), limpar().
 * Regras verificadas: 60 cartas, no máximo 4 cópias com o mesmo nome
 * (Energia básica liberada: "Basic ... Energy" / "Energia ... Básica") e pelo menos 1 Pokémon Básico.
 */
(function () {
  const API = 'https://api.tcgdex.net/v2';
  const CHAVE_DECK = 'rh-deck-v1';
  const CHAVE_SIGLAS = 'rh-siglas-v1';
  // Ordem das séries, da mais nova para a mais antiga (para mostrar primeiro as cartas recentes).
  const SERIES = ['me', 'sv', 'swsh', 'sm', 'xy', 'bw', 'hgss', 'pl', 'dp', 'ex', 'ecard', 'neo', 'gym', 'base'];

  let deck = [];           // [{id, nome, nomeEn, cat, basico, energiaBasica, sigla, numero, img, qtd}]
  let el = {};
  let buscaAtual = 0;
  const siglas = carregar_(CHAVE_SIGLAS, {});
  const nomesPt = {};      // id -> nome em português (quando veio da busca em pt)
  let aoMudar = function () {};

  function carregar_(chave, padrao) {
    try { const v = JSON.parse(localStorage.getItem(chave)); return v == null ? padrao : v; } catch (e) { return padrao; }
  }
  function guardar_(chave, valor) {
    try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) { /* armazenamento indisponível */ }
  }
  function semAcento_(s) {
    return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  }
  function imagem_(base, qualidade) {
    return base ? base + '/' + (qualidade || 'low') + '.webp' : '';
  }
  async function getJson_(url) {
    const r = await fetch(url);
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  function ordemSerie_(id) {
    const prefixo = (String(id).match(/^[a-z]+/) || [''])[0];
    const i = SERIES.indexOf(prefixo);
    return i < 0 ? SERIES.length : i;
  }
  /** Energia básica pelo nome: "Basic ... Energy" ou "Energia ... Básica". Pode ter mais de 4 cópias. */
  function ehEnergiaBasica_(nome) {
    const n = semAcento_(nome);
    return (n.indexOf('basic') >= 0 && n.indexOf('energy') >= 0) ||
           (n.indexOf('energia') >= 0 && n.indexOf('basica') >= 0);
  }
  function categoria_(c) {
    const s = semAcento_(c);
    if (s.indexOf('pok') === 0) return 'pokemon';
    if (s.indexOf('train') === 0 || s.indexOf('trein') === 0) return 'trainer';
    if (s.indexOf('energ') === 0) return 'energy';
    return 'trainer';
  }

  /* ---------- Busca ---------- */
  async function buscar(termo) {
    termo = String(termo || '').trim();
    const minha = ++buscaAtual;
    el.resultados.replaceChildren();
    if (termo.length < 3) { el.statusBusca.textContent = 'Digite pelo menos 3 letras do nome da carta.'; return; }
    el.statusBusca.textContent = 'Buscando "' + termo + '"…';

    // Busca por código: "MEG 001", "MEG 1", "MEG 001/132", "PR-SV 129" ou "001/132".
    const porCodigo = await buscarPorCodigo_(termo);
    if (minha !== buscaAtual) return;
    if (porCodigo && porCodigo.length) {
      mostrarResultados_(porCodigo, porCodigo.length + ' carta(s) com esse código. Toque para adicionar ao deck.');
      return;
    }

    const q = encodeURIComponent(termo);
    const [pt, en] = await Promise.allSettled([
      getJson_(API + '/pt/cards?name=' + q),
      getJson_(API + '/en/cards?name=' + q)
    ]);
    if (minha !== buscaAtual) return;
    if (pt.status === 'rejected' && en.status === 'rejected') {
      el.statusBusca.textContent = 'Não foi possível consultar a base de cartas agora. Tente de novo ou use a opção "Colar lista pronta".';
      return;
    }
    const porId = new Map();
    (en.status === 'fulfilled' ? en.value : []).forEach(function (c) { porId.set(c.id, { id: c.id, nome: c.name, img: c.image }); });
    (pt.status === 'fulfilled' ? pt.value : []).forEach(function (c) {
      nomesPt[c.id] = c.name;
      const atual = porId.get(c.id);
      porId.set(c.id, { id: c.id, nome: c.name, img: c.image || (atual && atual.img) });
    });
    const lista = Array.from(porId.values())
      .filter(function (c) { return /^[a-z]/.test(c.id) && String(c.img || '').indexOf('/tcgp/') < 0; }) // sem TCG Pocket
      .sort(function (a, b) {
        const s = ordemSerie_(a.id) - ordemSerie_(b.id);
        if (s) return s;
        const setA = a.id.split('-')[0], setB = b.id.split('-')[0];
        if (setA !== setB) return setB.localeCompare(setA, undefined, { numeric: true });
        return a.id.localeCompare(b.id, undefined, { numeric: true });
      });

    if (!lista.length) {
      el.statusBusca.textContent = porCodigo
        ? 'Nenhuma carta encontrada com esse código. Confira a sigla e o número impressos no canto da carta (ex.: MEG 001 ou 001/132).'
        : 'Nenhuma carta encontrada. Tente o nome em inglês ou em português, ou o código da carta (ex.: MEG 001).';
      return;
    }
    mostrarResultados_(lista.slice(0, 60), lista.length > 60
      ? lista.length + ' cartas encontradas. Mostrando as 60 mais recentes — refine a busca ou use o código da carta (ex.: MEG 001).'
      : lista.length + ' carta(s) encontrada(s). Toque para adicionar ao deck.');
  }

  function mostrarResultados_(exibidas, mensagem) {
    el.resultados.replaceChildren();
    el.statusBusca.textContent = mensagem;
    exibidas.forEach(function (c) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'carta-resultado';
      b.title = 'Adicionar ' + c.nome;
      if (c.img) {
        const img = document.createElement('img');
        img.loading = 'lazy'; img.alt = c.nome; img.src = imagem_(c.img);
        b.appendChild(img);
      } else {
        const sem = document.createElement('span');
        sem.className = 'sem-imagem'; sem.textContent = c.nome;
        b.appendChild(sem);
      }
      const leg = document.createElement('span');
      leg.className = 'legenda';
      const setId = c.id.split('-').slice(0, -1).join('-');
      leg.dataset.set = setId;
      leg.dataset.rotulo = c.nome;
      leg.dataset.numero = c.id.split('-').pop().replace(/^0+(?=\d)/, '');
      leg.textContent = c.nome + ' · ' + (siglas[setId] || setId.toUpperCase()) + ' ' + leg.dataset.numero;
      b.appendChild(leg);
      b.addEventListener('click', function () { adicionar(c, b); });
      el.resultados.appendChild(b);
    });
    completarSiglas_();
  }

  /** Troca o código interno da coleção (ex.: ME02.5) pela sigla impressa na carta (ex.: ASC). */
  function completarSiglas_() {
    const faltam = {};
    el.resultados.querySelectorAll('.legenda[data-set]').forEach(function (leg) {
      if (!siglas[leg.dataset.set]) faltam[leg.dataset.set] = true;
    });
    Object.keys(faltam).slice(0, 12).forEach(async function (setId) {
      await sigla_(setId);
      el.resultados.querySelectorAll('.legenda[data-set="' + setId.replace(/"/g, '') + '"]').forEach(function (leg) {
        leg.textContent = leg.dataset.rotulo + ' · ' + siglas[setId] + ' ' + leg.dataset.numero;
      });
    });
  }

  /** Entende o código impresso na carta. Devolve null se o texto não parece um código. */
  function lerCodigo_(termo) {
    const t = termo.trim().replace(/\s+/g, ' ');
    let m = t.match(/^([A-Za-z][A-Za-z0-9]{1,4}(?:-[A-Za-z0-9]{1,5})?)\s*[- ]\s*([A-Za-z]{0,3}\d{1,3})(?:\s*\/\s*(\d{1,3}))?$/);
    if (m) return { sigla: m[1].toUpperCase(), numero: m[2], total: m[3] ? Number(m[3]) : 0 };
    m = t.match(/^([A-Za-z]{0,3}\d{1,3})\s*\/\s*(\d{1,3})$/);
    if (m) return { sigla: '', numero: m[1], total: Number(m[2]) };
    return null;
  }

  async function buscarPorCodigo_(termo) {
    const cod = lerCodigo_(termo);
    if (!cod) return null;
    const filtro = cod.sigla
      ? 'abbreviation.official=eq:' + encodeURIComponent(cod.sigla)
      : 'cardCount.official=eq:' + cod.total;
    let sets;
    try { sets = await getJson_(API + '/en/sets?' + filtro); } catch (e) { return []; }
    sets = (sets || []).filter(function (st) {
      return /^[a-z]/.test(st.id) && (!cod.sigla || !cod.total || !st.cardCount || st.cardCount.official === cod.total);
    }).sort(function (a, b) { return ordemSerie_(a.id) - ordemSerie_(b.id) || b.id.localeCompare(a.id, undefined, { numeric: true }); })
      .slice(0, 8);
    // Número sem zeros à esquerda ("001" -> "1"); letras (TG, GG, SV) ficam.
    const numero = cod.numero.replace(/^([A-Za-z]*)0+(?=\d)/, '$1');
    const cartas = await Promise.all(sets.map(async function (st) {
      try {
        const [en, pt] = await Promise.allSettled([
          getJson_(API + '/en/sets/' + encodeURIComponent(st.id) + '/' + encodeURIComponent(numero)),
          getJson_(API + '/pt/sets/' + encodeURIComponent(st.id) + '/' + encodeURIComponent(numero))
        ]);
        const c = en.status === 'fulfilled' ? en.value : (pt.status === 'fulfilled' ? pt.value : null);
        if (!c || !c.id) return null;
        if (pt.status === 'fulfilled' && pt.value && pt.value.name) nomesPt[c.id] = pt.value.name;
        if (cod.sigla) { siglas[st.id] = cod.sigla; guardar_(CHAVE_SIGLAS, siglas); }
        return { id: c.id, nome: nomesPt[c.id] || c.name, img: c.image || (pt.value && pt.value.image) };
      } catch (e) { return null; }
    }));
    return cartas.filter(Boolean);
  }

  async function sigla_(setId) {
    if (siglas[setId]) return siglas[setId];
    try {
      const s = await getJson_(API + '/en/sets/' + encodeURIComponent(setId));
      siglas[setId] = (s.abbreviation && s.abbreviation.official) || s.tcgOnline || setId.toUpperCase();
    } catch (e) {
      siglas[setId] = setId.toUpperCase();
    }
    guardar_(CHAVE_SIGLAS, siglas);
    return siglas[setId];
  }

  async function adicionar(c, botao) {
    const existente = deck.find(function (x) { return x.id === c.id; });
    if (existente) { mudarQtd(c.id, 1); piscar_(botao, '+1'); return; }
    if (botao) { botao.disabled = true; botao.classList.add('carregando'); }
    try {
      let det;
      try { det = await getJson_(API + '/en/cards/' + encodeURIComponent(c.id)); }
      catch (e) { det = await getJson_(API + '/pt/cards/' + encodeURIComponent(c.id)); }
      const setId = (det.set && det.set.id) || c.id.split('-')[0];
      const cat = categoria_(det.category);
      const item = {
        id: c.id,
        nome: nomesPt[c.id] || c.nome || det.name,
        nomeEn: det.name,
        cat: cat,
        basico: cat === 'pokemon' && semAcento_(det.stage).indexOf('basic') === 0,
        energiaBasica: cat === 'energy' && (semAcento_(det.energyType).indexOf('basic') === 0 || ehEnergiaBasica_(det.name) || ehEnergiaBasica_(nomesPt[c.id])),
        sigla: await sigla_(setId),
        numero: String(det.localId || c.id.split('-').pop()).replace(/^0+(?=\d)/, ''),
        img: det.image || c.img || '',
        qtd: 1
      };
      // Repete o registro se a carta foi adicionada enquanto carregava.
      const dup = deck.find(function (x) { return x.id === c.id; });
      if (dup) dup.qtd++; else deck.push(item);
      salvar_();
      piscar_(botao, '+1');
    } catch (e) {
      alert('Não foi possível carregar os dados desta carta. Tente de novo.');
    } finally {
      if (botao) { botao.disabled = false; botao.classList.remove('carregando'); }
    }
  }

  function piscar_(botao, texto) {
    if (!botao) return;
    const t = document.createElement('span');
    t.className = 'pulo'; t.textContent = texto;
    botao.appendChild(t);
    setTimeout(function () { t.remove(); }, 700);
  }

  function mudarQtd(id, delta) {
    const item = deck.find(function (x) { return x.id === id; });
    if (!item) return;
    item.qtd = Math.max(0, Math.min(60, item.qtd + delta));
    if (!item.qtd) deck = deck.filter(function (x) { return x.id !== id; });
    salvar_();
  }

  function limpar() {
    deck = [];
    salvar_();
  }

  function salvar_() {
    guardar_(CHAVE_DECK, deck);
    desenhar_();
    aoMudar();
  }

  /* ---------- Regras e texto ---------- */
  function total() { return deck.reduce(function (s, x) { return s + x.qtd; }, 0); }

  function validar() {
    const erros = [];
    const t = total();
    if (t !== 60) erros.push('O deck tem ' + t + ' cartas. São necessárias exatamente 60.');
    const porNome = {};
    deck.forEach(function (x) {
      if (x.energiaBasica || (x.cat === 'energy' && (ehEnergiaBasica_(x.nomeEn) || ehEnergiaBasica_(x.nome)))) return;
      const k = semAcento_(x.nomeEn);
      porNome[k] = porNome[k] || { nome: x.nomeEn, qtd: 0 };
      porNome[k].qtd += x.qtd;
    });
    Object.keys(porNome).forEach(function (k) {
      if (porNome[k].qtd > 4) erros.push('"' + porNome[k].nome + '" tem ' + porNome[k].qtd + ' cópias. O máximo é 4 com o mesmo nome.');
    });
    if (t > 0 && !deck.some(function (x) { return x.basico; })) erros.push('O deck precisa de pelo menos 1 Pokémon Básico.');
    return { valido: erros.length === 0, erros: erros, total: t };
  }

  function texto() {
    const grupos = [['pokemon', 'Pokémon'], ['trainer', 'Trainer'], ['energy', 'Energy']];
    return grupos.map(function (g) {
      const cartas = deck.filter(function (x) { return x.cat === g[0]; });
      if (!cartas.length) return '';
      const soma = cartas.reduce(function (s, x) { return s + x.qtd; }, 0);
      return g[1] + ': ' + soma + '\n' + cartas.map(function (x) {
        return x.qtd + ' ' + x.nomeEn + ' ' + x.sigla + ' ' + x.numero;
      }).join('\n');
    }).filter(Boolean).join('\n\n');
  }

  /* ---------- Desenho do deck ---------- */
  function desenhar_() {
    const t = total();
    el.contador.textContent = t + ' / 60 cartas';
    el.barra.style.width = Math.min(100, t / 60 * 100) + '%';
    el.barra.classList.toggle('passou', t > 60);
    el.barra.classList.toggle('completo', t === 60);

    el.lista.replaceChildren();
    const grupos = [['pokemon', 'Pokémon'], ['trainer', 'Treinador'], ['energy', 'Energia']];
    if (!deck.length) {
      const p = document.createElement('p');
      p.className = 'suave';
      p.textContent = 'Seu deck está vazio. Busque as cartas acima e toque nelas para adicionar.';
      el.lista.appendChild(p);
    }
    grupos.forEach(function (g) {
      const cartas = deck.filter(function (x) { return x.cat === g[0]; });
      if (!cartas.length) return;
      const soma = cartas.reduce(function (s, x) { return s + x.qtd; }, 0);
      const h = document.createElement('h3');
      h.textContent = g[1] + ' (' + soma + ')';
      el.lista.appendChild(h);
      cartas.forEach(function (x) {
        const linha = document.createElement('div');
        linha.className = 'linha-deck';
        const img = document.createElement('img');
        img.alt = ''; img.loading = 'lazy'; img.src = imagem_(x.img);
        const info = document.createElement('div');
        info.className = 'info';
        const nome = document.createElement('strong'); nome.textContent = x.nome;
        const cod = document.createElement('small'); cod.textContent = x.sigla + ' ' + x.numero + (x.nome !== x.nomeEn ? ' · ' + x.nomeEn : '');
        info.append(nome, cod);
        const menos = botaoMini_('−', 'Remover uma cópia de ' + x.nome, function () { mudarQtd(x.id, -1); });
        const qtd = document.createElement('span'); qtd.className = 'qtd'; qtd.textContent = x.qtd;
        const mais = botaoMini_('+', 'Adicionar uma cópia de ' + x.nome, function () { mudarQtd(x.id, 1); });
        linha.append(img, info, menos, qtd, mais);
        el.lista.appendChild(linha);
      });
    });

    const v = validar();
    el.problemas.replaceChildren();
    if (deck.length && !v.valido) {
      v.erros.forEach(function (e) { const li = document.createElement('li'); li.textContent = e; el.problemas.appendChild(li); });
    }
    el.problemas.hidden = !(deck.length && !v.valido);
    el.okDeck.hidden = !(deck.length && v.valido);
    el.texto.value = texto();
  }

  function botaoMini_(rotulo, aria, fn) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mini'; b.textContent = rotulo; b.setAttribute('aria-label', aria);
    b.addEventListener('click', fn);
    return b;
  }

  function iniciar(elementos, callback) {
    el = elementos;
    aoMudar = callback || aoMudar;
    deck = carregar_(CHAVE_DECK, []).filter(function (x) { return x && x.id && x.qtd > 0; });
    // A busca fica dentro do formulário de inscrição, então o Enter não pode enviar a inscrição.
    el.campoBusca.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { e.preventDefault(); buscar(el.campoBusca.value); }
    });
    el.botaoBuscar.addEventListener('click', function () { buscar(el.campoBusca.value); });
    el.botaoLimpar.addEventListener('click', function () {
      if (deck.length && confirm('Apagar todas as cartas do deck?')) limpar();
    });
    el.botaoCopiar.addEventListener('click', async function () {
      try { await navigator.clipboard.writeText(texto()); el.botaoCopiar.textContent = 'Copiado!'; }
      catch (e) { el.texto.select(); document.execCommand('copy'); el.botaoCopiar.textContent = 'Copiado!'; }
      setTimeout(function () { el.botaoCopiar.textContent = 'Copiar lista'; }, 1500);
    });
    desenhar_();
  }

  window.Deck = { iniciar: iniciar, texto: texto, validar: validar, limpar: limpar, total: total, _deck: function () { return deck; } };
})();

/**
 * Inscrições de Torneios Pokémon — Ri Happy Tangará
 * Backend em Google Apps Script (planilha + Drive).
 *
 * Instalação: veja LEIAME.md no repositório.
 * 1. Cole este código em Extensões > Apps Script da planilha nova.
 * 2. Execute a função "instalar" uma vez e anote a senha do painel no registro.
 * 3. Implante como App da Web (Executar como: Eu | Acesso: Qualquer pessoa).
 */

const ABA_TORNEIOS = 'Torneios';
const ABA_INSCRICOES = 'Inscrições';

const CAB_TORNEIOS = [
  'ID', 'Nome', 'Data', 'Horário', 'Valor', 'Formato', 'Vagas',
  'Decklist obrigatória', 'Premiação', 'Observação', 'Status',
  'Cartaz (ID no Drive)', 'Criado em'
];
const CAB_INSCRICOES = [
  'Data e hora', 'Protocolo', 'ID do torneio', 'Torneio', 'Nome', 'Sobrenome',
  'Ano de nascimento', 'Player ID', 'WhatsApp', 'Decklist',
  'Autoriza divulgação', 'Status', 'Observações'
];

// Índices (base 0) das colunas da aba Inscrições
const I = {
  DATA: 0, PROTOCOLO: 1, TORNEIO_ID: 2, TORNEIO: 3, NOME: 4, SOBRENOME: 5,
  ANO: 6, PLAYER_ID: 7, WHATSAPP: 8, DECKLIST: 9, AUTORIZA: 10, STATUS: 11, OBS: 12
};
// Índices (base 0) das colunas da aba Torneios
const T = {
  ID: 0, NOME: 1, DATA: 2, HORARIO: 3, VALOR: 4, FORMATO: 5, VAGAS: 6,
  DECKLIST: 7, PREMIACAO: 8, OBS: 9, STATUS: 10, CARTAZ: 11, CRIADO: 12
};

const STATUS_INSCRICAO = ['Pendente', 'Aprovada', 'Lista de espera', 'Rejeitada', 'Cancelada'];
const STATUS_OCUPA_VAGA = ['Pendente', 'Aprovada'];
const STATUS_TORNEIO = ['Aberto', 'Fechado', 'Encerrado'];
const PASTA_CARTAZES = 'Cartazes — Torneios Pokémon';
const CACHE_PUBLICO = 'publico_v1';

/* ==================================================================
 * INSTALAÇÃO E MANUTENÇÃO (execute pelo editor)
 * ================================================================== */

/** Cria as abas, a pasta de cartazes e a senha do painel. Pode rodar de novo sem apagar dados. */
function instalar() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Abra o Apps Script pela planilha (Extensões > Apps Script) e execute de novo.');
  const props = PropertiesService.getScriptProperties();
  props.setProperty('SS_ID', ss.getId());

  const abaT = prepararAba_(ss, ABA_TORNEIOS, CAB_TORNEIOS);
  const abaI = prepararAba_(ss, ABA_INSCRICOES, CAB_INSCRICOES);

  // Tudo como texto, para o Sheets não transformar datas, telefones e IDs.
  abaT.getRange(1, 1, abaT.getMaxRows(), CAB_TORNEIOS.length).setNumberFormat('@');
  abaI.getRange(1, 2, abaI.getMaxRows(), CAB_INSCRICOES.length - 1).setNumberFormat('@');
  abaI.getRange(2, 1, abaI.getMaxRows() - 1, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');

  abaI.getRange(2, I.STATUS + 1, abaI.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUS_INSCRICAO, true).setAllowInvalid(false).build());
  abaT.getRange(2, T.STATUS + 1, abaT.getMaxRows() - 1, 1).setDataValidation(
    SpreadsheetApp.newDataValidation().requireValueInList(STATUS_TORNEIO, true).setAllowInvalid(false).build());

  abaI.setColumnWidth(I.DECKLIST + 1, 220);
  abaT.setColumnWidth(T.PREMIACAO + 1, 260);

  // Remove a aba vazia padrão ("Página1" / "Sheet1"), se existir.
  ss.getSheets().forEach(function (aba) {
    const nome = aba.getName();
    if ((nome === 'Página1' || nome === 'Sheet1' || nome === 'Planilha1') &&
        aba.getLastRow() === 0 && ss.getSheets().length > 2) {
      ss.deleteSheet(aba);
    }
  });

  pastaCartazes_();

  let senha = props.getProperty('SENHA_ADMIN');
  if (!senha) {
    senha = Utilities.getUuid().replace(/-/g, '').slice(0, 10);
    props.setProperty('SENHA_ADMIN', senha);
  }
  limparCache_();
  Logger.log('Instalação concluída.');
  Logger.log('Senha do painel administrativo: ' + senha);
  Logger.log('Para trocar a senha, edite e execute a função trocarSenhaAdmin.');
}

/** Troque o texto abaixo, salve e execute esta função para definir uma nova senha. */
function trocarSenhaAdmin() {
  const NOVA_SENHA = 'troque-esta-senha';
  if (!NOVA_SENHA || NOVA_SENHA === 'troque-esta-senha' || NOVA_SENHA.length < 6) {
    throw new Error('Edite NOVA_SENHA (mínimo de 6 caracteres) antes de executar.');
  }
  PropertiesService.getScriptProperties().setProperty('SENHA_ADMIN', NOVA_SENHA);
  CacheService.getScriptCache().removeAll(['admin_falhas', 'admin_bloqueio']);
  Logger.log('Senha alterada. Apague a senha do código e salve de novo.');
}

/** Mostra a senha atual no registro de execução. */
function mostrarSenhaAdmin() {
  Logger.log('Senha atual: ' + PropertiesService.getScriptProperties().getProperty('SENHA_ADMIN'));
}

/** Testa a leitura pública sem precisar do site. */
function testarConsultaPublica() {
  Logger.log(JSON.stringify(dadosPublicos_(true), null, 2));
}

/* ==================================================================
 * ENTRADAS DO APP DA WEB
 * ================================================================== */

function doGet(e) {
  try {
    const acao = e && e.parameter ? e.parameter.acao : '';
    if (acao === 'publico') return json_(dadosPublicos_(false));
    return json_({ ok: true, servico: 'Inscrições Pokémon — Ri Happy Tangará' });
  } catch (erro) {
    return json_({ ok: false, erro: erro.message });
  }
}

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) throw new Error('Nenhum dado recebido.');
    let d;
    try { d = JSON.parse(e.postData.contents); } catch (x) { throw new Error('Dados em formato inválido.'); }
    const acao = String(d.acao || '');

    if (acao === 'inscrever') return json_(inscrever_(d));

    if (acao.indexOf('admin_') === 0) {
      checarSenha_(d.senha);
      switch (acao) {
        case 'admin_login': return json_({ ok: true });
        case 'admin_dados': return json_(adminDados_());
        case 'admin_salvar': return json_(adminSalvar_(d.torneio || {}));
        case 'admin_excluir': return json_(adminExcluir_(String(d.id || '')));
        case 'admin_cartaz': return json_(adminCartaz_(d));
        case 'admin_inscricoes': return json_(adminInscricoes_(String(d.torneioId || '')));
        case 'admin_status': return json_(adminStatus_(String(d.protocolo || ''), String(d.status || '')));
      }
    }
    throw new Error('Ação não reconhecida.');
  } catch (erro) {
    return json_({ ok: false, erro: erro.message });
  }
}

/* ==================================================================
 * PÚBLICO
 * ================================================================== */

function dadosPublicos_(ignorarCache) {
  const cache = CacheService.getScriptCache();
  if (!ignorarCache) {
    const salvo = cache.get(CACHE_PUBLICO);
    if (salvo) return JSON.parse(salvo);
  }
  const inscricoes = lerInscricoes_();
  const torneios = lerTorneios_()
    .filter(function (t) { return t.status === 'Aberto'; })
    .map(function (t) {
      const doTorneio = inscricoes.filter(function (r) { return r.torneioId === t.id; });
      const confirmados = doTorneio
        .filter(function (r) { return r.status === 'Aprovada' && r.autoriza === 'Sim'; })
        .map(function (r) {
          return { playerId: r.playerId, nome: r.nome, sobrenome: r.sobrenome, ano: r.ano };
        })
        .sort(function (a, b) {
          return (a.nome + ' ' + a.sobrenome).localeCompare(b.nome + ' ' + b.sobrenome, 'pt-BR', { sensitivity: 'base' });
        });
      return {
        id: t.id, nome: t.nome, data: t.data, horario: t.horario, valor: t.valor,
        formato: t.formato, vagas: t.vagas, decklistObrigatoria: t.decklistObrigatoria,
        premiacao: t.premiacao, observacao: t.observacao, cartazId: t.cartazId,
        ocupadas: doTorneio.filter(function (r) { return STATUS_OCUPA_VAGA.indexOf(r.status) >= 0; }).length,
        aprovadas: doTorneio.filter(function (r) { return r.status === 'Aprovada'; }).length,
        listaEspera: doTorneio.filter(function (r) { return r.status === 'Lista de espera'; }).length,
        confirmados: confirmados
      };
    });
  const resultado = { ok: true, atualizadoEm: new Date().toISOString(), torneios: torneios };
  try { cache.put(CACHE_PUBLICO, JSON.stringify(resultado), 60); } catch (x) { /* resposta grande demais para o cache */ }
  return resultado;
}

function inscrever_(d) {
  if (d.site) throw new Error('Envio bloqueado.'); // campo isca contra robôs

  const nome = limpa_(d.nome, 60);
  const sobrenome = limpa_(d.sobrenome, 80);
  const ano = limpa_(d.ano, 4);
  const playerId = String(d.playerId || '').replace(/\D/g, '');
  const whatsapp = limpa_(d.whatsapp, 25);
  const whatsDigitos = whatsapp.replace(/\D/g, '');
  const decklist = String(d.decklist || '').replace(/\r\n/g, '\n').trim().slice(0, 6000);
  const anoAtual = new Date().getFullYear();

  if (!/\p{L}/u.test(nome)) throw new Error('Informe o nome.');
  if (!/\p{L}/u.test(sobrenome)) throw new Error('Informe o sobrenome.');
  if (!/^\d{4}$/.test(ano) || Number(ano) < 1900 || Number(ano) > anoAtual) throw new Error('Ano de nascimento inválido.');
  if (playerId.length < 4 || playerId.length > 15) throw new Error('Player ID inválido.');
  if (whatsDigitos.length < 10 || whatsDigitos.length > 15) throw new Error('WhatsApp inválido. Informe DDD e número.');
  if (d.aceiteRegras !== true) throw new Error('É preciso aceitar as regras do torneio.');
  if (d.autorizaDivulgacao !== true) throw new Error('É preciso autorizar a divulgação na lista de inscritos.');

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const torneio = lerTorneios_().filter(function (t) { return t.id === String(d.torneioId || ''); })[0];
    if (!torneio) throw new Error('Torneio não encontrado.');
    if (torneio.status !== 'Aberto') throw new Error('As inscrições para este torneio estão encerradas.');

    if (torneio.decklistObrigatoria) {
      const total = somarDecklist_(decklist);
      if (total !== 60) throw new Error('A decklist precisa ter 60 cartas (foram encontradas ' + total + ').');
    }

    const inscricoes = lerInscricoes_();
    const repetida = inscricoes.some(function (r) {
      return r.torneioId === torneio.id && r.playerId === playerId &&
        r.status !== 'Rejeitada' && r.status !== 'Cancelada';
    });
    if (repetida) throw new Error('Este Player ID já está inscrito neste torneio.');

    const ocupadas = inscricoes.filter(function (r) {
      return r.torneioId === torneio.id && STATUS_OCUPA_VAGA.indexOf(r.status) >= 0;
    }).length;
    const status = (torneio.vagas > 0 && ocupadas >= torneio.vagas) ? 'Lista de espera' : 'Pendente';

    const protocolo = gerarProtocolo_();
    const nomeTorneio = [torneio.nome, torneio.data ? formatarData_(torneio.data) : ''].filter(String).join(' — ');
    const linha = [
      new Date(), protocolo, torneio.id, nomeTorneio, nome, sobrenome, ano, playerId,
      whatsapp, torneio.decklistObrigatoria ? decklist : '', 'Sim', status, ''
    ];
    escreverLinha_(aba_(ABA_INSCRICOES), linha);
    limparCache_();

    return { ok: true, protocolo: protocolo, status: status, torneio: torneio.nome };
  } finally {
    lock.releaseLock();
  }
}

/* ==================================================================
 * PAINEL ADMINISTRATIVO
 * ================================================================== */

function checarSenha_(senha) {
  const cache = CacheService.getScriptCache();
  if (cache.get('admin_bloqueio')) throw new Error('Muitas tentativas erradas. Aguarde 15 minutos.');
  const correta = PropertiesService.getScriptProperties().getProperty('SENHA_ADMIN');
  if (!correta) throw new Error('Senha não configurada. Execute a função instalar.');
  if (String(senha || '') !== correta) {
    const falhas = Number(cache.get('admin_falhas') || 0) + 1;
    cache.put('admin_falhas', String(falhas), 900);
    if (falhas >= 8) cache.put('admin_bloqueio', '1', 900);
    throw new Error('Senha incorreta.');
  }
}

function adminDados_() {
  const inscricoes = lerInscricoes_();
  const torneios = lerTorneios_().map(function (t) {
    const doTorneio = inscricoes.filter(function (r) { return r.torneioId === t.id; });
    t.contagem = {};
    STATUS_INSCRICAO.forEach(function (s) {
      t.contagem[s] = doTorneio.filter(function (r) { return r.status === s; }).length;
    });
    t.total = doTorneio.length;
    return t;
  });
  return { ok: true, torneios: torneios, planilhaUrl: ss_().getUrl() };
}

function adminSalvar_(t) {
  const nome = limpa_(t.nome, 100);
  if (!nome) throw new Error('Informe o nome do torneio.');
  const data = String(t.data || '').trim();
  if (data && !/^\d{4}-\d{2}-\d{2}$/.test(data)) throw new Error('Data inválida.');
  const vagas = Math.max(0, Math.min(999, parseInt(t.vagas, 10) || 0));
  const status = STATUS_TORNEIO.indexOf(t.status) >= 0 ? t.status : 'Fechado';
  const premiacao = String(t.premiacao || '').replace(/\r\n/g, '\n').trim().slice(0, 1500);

  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = aba_(ABA_TORNEIOS);
    const valores = aba.getDataRange().getDisplayValues();
    let id = String(t.id || '');
    let linhaIdx = -1;
    if (id) {
      for (let r = 1; r < valores.length; r++) if (valores[r][T.ID] === id) { linhaIdx = r; break; }
      if (linhaIdx < 0) throw new Error('Torneio não encontrado. Recarregue o painel.');
    } else {
      id = slug_(nome) + (data ? '-' + data : '') + '-' + Utilities.getUuid().slice(0, 4);
    }

    const cartazAntigo = linhaIdx > 0 ? valores[linhaIdx][T.CARTAZ] : '';
    const cartazNovo = String(t.cartazId || '');
    const linha = [
      id, nome, data, limpa_(t.horario, 10), limpa_(t.valor, 30), limpa_(t.formato, 40),
      String(vagas), t.decklistObrigatoria ? 'Sim' : 'Não', premiacao, limpa_(t.observacao, 500),
      status, cartazNovo,
      linhaIdx > 0 ? valores[linhaIdx][T.CRIADO] : Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm')
    ];

    if (linhaIdx > 0) {
      const range = aba.getRange(linhaIdx + 1, 1, 1, linha.length);
      range.setNumberFormat('@');
      range.setValues([linha.map(protegeTexto_)]);
    } else {
      escreverLinha_(aba, linha);
    }
    if (cartazAntigo && cartazAntigo !== cartazNovo) apagarArquivo_(cartazAntigo);
    limparCache_();
    return { ok: true, id: id };
  } finally {
    lock.releaseLock();
  }
}

function adminExcluir_(id) {
  if (!id) throw new Error('Torneio não informado.');
  const lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    const aba = aba_(ABA_TORNEIOS);
    const valores = aba.getDataRange().getDisplayValues();
    for (let r = 1; r < valores.length; r++) {
      if (valores[r][T.ID] === id) {
        if (valores[r][T.CARTAZ]) apagarArquivo_(valores[r][T.CARTAZ]);
        aba.deleteRow(r + 1);
        limparCache_();
        return { ok: true };
      }
    }
    throw new Error('Torneio não encontrado.');
  } finally {
    lock.releaseLock();
  }
}

function adminCartaz_(d) {
  const tipos = ['image/jpeg', 'image/png', 'image/webp'];
  const mime = String(d.mime || '');
  if (tipos.indexOf(mime) < 0) throw new Error('Use uma imagem JPG, PNG ou WEBP.');
  const bytes = Utilities.base64Decode(String(d.base64 || ''));
  if (!bytes.length || bytes.length > 4 * 1024 * 1024) throw new Error('Imagem vazia ou maior que 4 MB.');
  const nome = 'cartaz-' + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyyMMdd-HHmmss');
  const arquivo = pastaCartazes_().createFile(Utilities.newBlob(bytes, mime, nome));
  arquivo.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  return { ok: true, cartazId: arquivo.getId() };
}

function adminInscricoes_(torneioId) {
  const lista = lerInscricoes_()
    .filter(function (r) { return !torneioId || r.torneioId === torneioId; })
    .map(function (r) {
      return {
        dataHora: r.dataHora, protocolo: r.protocolo, torneio: r.torneio, nome: r.nome,
        sobrenome: r.sobrenome, ano: r.ano, playerId: r.playerId, whatsapp: r.whatsapp,
        decklist: r.decklist, status: r.status, observacoes: r.observacoes
      };
    });
  return { ok: true, inscricoes: lista, status: STATUS_INSCRICAO };
}

function adminStatus_(protocolo, status) {
  if (STATUS_INSCRICAO.indexOf(status) < 0) throw new Error('Status inválido.');
  const aba = aba_(ABA_INSCRICOES);
  const valores = aba.getDataRange().getDisplayValues();
  for (let r = 1; r < valores.length; r++) {
    if (valores[r][I.PROTOCOLO] === protocolo) {
      aba.getRange(r + 1, I.STATUS + 1).setValue(status);
      limparCache_();
      return { ok: true };
    }
  }
  throw new Error('Inscrição não encontrada.');
}

/* ==================================================================
 * LEITURA E ESCRITA NA PLANILHA
 * ================================================================== */

function ss_() {
  const id = PropertiesService.getScriptProperties().getProperty('SS_ID');
  if (!id) throw new Error('Sistema não instalado. Execute a função instalar.');
  return SpreadsheetApp.openById(id);
}

function aba_(nome) {
  const aba = ss_().getSheetByName(nome);
  if (!aba) throw new Error('Aba "' + nome + '" não encontrada. Execute a função instalar.');
  return aba;
}

function lerTorneios_() {
  const valores = aba_(ABA_TORNEIOS).getDataRange().getDisplayValues();
  return valores.slice(1).filter(function (l) { return l[T.ID] && l[T.NOME]; }).map(function (l) {
    return {
      id: l[T.ID], nome: l[T.NOME], data: l[T.DATA], horario: l[T.HORARIO], valor: l[T.VALOR],
      formato: l[T.FORMATO], vagas: parseInt(l[T.VAGAS], 10) || 0,
      decklistObrigatoria: String(l[T.DECKLIST]).trim().toLowerCase() === 'sim',
      premiacao: l[T.PREMIACAO], observacao: l[T.OBS], status: String(l[T.STATUS]).trim() || 'Fechado',
      cartazId: l[T.CARTAZ], criadoEm: l[T.CRIADO]
    };
  }).sort(function (a, b) {
    return (a.data + a.horario).localeCompare(b.data + b.horario);
  });
}

function lerInscricoes_() {
  const valores = aba_(ABA_INSCRICOES).getDataRange().getDisplayValues();
  return valores.slice(1).filter(function (l) { return l[I.PROTOCOLO]; }).map(function (l) {
    return {
      dataHora: l[I.DATA], protocolo: l[I.PROTOCOLO], torneioId: l[I.TORNEIO_ID], torneio: l[I.TORNEIO],
      nome: l[I.NOME], sobrenome: l[I.SOBRENOME], ano: l[I.ANO], playerId: String(l[I.PLAYER_ID]).replace(/\D/g, ''),
      whatsapp: l[I.WHATSAPP], decklist: l[I.DECKLIST], autoriza: String(l[I.AUTORIZA]).trim(),
      status: String(l[I.STATUS]).trim(), observacoes: l[I.OBS]
    };
  });
}

/** Escreve uma linha nova já formatada como texto (exceto a 1ª coluna das inscrições, que é data). */
function escreverLinha_(aba, linha) {
  const proxima = aba.getLastRow() + 1;
  if (proxima > aba.getMaxRows()) aba.insertRowsAfter(aba.getMaxRows(), 100);
  const range = aba.getRange(proxima, 1, 1, linha.length);
  range.setNumberFormat('@');
  if (linha[0] instanceof Date) aba.getRange(proxima, 1).setNumberFormat('dd/MM/yyyy HH:mm:ss');
  range.setValues([linha.map(protegeTexto_)]);
}

/* ==================================================================
 * UTILITÁRIOS
 * ================================================================== */

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function limpa_(valor, max) {
  return String(valor == null ? '' : valor).replace(/[\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

/** Impede que um texto começando com "=" ou "@" vire fórmula na planilha. */
function protegeTexto_(v) {
  if (typeof v !== 'string') return v;
  return /^[=@]/.test(v) ? "'" + v : v;
}

/** Soma as quantidades de cada linha de carta ("4 Nome SET 123"). */
function somarDecklist_(texto) {
  let total = 0;
  String(texto || '').split('\n').forEach(function (linha) {
    const m = linha.trim().match(/^(\d{1,2})\s+\S/);
    if (m) total += Number(m[1]);
  });
  return total;
}

function gerarProtocolo_() {
  const letras = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let codigo = '';
  for (let i = 0; i < 6; i++) codigo += letras.charAt(Math.floor(Math.random() * letras.length));
  return 'RH-' + codigo;
}

function formatarData_(iso) {
  const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? m[3] + '/' + m[2] + '/' + m[1] : iso;
}

function slug_(texto) {
  return String(texto).normalize('NFD').replace(/[̀-ͯ]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'torneio';
}

function pastaCartazes_() {
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty('PASTA_ID');
  if (id) {
    try {
      const pasta = DriveApp.getFolderById(id);
      if (!pasta.isTrashed()) return pasta;
    } catch (x) { /* pasta apagada: cria outra */ }
  }
  const nova = DriveApp.createFolder(PASTA_CARTAZES);
  props.setProperty('PASTA_ID', nova.getId());
  return nova;
}

function apagarArquivo_(id) {
  try { DriveApp.getFileById(id).setTrashed(true); } catch (x) { /* já removido */ }
}

function limparCache_() {
  CacheService.getScriptCache().remove(CACHE_PUBLICO);
}

function prepararAba_(ss, nome, cabecalhos) {
  let aba = ss.getSheetByName(nome);
  if (!aba) aba = ss.insertSheet(nome);
  const atual = aba.getRange(1, 1, 1, cabecalhos.length).getDisplayValues()[0];
  if (atual.join('') === '') {
    aba.getRange(1, 1, 1, cabecalhos.length).setValues([cabecalhos]);
  }
  aba.getRange(1, 1, 1, cabecalhos.length)
    .setFontWeight('bold').setBackground('#1b4f91').setFontColor('#ffffff');
  aba.setFrozenRows(1);
  return aba;
}

# Inscrições de Torneios Pokémon — Ri Happy Tangará

Site de inscrições hospedado no GitHub Pages, com as inscrições gravadas numa planilha Google pelo Apps Script. Custo: zero.

## Arquivos

| Arquivo | Para que serve |
|---|---|
| `index.html` | Página pública de inscrição |
| `admin.html` | Painel da organização (protegido por senha) |
| `deck.js` | Construtor de deck com a base de cartas TCGdex |
| `estilo.css` | Visual das duas páginas |
| `config.js` | **Endereço do Apps Script** (único arquivo que você edita) |
| `apps-script/Code.gs` | Código que vai no Apps Script da planilha (não é usado pelo site) |

## Instalação (uma vez só)

### 1. Planilha e Apps Script
1. Na conta **rihappy.tangara@gmail.com**, crie uma planilha em branco (ex.: *Inscrições — Torneios Pokémon*).
2. Na planilha: **Extensões → Apps Script**.
3. Apague o código que aparecer e cole todo o conteúdo de `apps-script/Code.gs`. Salve.
4. No seletor de funções, escolha **instalar** e clique em **Executar**. Autorize o acesso (planilha e Drive).
5. Abra o **Registro de execução** e anote a **senha do painel**.
   A planilha ganha as abas *Torneios* e *Inscrições*, e o Drive ganha a pasta *Cartazes — Torneios Pokémon*.

### 2. Publicar o Apps Script
1. **Implantar → Nova implantação → App da Web**.
2. *Executar como:* **Eu**. *Quem pode acessar:* **Qualquer pessoa**.
3. Clique em **Implantar** e copie a **URL do App da Web** (termina em `/exec`).

### 3. Ligar o site
1. No arquivo `config.js`, cole a URL entre as aspas de `API_URL`.
2. Envie os arquivos ao GitHub. O site fica em `https://rihappytangara.github.io/pokemon/` e o painel em `.../pokemon/admin.html`.

## Uso no dia a dia

- **Cadastrar torneio:** no painel, *+ Novo torneio*. Preencha, escolha o cartaz e deixe o status **Aberto** para aparecer no site.
- **Vagas:** 0 = sem limite. Quando as vagas (Pendentes + Aprovadas) acabam, novas inscrições entram como **Lista de espera**.
- **Aprovar:** no painel (*Inscrições*) ou direto na coluna *Status* da planilha. Só as **Aprovadas** aparecem na lista pública.
- **Encerrar:** mude o status do torneio para **Fechado** ou **Encerrado**.
- O site atualiza em até 1 minuto depois de uma mudança.

## Se mudar o código do Apps Script
Depois de salvar: **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**. A URL continua a mesma.

## Senha do painel
- Para ver: execute `mostrarSenhaAdmin` e abra o registro.
- Para trocar: edite `NOVA_SENHA` em `trocarSenhaAdmin`, execute, depois apague a senha do código e salve.
- Depois de 8 tentativas erradas, o painel bloqueia por 15 minutos.

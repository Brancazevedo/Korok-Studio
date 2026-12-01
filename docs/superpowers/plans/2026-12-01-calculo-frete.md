# Cálculo de frete e prazo Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Cliente digita o CEP no site e vê valor e prazo de PAC e SEDEX (Melhor Envio), com texto claro de que é só o frete.

**Architecture:** Função serverless na Vercel (`api/frete.js`) chama a API do Melhor Envio com o token em variável de ambiente. A lógica fica em `lib/frete.js` (testável com `node:test` e `fetch` simulado). No navegador, `frete.js` (raiz) tem os formatadores puros e a ligação com o DOM; `index.html` ganha a seção "Calcule o frete".

**Tech Stack:** Node 18+ (CommonJS, sem dependências), `node:test`, Vercel serverless, HTML/CSS/JS puro.

**Spec:** `docs/superpowers/specs/2026-12-01-calculo-frete-design.md`

## Global Constraints

- Caixa padrão: 15 × 15 × 10 cm, 0,2 kg; definida **uma vez**, em constante no topo de `lib/frete.js`.
- Serviços: somente PAC e SEDEX (`services: "1,2"`). Nenhuma outra transportadora.
- Variáveis de ambiente (Vercel): `MELHOR_ENVIO_TOKEN`, `CEP_ORIGEM`, `CONTATO_EMAIL` (usado no `User-Agent`). O token nunca aparece no navegador, em respostas ou em logs.
- O site mostra **só frete**, nunca um total nem uma data final única.
- Sem dependências npm; CommonJS (não adicionar `"type": "module"`).
- Texto exato na página:
  - "Aqui você vê só o valor do frete. O preço final = valor da impressão + frete (se você escolher receber pelos Correios). Retirada não tem frete."
  - Produção: "Em média 15 dias, podendo variar conforme o tamanho e a complexidade da peça. O prazo exato você combina com a gente no Instagram."
  - Entrega: prazo em dias úteis, que "conta a partir da postagem".
  - Erro de API: "Não conseguimos calcular agora. Chame a gente no Instagram."
  - Avisos: estimativa para a caixa padrão; peças maiores ou kits podem ter frete diferente.
- Instagram: `https://www.instagram.com/korokstudio3d/`.
- Segue o estilo existente: variáveis CSS (`--leaf`, `--bg2`, `--line`…), classes `.card`, `.btn`, `.lead`, tema claro/escuro. O painel "Editar site" (`claude.use`) não é tocado.
- Português do Brasil em todo texto visível; apóstrofo/aspas tipográficos no texto visível.

## Review Focus

1. CEP digitado com máscara ou espaços (`95.800-000`, ` 95800000 `) é aceito; 7 dígitos, letras ou vazio dão mensagem de CEP inválido (Task 1 e 3).
2. A API devolve um serviço com campo `error`: ele some da lista; se os dois falham, mensagem "sem entrega para esse CEP" (Task 1).
3. API fora do ar, lenta ou com status ≠ 200: resposta amigável, sem vazar token nem corpo bruto (Task 1 e 2).
4. Variável de ambiente ausente: erro genérico 500 para o cliente e log só no servidor (Task 2).
5. Cliques repetidos / resposta antiga chegando depois da nova: a tela mostra sempre a última consulta (Task 4).

---

### Task 1: Núcleo do cálculo (`lib/frete.js`)

**Files:**
- Create: `lib/frete.js`, `package.json` (`{"private":true,"scripts":{"test":"node --test"}}`), `tests/frete.test.js`

**Interfaces:**
- Produces:
  - `normalizarCep(entrada: unknown): string | null` — só dígitos; devolve 8 dígitos ou `null`.
  - `calcularFrete(cep: string, deps: { env: object, fetchImpl?: typeof fetch }): Promise<Array<{ nome: "PAC"|"SEDEX", preco: number, prazo_dias: number }>>` — ordenado por preço; lança `FreteError`.
  - `class FreteError extends Error { code: "CEP_INVALIDO" | "SEM_SERVICO" | "API_INDISPONIVEL" | "CONFIG" }`

- [ ] **Step 1: Write failing tests** em `tests/frete.test.js` (`node:test`, `fetch` simulado):
  - `normalizarCep aceita máscara e espaços` → `"95.800-000"` e `" 95800000 "` dão `"95800000"`.
  - `normalizarCep rejeita inválidos` → `"9580000"`, `"abc"`, `""`, `null`, `undefined` dão `null`.
  - `calcularFrete envia corpo e cabeçalhos corretos` → o `fetchImpl` recebe POST em `https://melhorenvio.com.br/api/v2/me/shipment/calculate`, `Authorization: Bearer <token>`, `User-Agent` contendo `CONTATO_EMAIL`, corpo com `from.postal_code = CEP_ORIGEM`, `to.postal_code`, pacote 15×15×10 cm e 0,2 kg, `services: "1,2"`.
  - `calcularFrete devolve PAC e SEDEX normalizados` → resposta simulada com `price`/`custom_price` como string (`"23.45"`) e `delivery_time` número resulta em `{nome:"PAC", preco:23.45, prazo_dias:N}`, ordenado por preço. Usa `custom_price` quando é número válido, senão `price`.
  - `calcularFrete descarta serviços com error` e `lança SEM_SERVICO quando todos têm error`.
  - `calcularFrete lança API_INDISPONIVEL` para status ≠ 200, `fetch` que rejeita e timeout (8 s via `AbortSignal.timeout`); a mensagem do erro não contém o token.
  - `calcularFrete lança CONFIG` se faltar `MELHOR_ENVIO_TOKEN`, `CEP_ORIGEM` ou `CONTATO_EMAIL`, e `CEP_INVALIDO` para CEP ruim (sem chamar `fetch`).

- [ ] **Step 2: Run** `npm test` — Expected: FAIL (módulo não existe).
- [ ] **Step 3: Implement** `lib/frete.js` conforme as Interfaces; `fetchImpl` padrão = `fetch` global.
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** — `git add lib package.json tests && git commit -m "feat: núcleo do cálculo de frete (Melhor Envio)"`

### Task 2: Endpoint serverless (`api/frete.js`)

**Files:**
- Create: `api/frete.js`, `.env.example` (as 3 variáveis, sem valores), `.gitignore` (`.env*` exceto `.env.example`, `node_modules`, `.vercel`), `tests/api-frete.test.js`

**Interfaces:**
- Consumes: `calcularFrete`, `FreteError` de `lib/frete.js`.
- Produces: `criarHandler(calcular): (req, res) => Promise<void>`; `module.exports = criarHandler(calcularFrete)` com `module.exports.criarHandler` exposto. Contrato HTTP: `POST /api/frete` corpo `{ "cep": string }` → `200 { servicos: [{nome, preco, prazo_dias}] }`; erro → `{ erro: string }` com status 400 (`CEP_INVALIDO`), 404 (`SEM_SERVICO`), 502 (`API_INDISPONIVEL`), 500 (`CONFIG`/inesperado).

- [ ] **Step 1: Write failing tests** (req/res falsos com `status().json()`):
  - `rejeita método diferente de POST` → 405 e cabeçalho `Allow: POST`.
  - `aceita corpo como objeto ou string JSON`.
  - `mapeia cada FreteError.code para o status e a mensagem em português` (as mensagens do Global Constraints; `API_INDISPONIVEL` usa a frase de erro de API).
  - `erro inesperado vira 500 genérico` e `console.error` recebe o erro, mas o corpo da resposta não contém a mensagem original nem o token.
- [ ] **Step 2: Run** `npm test` — Expected: FAIL.
- [ ] **Step 3: Implement** `api/frete.js` conforme a Interface.
- [ ] **Step 4: Run** `npm test` — Expected: PASS (todos os testes).
- [ ] **Step 5: Commit** — `git commit -m "feat: endpoint /api/frete"`

### Task 3: Formatadores do navegador (`frete.js`, raiz)

**Files:**
- Create: `frete.js`, `tests/frete-ui.test.js`

**Interfaces:**
- Produces (funções puras, exportadas por `if (typeof module !== "undefined") module.exports = {...}`; o restante do arquivo só roda quando `typeof document !== "undefined"`):
  - `mascararCep(texto: string): string` → `"95800000"` vira `"95800-000"`; ignora não-dígitos; limita a 8 dígitos.
  - `formatarPreco(n: number): string` → `23.4` vira `"R$ 23,40"`.
  - `formatarPrazo(dias: number): string` → `1` vira `"1 dia útil"`, `4` vira `"até 4 dias úteis"`.

- [ ] **Step 1: Write failing tests** com os exemplos acima, mais `mascararCep("abc958000000")` → `"95800-000"`.
- [ ] **Step 2: Run** `npm test` — Expected: FAIL.
- [ ] **Step 3: Implement** as três funções (preço via `Intl.NumberFormat("pt-BR",{style:"currency",currency:"BRL"})`; atenção ao espaço não separável do `Intl` e ao teste).
- [ ] **Step 4: Run** `npm test` — Expected: PASS.
- [ ] **Step 5: Commit** — `git commit -m "feat: formatadores do calculador de frete"`

### Task 4: Seção "Calcule o frete" no site + guia de configuração

**Files:**
- Modify: `index.html` — link `Frete` no `<nav>` (`#frete`); nova `<section id="frete">` entre `#encomendas` e `#contato`; CSS no `<style>` existente; `<script src="frete.js" defer></script>` antes do `</body>`.
- Modify: `frete.js` — parte do DOM.
- Create: `docs/frete-setup.md`

**Interfaces:**
- Consumes: `mascararCep`, `formatarPreco`, `formatarPrazo` (Task 3); `POST /api/frete` (Task 2).

- [ ] **Step 1: HTML/CSS** da seção: título "Calcule o frete", o texto principal do Global Constraints, formulário (`label` + `input inputmode="numeric" autocomplete="postal-code"` + botão `.btn` "Calcular"), área de resultado com `aria-live="polite"`, bloco de prazos em duas partes (produção / entrega), avisos de estimativa e botão `.btn.ghost` para o Instagram. Nenhum `innerHTML` com dados vindos da API (usar `textContent`).
- [ ] **Step 2: Wiring** em `frete.js`: máscara no `input`; envio com `fetch("/api/frete")`; estado de carregando (botão desabilitado); dois cartões PAC/SEDEX (valor + prazo); mensagens de erro vindas do campo `erro`; falha de rede mostra a frase de erro de API. Um contador de requisição garante que só a última resposta é exibida (Review Focus 5).
- [ ] **Step 3: Guia** `docs/frete-setup.md`: criar o token no Melhor Envio com permissão `shipping-calculate`, definir as 3 variáveis na Vercel (Production e Preview) e fazer redeploy; testar local com `npx vercel dev` e um `.env.local`.
- [ ] **Step 4: Verify** — `npm test` (PASS) e `npx vercel dev` com variáveis reais: CEP válido mostra PAC e SEDEX; `95800` mostra erro de CEP; sem token mostra a frase de erro; tema claro e escuro e largura de 375 px sem rolagem horizontal. Conferir também que o preço bate com o simulador do Melhor Envio para o mesmo CEP (confirma o uso de `custom_price`).
- [ ] **Step 5: Commit** — `git commit -m "feat: seção Calcule o frete + guia de configuração"`

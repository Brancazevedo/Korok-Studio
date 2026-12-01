// Testa a ligação com a página usando um DOM falso mínimo (sem dependências).
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const CAMINHO = path.join(__dirname, "..", "frete.js");
const ERRO_API = "Não conseguimos calcular agora. Chame a gente no Instagram.";

class El {
  constructor(tag) {
    this.tag = tag;
    this.children = [];
    this.listeners = {};
    this.className = "";
    this.value = "";
    this.disabled = false;
    this._texto = "";
  }
  get textContent() {
    return this._texto + this.children.map((c) => c.textContent).join(" ");
  }
  set textContent(v) {
    this._texto = String(v);
    this.children = [];
  }
  appendChild(c) {
    this.children.push(c);
    return c;
  }
  addEventListener(tipo, fn) {
    (this.listeners[tipo] = this.listeners[tipo] || []).push(fn);
  }
  async disparar(tipo) {
    const ev = { preventDefault() {} };
    for (const fn of this.listeners[tipo] || []) await fn(ev);
  }
}

function montarPagina(fetchFalso) {
  const els = {
    "frete-form": new El("form"),
    "frete-cep": new El("input"),
    "frete-btn": new El("button"),
    "frete-resultado": new El("div"),
  };
  global.document = {
    getElementById: (id) => els[id] || null,
    createElement: (tag) => new El(tag),
  };
  global.fetch = fetchFalso;
  delete require.cache[CAMINHO];
  require(CAMINHO);
  return els;
}

function limpar() {
  delete global.document;
  delete global.fetch;
  delete require.cache[CAMINHO];
}

const resposta = (corpo, ok = true) => ({ ok, status: ok ? 200 : 400, json: async () => corpo });
const SERVICOS = [
  { nome: "PAC", preco: 23.4, prazo_dias: 6 },
  { nome: "SEDEX", preco: 41, prazo_dias: 2 },
];

test("aplica a máscara no campo de CEP", async () => {
  const els = montarPagina(async () => resposta({ servicos: SERVICOS }));
  try {
    els["frete-cep"].value = "95800000";
    await els["frete-cep"].disparar("input");
    assert.equal(els["frete-cep"].value, "95800-000");
  } finally {
    limpar();
  }
});

test("CEP incompleto mostra erro e não chama a API", async () => {
  let chamadas = 0;
  const els = montarPagina(async () => {
    chamadas++;
    return resposta({ servicos: SERVICOS });
  });
  try {
    els["frete-cep"].value = "95800";
    await els["frete-form"].disparar("submit");
    assert.equal(chamadas, 0);
    assert.ok(els["frete-resultado"].textContent.includes("CEP"));
  } finally {
    limpar();
  }
});

test("mostra PAC e SEDEX com valor e prazo e reabilita o botão", async () => {
  const chamadas = [];
  const els = montarPagina(async (url, opts) => {
    chamadas.push({ url, opts });
    return resposta({ servicos: SERVICOS });
  });
  try {
    els["frete-cep"].value = "95800-000";
    await els["frete-form"].disparar("submit");
    assert.equal(chamadas.length, 1);
    assert.equal(chamadas[0].url, "/api/frete");
    assert.equal(chamadas[0].opts.method, "POST");
    assert.deepEqual(JSON.parse(chamadas[0].opts.body), { cep: "95800000" });
    const texto = els["frete-resultado"].textContent;
    for (const trecho of ["PAC", "R$ 23,40", "até 6 dias úteis", "SEDEX", "R$ 41,00", "até 2 dias úteis"]) {
      assert.ok(texto.includes(trecho), trecho + " em: " + texto);
    }
    assert.equal(els["frete-btn"].disabled, false);
  } finally {
    limpar();
  }
});

test("desabilita o botão enquanto calcula", async () => {
  let liberar;
  const els = montarPagina(
    () =>
      new Promise((ok) => {
        liberar = () => ok(resposta({ servicos: SERVICOS }));
      })
  );
  try {
    els["frete-cep"].value = "95800000";
    const pendente = els["frete-form"].disparar("submit");
    assert.equal(els["frete-btn"].disabled, true);
    liberar();
    await pendente;
    assert.equal(els["frete-btn"].disabled, false);
  } finally {
    limpar();
  }
});

test("mostra o campo erro vindo da API", async () => {
  const els = montarPagina(async () => resposta({ erro: "Não encontramos entrega para esse CEP." }, false));
  try {
    els["frete-cep"].value = "95800000";
    await els["frete-form"].disparar("submit");
    assert.ok(els["frete-resultado"].textContent.includes("Não encontramos entrega para esse CEP."));
  } finally {
    limpar();
  }
});

test("falha de rede ou resposta ilegível mostra a frase de erro de API", async () => {
  for (const f of [
    async () => {
      throw new TypeError("Failed to fetch");
    },
    async () => ({ ok: true, status: 200, json: async () => { throw new SyntaxError("x"); } }),
    async () => resposta({ qualquer: "coisa" }),
  ]) {
    const els = montarPagina(f);
    try {
      els["frete-cep"].value = "95800000";
      await els["frete-form"].disparar("submit");
      assert.ok(els["frete-resultado"].textContent.includes(ERRO_API));
      assert.equal(els["frete-btn"].disabled, false);
    } finally {
      limpar();
    }
  }
});

test("resposta antiga que chega depois da nova é ignorada", async () => {
  const pendentes = [];
  const els = montarPagina(
    () =>
      new Promise((ok) => {
        pendentes.push(ok);
      })
  );
  try {
    els["frete-cep"].value = "11111-111";
    const primeira = els["frete-form"].disparar("submit");
    els["frete-cep"].value = "22222-222";
    const segunda = els["frete-form"].disparar("submit");

    // a segunda responde primeiro, depois a primeira (antiga) chega atrasada
    pendentes[1](resposta({ servicos: [{ nome: "SEDEX", preco: 50, prazo_dias: 3 }] }));
    await segunda;
    pendentes[0](resposta({ servicos: [{ nome: "PAC", preco: 10, prazo_dias: 9 }] }));
    await primeira;

    const texto = els["frete-resultado"].textContent;
    assert.ok(texto.includes("R$ 50,00"), texto);
    assert.ok(!texto.includes("R$ 10,00"), texto);
    assert.ok(!texto.includes("PAC"), texto);
    assert.equal(els["frete-btn"].disabled, false);
  } finally {
    limpar();
  }
});

test("resposta antiga que chega antes da nova não reabilita o botão nem aparece", async () => {
  const pendentes = [];
  const els = montarPagina(
    () =>
      new Promise((ok) => {
        pendentes.push(ok);
      })
  );
  try {
    els["frete-cep"].value = "11111-111";
    const primeira = els["frete-form"].disparar("submit");
    els["frete-cep"].value = "22222-222";
    const segunda = els["frete-form"].disparar("submit");

    pendentes[0](resposta({ servicos: [{ nome: "PAC", preco: 10, prazo_dias: 9 }] }));
    await primeira;
    assert.ok(!els["frete-resultado"].textContent.includes("R$ 10,00"));
    assert.equal(els["frete-btn"].disabled, true);

    pendentes[1](resposta({ servicos: [{ nome: "SEDEX", preco: 50, prazo_dias: 3 }] }));
    await segunda;
    assert.ok(els["frete-resultado"].textContent.includes("R$ 50,00"));
    assert.equal(els["frete-btn"].disabled, false);
  } finally {
    limpar();
  }
});

test("dados da API são exibidos como texto, nunca como HTML", async () => {
  const els = montarPagina(async () => resposta({ erro: "<img src=x onerror=alert(1)>" }, false));
  try {
    els["frete-cep"].value = "95800000";
    await els["frete-form"].disparar("submit");
    assert.ok(els["frete-resultado"].textContent.includes("<img"));
    for (const c of els["frete-resultado"].children) assert.equal(c.innerHTML, undefined);
  } finally {
    limpar();
  }
});

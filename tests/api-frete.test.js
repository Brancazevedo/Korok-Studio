const test = require("node:test");
const assert = require("node:assert/strict");
const { FreteError } = require("../lib/frete.js");
const handler = require("../api/frete.js");
const { criarHandler } = handler;

const ERRO_API = "Não conseguimos calcular agora. Chame a gente no Instagram.";

function resFalso() {
  const res = {
    codigo: null,
    corpo: undefined,
    cabecalhos: {},
    status(n) {
      res.codigo = n;
      return res;
    },
    json(obj) {
      res.corpo = obj;
      return res;
    },
    setHeader(k, v) {
      res.cabecalhos[k] = v;
      return res;
    },
  };
  return res;
}

test("exporta criarHandler e um handler pronto", () => {
  assert.equal(typeof handler, "function");
  assert.equal(typeof criarHandler, "function");
});

test("rejeita método diferente de POST", async () => {
  const h = criarHandler(async () => []);
  for (const method of ["GET", "PUT", "DELETE"]) {
    const res = resFalso();
    await h({ method, body: {} }, res);
    assert.equal(res.codigo, 405, method);
    assert.equal(res.cabecalhos.Allow, "POST", method);
  }
});

test("aceita corpo como objeto ou string JSON", async () => {
  const recebidos = [];
  const servicos = [{ nome: "PAC", preco: 20, prazo_dias: 5 }];
  const h = criarHandler(async (cep) => {
    recebidos.push(cep);
    return servicos;
  });
  const r1 = resFalso();
  await h({ method: "POST", body: { cep: "95800000" } }, r1);
  const r2 = resFalso();
  await h({ method: "POST", body: JSON.stringify({ cep: "95800-000" }) }, r2);
  assert.deepEqual(recebidos, ["95800000", "95800-000"]);
  for (const r of [r1, r2]) {
    assert.equal(r.codigo, 200);
    assert.deepEqual(r.corpo, { servicos });
  }
});

test("corpo ausente ou JSON quebrado resulta em CEP inválido (400)", async () => {
  const { calcularFrete } = require("../lib/frete.js");
  const h = criarHandler((cep) => calcularFrete(cep, { env: {}, fetchImpl: async () => assert.fail("não deve chamar") }));
  for (const body of [undefined, null, "{quebrado", "[]", {}]) {
    const res = resFalso();
    await h({ method: "POST", body }, res);
    assert.equal(res.codigo, 400, String(body));
    assert.ok(typeof res.corpo.erro === "string" && res.corpo.erro.includes("CEP"));
  }
});

test("mapeia cada FreteError.code para o status e a mensagem em português", async () => {
  const casos = [
    ["CEP_INVALIDO", 400, (m) => m.includes("CEP")],
    ["SEM_SERVICO", 404, (m) => m.includes("entrega") && m.includes("CEP")],
    ["API_INDISPONIVEL", 502, (m) => m === ERRO_API],
    ["CONFIG", 500, (m) => m === ERRO_API],
  ];
  const original = console.error;
  console.error = () => {};
  try {
    for (const [code, status, confere] of casos) {
      const h = criarHandler(async () => {
        throw new FreteError(code, "detalhe interno " + code);
      });
      const res = resFalso();
      await h({ method: "POST", body: { cep: "95800000" } }, res);
      assert.equal(res.codigo, status, code);
      assert.ok(confere(res.corpo.erro), `${code}: ${res.corpo.erro}`);
      assert.ok(!res.corpo.erro.includes("detalhe interno"), code);
    }
  } finally {
    console.error = original;
  }
});

test("erro de CONFIG é registrado só no servidor", async () => {
  const logs = [];
  const original = console.error;
  console.error = (...a) => logs.push(a);
  try {
    const h = criarHandler(async () => {
      throw new FreteError("CONFIG", "Configuração de frete incompleta");
    });
    const res = resFalso();
    await h({ method: "POST", body: { cep: "95800000" } }, res);
    assert.equal(logs.length, 1);
    assert.ok(!JSON.stringify(res.corpo).includes("Configuração"));
  } finally {
    console.error = original;
  }
});

test("erro inesperado vira 500 genérico e é registrado só no servidor", async () => {
  const segredo = new Error("falha com tok-secreto-123");
  const logs = [];
  const original = console.error;
  console.error = (...a) => logs.push(a);
  try {
    const h = criarHandler(async () => {
      throw segredo;
    });
    const res = resFalso();
    await h({ method: "POST", body: { cep: "95800000" } }, res);
    assert.equal(res.codigo, 500);
    assert.equal(res.corpo.erro, ERRO_API);
    assert.ok(!JSON.stringify(res.corpo).includes("tok-secreto-123"));
    assert.ok(!JSON.stringify(res.corpo).includes("falha com"));
    assert.equal(logs.length, 1);
    assert.equal(logs[0][0], segredo);
  } finally {
    console.error = original;
  }
});

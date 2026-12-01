const test = require("node:test");
const assert = require("node:assert/strict");
const { normalizarCep, calcularFrete, FreteError } = require("../lib/frete.js");

const ENV = {
  MELHOR_ENVIO_TOKEN: "tok-secreto-123",
  CEP_ORIGEM: "95800000",
  CONTATO_EMAIL: "contato@korok.example",
};

function respostaOk(corpo) {
  return { ok: true, status: 200, json: async () => corpo };
}

function fetchFalso(resposta) {
  const chamadas = [];
  const fn = async (url, opts) => {
    chamadas.push({ url, opts });
    return typeof resposta === "function" ? resposta(url, opts) : resposta;
  };
  fn.chamadas = chamadas;
  return fn;
}

test("normalizarCep aceita máscara e espaços", () => {
  assert.equal(normalizarCep("95.800-000"), "95800000");
  assert.equal(normalizarCep(" 95800000 "), "95800000");
});

test("normalizarCep rejeita inválidos", () => {
  for (const ruim of ["9580000", "abc", "", null, undefined]) {
    assert.equal(normalizarCep(ruim), null, String(ruim));
  }
});

test("calcularFrete envia corpo e cabeçalhos corretos", async () => {
  const f = fetchFalso(respostaOk([]));
  await calcularFrete("90010-000", { env: ENV, fetchImpl: f }).catch(() => {});
  assert.equal(f.chamadas.length, 1);
  const { url, opts } = f.chamadas[0];
  assert.equal(url, "https://melhorenvio.com.br/api/v2/me/shipment/calculate");
  assert.equal(opts.method, "POST");
  assert.equal(opts.headers.Authorization, "Bearer tok-secreto-123");
  assert.ok(opts.headers["User-Agent"].includes("contato@korok.example"));
  const corpo = JSON.parse(opts.body);
  assert.equal(corpo.from.postal_code, "95800000");
  assert.equal(corpo.to.postal_code, "90010000");
  assert.equal(corpo.services, "1,2");
  const pacote = corpo.package;
  assert.equal(pacote.width, 15);
  assert.equal(pacote.height, 10);
  assert.equal(pacote.length, 15);
  assert.equal(pacote.weight, 0.2);
});

test("calcularFrete devolve PAC e SEDEX normalizados", async () => {
  const f = fetchFalso(
    respostaOk([
      { id: 2, name: "SEDEX", price: "40.00", custom_price: "38.10", delivery_time: 2 },
      { id: 1, name: "PAC", price: "25.00", custom_price: "23.45", delivery_time: 6 },
    ])
  );
  const r = await calcularFrete("90010000", { env: ENV, fetchImpl: f });
  assert.deepEqual(r, [
    { nome: "PAC", preco: 23.45, prazo_dias: 6 },
    { nome: "SEDEX", preco: 38.1, prazo_dias: 2 },
  ]);
});

test("calcularFrete usa price quando custom_price não é número válido", async () => {
  const f = fetchFalso(
    respostaOk([{ id: 1, name: "PAC", price: "25.50", custom_price: null, delivery_time: 5 }])
  );
  const r = await calcularFrete("90010000", { env: ENV, fetchImpl: f });
  assert.deepEqual(r, [{ nome: "PAC", preco: 25.5, prazo_dias: 5 }]);
});

test("calcularFrete descarta serviços com error", async () => {
  const f = fetchFalso(
    respostaOk([
      { id: 1, name: "PAC", error: "Serviço indisponível" },
      { id: 2, name: "SEDEX", price: "40.00", custom_price: "40.00", delivery_time: 3 },
    ])
  );
  const r = await calcularFrete("90010000", { env: ENV, fetchImpl: f });
  assert.deepEqual(r, [{ nome: "SEDEX", preco: 40, prazo_dias: 3 }]);
});

test("calcularFrete lança SEM_SERVICO quando todos têm error", async () => {
  const f = fetchFalso(
    respostaOk([
      { id: 1, name: "PAC", error: "x" },
      { id: 2, name: "SEDEX", error: "y" },
    ])
  );
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f }), (e) => {
    assert.ok(e instanceof FreteError);
    assert.equal(e.code, "SEM_SERVICO");
    return true;
  });
});

test("calcularFrete descarta serviço sem preço ou prazo válidos", async () => {
  const f = fetchFalso(
    respostaOk([
      { id: 1, name: "PAC", price: "abc", delivery_time: 5 },
      { id: 2, name: "SEDEX", price: "40.00", delivery_time: null },
    ])
  );
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f }), (e) => e.code === "SEM_SERVICO");
});

test("calcularFrete lança API_INDISPONIVEL para status diferente de 200", async () => {
  const f = fetchFalso({ ok: false, status: 500, json: async () => ({ message: "corpo bruto tok-secreto-123" }) });
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f }), (e) => {
    assert.equal(e.code, "API_INDISPONIVEL");
    assert.ok(!e.message.includes("tok-secreto-123"));
    assert.ok(!e.message.includes("corpo bruto"));
    return true;
  });
});

test("calcularFrete lança API_INDISPONIVEL quando o fetch rejeita", async () => {
  const f = async () => {
    throw new Error("falha de rede com tok-secreto-123");
  };
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f }), (e) => {
    assert.equal(e.code, "API_INDISPONIVEL");
    assert.ok(!e.message.includes("tok-secreto-123"));
    return true;
  });
});

test("calcularFrete lança API_INDISPONIVEL quando a resposta não é uma lista", async () => {
  const f = fetchFalso(respostaOk({ message: "x" }));
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f }), (e) => e.code === "API_INDISPONIVEL");
});

test("calcularFrete lança API_INDISPONIVEL no timeout", async () => {
  // AbortSignal.timeout usa um timer sem referência; este fetch falso, que
  // nunca responde, mantém o event loop vivo até o abort (como um socket real).
  const f = (url, opts) =>
    new Promise((_, rejeita) => {
      const segura = setInterval(() => {}, 1000);
      opts.signal.addEventListener("abort", () => {
        clearInterval(segura);
        rejeita(opts.signal.reason);
      });
    });
  await assert.rejects(calcularFrete("90010000", { env: ENV, fetchImpl: f, timeoutMs: 20 }), (e) => {
    assert.equal(e.code, "API_INDISPONIVEL");
    assert.ok(!e.message.includes("tok-secreto-123"));
    return true;
  });
});

test("calcularFrete lança CONFIG se faltar variável de ambiente", async () => {
  for (const chave of Object.keys(ENV)) {
    const env = { ...ENV };
    delete env[chave];
    const f = fetchFalso(respostaOk([]));
    await assert.rejects(calcularFrete("90010000", { env, fetchImpl: f }), (e) => e.code === "CONFIG", chave);
    assert.equal(f.chamadas.length, 0, chave);
  }
});

test("calcularFrete lança CEP_INVALIDO sem chamar o fetch", async () => {
  const f = fetchFalso(respostaOk([]));
  await assert.rejects(calcularFrete("9580", { env: ENV, fetchImpl: f }), (e) => e.code === "CEP_INVALIDO");
  assert.equal(f.chamadas.length, 0);
});

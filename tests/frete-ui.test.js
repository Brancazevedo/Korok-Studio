const test = require("node:test");
const assert = require("node:assert/strict");
const { mascararCep, formatarPreco, formatarPrazo } = require("../frete.js");

test("mascararCep aplica a máscara de CEP", () => {
  assert.equal(mascararCep("95800000"), "95800-000");
});

test("mascararCep ignora não-dígitos e limita a 8 dígitos", () => {
  assert.equal(mascararCep("abc958000000"), "95800-000");
  assert.equal(mascararCep("95.800-000"), "95800-000");
});

test("mascararCep não põe hífen enquanto há até 5 dígitos", () => {
  assert.equal(mascararCep(""), "");
  assert.equal(mascararCep("95800"), "95800");
  assert.equal(mascararCep("958000"), "95800-0");
});

test("formatarPreco formata em reais com espaço comum", () => {
  assert.equal(formatarPreco(23.4), "R$ 23,40");
  assert.equal(formatarPreco(1234.5), "R$ 1.234,50");
});

test("formatarPrazo usa singular e plural em dias úteis", () => {
  assert.equal(formatarPrazo(1), "1 dia útil");
  assert.equal(formatarPrazo(4), "até 4 dias úteis");
});

test("formatarPrazo trata zero como 1 dia útil", () => {
  assert.equal(formatarPrazo(0), "1 dia útil");
});

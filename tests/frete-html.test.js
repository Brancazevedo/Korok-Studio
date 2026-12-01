const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const html = fs.readFileSync(path.join(__dirname, "..", "index.html"), "utf8");

test("campo de CEP não corta CEP colado com máscara ou espaços", () => {
  const tag = html.match(/<input[^>]*id="frete-cep"[^>]*>/);
  assert.ok(tag, "input #frete-cep existe");
  // maxlength corta "95.800-000" colado antes de a máscara agir; o limite de 8 dígitos é do mascararCep.
  assert.ok(!/maxlength/i.test(tag[0]), "sem maxlength: " + tag[0]);
});

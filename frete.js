"use strict";

// ---- Formatadores puros (testados com node:test) ----

function mascararCep(texto) {
  const d = String(texto == null ? "" : texto).replace(/\D/g, "").slice(0, 8);
  return d.length > 5 ? d.slice(0, 5) + "-" + d.slice(5) : d;
}

const moeda = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

function formatarPreco(n) {
  // O Intl usa espaço não separável entre "R$" e o número; troca por espaço comum.
  return moeda.format(n).replace(/\u00a0/g, " ");
}

function formatarPrazo(dias) {
  const n = Math.max(1, Math.ceil(Number(dias)));
  return n === 1 ? "1 dia útil" : "até " + n + " dias úteis";
}

if (typeof module !== "undefined") {
  module.exports = { mascararCep, formatarPreco, formatarPrazo };
}

// ---- Ligação com a página (só roda no navegador) ----

if (typeof document !== "undefined") {
  // preenchido na Task 4
}

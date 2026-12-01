"use strict";

// Caixa padrão usada em todo cálculo (definida uma única vez).
const CAIXA_PADRAO = { length: 15, width: 15, height: 10, weight: 0.2 }; // cm, kg

const URL_CALCULO = "https://melhorenvio.com.br/api/v2/me/shipment/calculate";
const SERVICOS = "1,2"; // 1 = PAC, 2 = SEDEX
const NOMES = { 1: "PAC", 2: "SEDEX" };
const TIMEOUT_MS = 8000;

class FreteError extends Error {
  constructor(code, message) {
    super(message);
    this.name = "FreteError";
    this.code = code;
  }
}

function normalizarCep(entrada) {
  if (typeof entrada !== "string") return null;
  const digitos = entrada.replace(/[\s.-]/g, "");
  return /^\d{8}$/.test(digitos) ? digitos : null;
}

function numeroValido(valor) {
  if (typeof valor === "number") return Number.isFinite(valor) ? valor : null;
  if (typeof valor === "string" && valor.trim() !== "") {
    const n = Number(valor);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function nomeDoServico(item) {
  if (NOMES[item.id]) return NOMES[item.id];
  const nome = typeof item.name === "string" ? item.name.trim().toUpperCase() : "";
  return nome === "PAC" || nome === "SEDEX" ? nome : null;
}

function normalizarServico(item) {
  if (!item || typeof item !== "object" || item.error) return null;
  const nome = nomeDoServico(item);
  const preco = numeroValido(item.custom_price) ?? numeroValido(item.price);
  const prazo = numeroValido(item.delivery_time);
  if (!nome || preco === null || prazo === null) return null;
  return { nome, preco, prazo_dias: prazo };
}

async function calcularFrete(cep, { env, fetchImpl, timeoutMs } = {}) {
  const destino = normalizarCep(cep);
  if (!destino) throw new FreteError("CEP_INVALIDO", "CEP inválido");

  const token = env && env.MELHOR_ENVIO_TOKEN;
  const origem = normalizarCep(env && env.CEP_ORIGEM);
  const contato = env && env.CONTATO_EMAIL;
  if (!token || !origem || !contato) {
    throw new FreteError("CONFIG", "Configuração de frete incompleta");
  }

  const chamar = fetchImpl || fetch;
  let resposta;
  try {
    resposta = await chamar(URL_CALCULO, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
        "User-Agent": `Korok Studio (${contato})`,
      },
      body: JSON.stringify({
        from: { postal_code: origem },
        to: { postal_code: destino },
        package: { ...CAIXA_PADRAO },
        services: SERVICOS,
      }),
      signal: AbortSignal.timeout(timeoutMs || TIMEOUT_MS),
    });
  } catch {
    throw new FreteError("API_INDISPONIVEL", "Serviço de frete indisponível");
  }

  if (!resposta) {
  throw new FreteError("API_INDISPONIVEL", "Serviço de frete indisponível");
}

if (resposta.status === 400 || resposta.status === 404) {
  throw new FreteError("SEM_SERVICO", "Nenhum serviço encontrado");
}

if (!resposta.ok) {
  throw new FreteError("API_INDISPONIVEL", "Serviço de frete indisponível");
}

  let dados;
  try {
    dados = await resposta.json();
  } catch {
    throw new FreteError("API_INDISPONIVEL", "Serviço de frete indisponível");
  }
  if (!Array.isArray(dados)) {
    throw new FreteError("API_INDISPONIVEL", "Serviço de frete indisponível");
  }

  const servicos = dados.map(normalizarServico).filter(Boolean).sort((a, b) => a.preco - b.preco);
  if (servicos.length === 0) {
    throw new FreteError("SEM_SERVICO", "Sem entrega para esse CEP");
  }
  return servicos;
}

module.exports = { normalizarCep, calcularFrete, FreteError, CAIXA_PADRAO };

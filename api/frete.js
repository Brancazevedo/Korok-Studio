"use strict";

const { calcularFrete, FreteError } = require("../lib/frete.js");

const ERRO_API = "Não foi possível localizar esse CEP para calcular o frete. Confira o CEP ou entre em contato pelo nosso Instagram!";

const RESPOSTAS = {
  CEP_INVALIDO: { status: 400, erro: "CEP inválido. Confira os 8 números e tente de novo." },
  SEM_SERVICO: { status: 404, erro: "Não encontramos entrega por PAC ou SEDEX para esse CEP." },
  API_INDISPONIVEL: { status: 502, erro: ERRO_API },
  CONFIG: { status: 500, erro: ERRO_API },
};

function lerCorpo(body) {
  let corpo = body;
  if (typeof corpo === "string") {
    try {
      corpo = JSON.parse(corpo);
    } catch {
      return {};
    }
  }
  return corpo && typeof corpo === "object" && !Array.isArray(corpo) ? corpo : {};
}

function criarHandler(calcular) {
  return async function handler(req, res) {
    if (req.method !== "POST") {
      res.setHeader("Allow", "POST");
      res.status(405).json({ erro: "Método não permitido." });
      return;
    }

    try {
      const { cep } = lerCorpo(req.body);
      const servicos = await calcular(cep, { env: process.env });
      res.status(200).json({ servicos });
    } catch (err) {
      const mapeada = err instanceof FreteError ? RESPOSTAS[err.code] : null;
      if (!mapeada || err.code === "CONFIG") {
        console.error(err); // detalhe só no log do servidor
      }
      const { status, erro } = mapeada || { status: 500, erro: ERRO_API };
      res.status(status).json({ erro });
    }
  };
}

module.exports = criarHandler(calcularFrete);
module.exports.criarHandler = criarHandler;

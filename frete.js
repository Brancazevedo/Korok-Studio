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
  (function () {
    const ERRO_API = "Não conseguimos calcular agora. Chame a gente no Instagram.";
    const ERRO_CEP = "CEP inválido. Confira os 8 números e tente de novo.";

    const form = document.getElementById("frete-form");
    const campo = document.getElementById("frete-cep");
    const botao = document.getElementById("frete-btn");
    const saida = document.getElementById("frete-resultado");
    if (!form || !campo || !botao || !saida) return;

    // Só a última consulta pode mexer na tela.
    let ultima = 0;

    function mostrarMensagem(classe, texto) {
      const p = document.createElement("p");
      p.className = classe;
      p.textContent = texto;
      saida.textContent = "";
      saida.appendChild(p);
    }

    function cartao(servico) {
      const div = document.createElement("div");
      div.className = "card frete-op";
      const titulo = document.createElement("h3");
      titulo.textContent = servico.nome;
      const preco = document.createElement("p");
      preco.className = "frete-preco";
      preco.textContent = formatarPreco(servico.preco);
      const prazo = document.createElement("p");
      prazo.className = "meta";
      prazo.textContent = formatarPrazo(servico.prazo_dias);
      div.appendChild(titulo);
      div.appendChild(preco);
      div.appendChild(prazo);
      return div;
    }

    function servicoValido(s) {
      return (
        s &&
        (s.nome === "PAC" || s.nome === "SEDEX") &&
        typeof s.preco === "number" &&
        isFinite(s.preco) &&
        typeof s.prazo_dias === "number" &&
        isFinite(s.prazo_dias)
      );
    }

    function mostrarServicos(servicos) {
      saida.textContent = "";
      servicos.forEach(function (s) {
        saida.appendChild(cartao(s));
      });
    }

    campo.addEventListener("input", function () {
      campo.value = mascararCep(campo.value);
    });

    form.addEventListener("submit", async function (ev) {
      ev.preventDefault();
      const minha = ++ultima;
      const cep = String(campo.value).replace(/\D/g, "");

      if (cep.length !== 8) {
        botao.disabled = false;
        mostrarMensagem("frete-erro", ERRO_CEP);
        return;
      }

      botao.disabled = true;
      mostrarMensagem("frete-info", "Calculando…");

      try {
        const resp = await fetch("/api/frete", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ cep: cep }),
        });
        const dados = await resp.json();
        if (minha !== ultima) return;

        const servicos = dados && Array.isArray(dados.servicos) ? dados.servicos.filter(servicoValido) : [];
        if (resp.ok && servicos.length > 0) {
          mostrarServicos(servicos);
        } else if (dados && typeof dados.erro === "string" && dados.erro) {
          mostrarMensagem("frete-erro", dados.erro);
        } else {
          mostrarMensagem("frete-erro", ERRO_API);
        }
      } catch (e) {
        if (minha !== ultima) return;
        mostrarMensagem("frete-erro", ERRO_API);
      } finally {
        if (minha === ultima) botao.disabled = false;
      }
    });
  })();
}

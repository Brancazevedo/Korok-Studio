# Configuração do cálculo de frete

O site calcula PAC e SEDEX pela API do Melhor Envio. O token fica só no servidor (variável de ambiente na Vercel) e nunca aparece no navegador.

## 1. Criar o token no Melhor Envio

1. Entre em [melhorenvio.com.br](https://melhorenvio.com.br) com a conta da Korok Studio.
2. Vá em **Configurações → Gerenciar tokens** e clique em **Gerar novo token**.
3. Dê um nome (por exemplo, `site-frete`) e marque **somente** a permissão `shipping-calculate`.
4. Copie o token na hora: ele não é mostrado de novo.

## 2. Definir as variáveis na Vercel

No projeto da Vercel, abra **Settings → Environment Variables** e crie as três variáveis abaixo para **Production** e **Preview**:

| Variável | O que colocar |
| --- | --- |
| `MELHOR_ENVIO_TOKEN` | o token criado no passo 1 |
| `CEP_ORIGEM` | o CEP de onde os pacotes saem (8 dígitos, com ou sem hífen) |
| `CONTATO_EMAIL` | um e-mail de contato (o Melhor Envio exige no `User-Agent`) |

Depois de salvar, faça um **redeploy** (Deployments → ⋯ → Redeploy), porque a Vercel só aplica variáveis novas em deploys novos.

## 3. Testar no computador

1. Copie `.env.example` para `.env.local` e preencha as três variáveis.
2. Rode `npx vercel dev` e abra o endereço que aparecer.
3. Na seção **Calcule o frete**, digite um CEP. Devem aparecer PAC e SEDEX com valor e prazo.
4. Confira o valor no simulador do Melhor Envio para o mesmo CEP: ele deve bater.

Para rodar os testes automáticos: `npm test` (não precisa de token nem de internet).

## Se algo der errado

- **"Não conseguimos calcular agora. Chame a gente no Instagram."**: variável ausente, token sem permissão ou Melhor Envio fora do ar. O detalhe fica no log da função (Vercel → Logs), nunca na tela do cliente.
- **"Não encontramos entrega por PAC ou SEDEX para esse CEP."**: os Correios não atendem esse CEP pelos dois serviços.
- **"CEP inválido."**: o CEP precisa ter 8 números.

## Ajustar a caixa padrão

Tamanho e peso (15 × 15 × 10 cm, 0,2 kg) ficam em uma constante no topo de `lib/frete.js`. Se mudar, atualize também o aviso da seção "Calcule o frete" em `index.html`.

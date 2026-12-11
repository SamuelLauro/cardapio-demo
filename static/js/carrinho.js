/*
  Carrinho do cardápio (Alpine.js). Tudo aqui é só para MOSTRAR ao cliente: os preços que valem
  são os que o backend calcula em POST /api/pedidos. Por isso o carrinho guarda apenas IDs e
  quantidades, e os nomes e preços vêm de /api/cardapio sempre que a página abre.

  Dinheiro em centavos (números inteiros): 0.1 + 0.2 em float dá 0.30000000000000004.
*/

const CHAVE_CARRINHO = "carrinho";
const CHAVE_CLIENTE = "dados-do-cliente";

function centavos(texto) {
  return Math.round(Number(texto) * 100);
}

function reais(valorEmCentavos) {
  return (valorEmCentavos / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

// O localStorage pode estar bloqueado (aba anônima, por exemplo): o carrinho funciona sem ele.
function ler(chave, padrao) {
  try {
    return JSON.parse(localStorage.getItem(chave)) ?? padrao;
  } catch {
    return padrao;
  }
}

function gravar(chave, valor) {
  try {
    localStorage.setItem(chave, JSON.stringify(valor));
  } catch {}
}

document.addEventListener("alpine:init", () => {
  Alpine.data("cardapio", () => ({
    produtos: {}, // id -> produto, como veio de /api/cardapio
    adicionais: {}, // id -> adicional
    taxaEntrega: 0,
    carrinho: [], // [{ produto_id, quantidade, adicionais: [ids], observacao }]
    painel: null, // null | "produto" | "carrinho"
    etapa: "itens", // dentro do carrinho: "itens" -> "dados" -> "enviado"
    escolha: null, // produto sendo montado no painel
    cliente: {
      tipo: "entrega",
      cliente_nome: "",
      cliente_telefone: "",
      endereco: "",
      forma_pagamento: "pix",
      troco_para: "",
      observacao: "",
    },
    erros: {},
    erroGeral: "", // erro ao enviar o pedido (aparece no carrinho)
    erroDoCardapio: "", // erro ao carregar /api/cardapio
    enviando: false,
    resultado: null,
    reais,

    async init() {
      this.carrinho = ler(CHAVE_CARRINHO, []);
      // Nome, telefone e endereço ficam lembrados para o próximo pedido; a observação não.
      Object.assign(this.cliente, ler(CHAVE_CLIENTE, {}), { observacao: "", troco_para: "" });

      this.$watch("carrinho", (valor) => gravar(CHAVE_CARRINHO, valor));
      this.$watch("cliente", ({ tipo, cliente_nome, cliente_telefone, endereco, forma_pagamento }) =>
        gravar(CHAVE_CLIENTE, { tipo, cliente_nome, cliente_telefone, endereco, forma_pagamento })
      );
      // Com um painel aberto, a página de trás não rola.
      this.$watch("painel", (valor) => document.documentElement.classList.toggle("overflow-hidden", !!valor));

      try {
        const resposta = await fetch("/api/cardapio");
        const dados = await resposta.json();
        this.taxaEntrega = centavos(dados.loja.taxa_entrega);
        for (const categoria of dados.categorias) {
          for (const produto of categoria.produtos) {
            this.produtos[produto.id] = produto;
            for (const grupo of produto.grupos) {
              for (const adicional of grupo.adicionais) this.adicionais[adicional.id] = adicional;
            }
          }
        }
        this.limparCarrinho();
      } catch {
        this.erroDoCardapio = "Não deu para carregar o cardápio. Confira a internet e recarregue a página.";
      }
    },

    // Tira do carrinho salvo o que saiu do cardápio ou esgotou desde a última visita.
    limparCarrinho() {
      this.carrinho = this.carrinho.filter((item) => {
        const produto = this.produtos[item.produto_id];
        return produto && produto.disponivel && item.adicionais.every((id) => this.adicionais[id]);
      });
    },

    // --- Painel do produto ---

    abrirProduto(id) {
      const produto = this.produtos[id];
      if (!produto || !produto.disponivel) return;
      this.escolha = { produto, quantidade: 1, marcados: [], observacao: "" };
      this.painel = "produto";
    },

    fecharPainel() {
      this.painel = null;
      if (this.etapa === "enviado") this.etapa = "itens";
    },

    quantosNoGrupo(grupo) {
      return grupo.adicionais.filter((a) => this.escolha.marcados.includes(a.id)).length;
    },

    marcado(adicional) {
      return this.escolha.marcados.includes(adicional.id);
    },

    // Grupo de escolha única troca a opção; os outros marcam e desmarcam até o máximo.
    alternar(grupo, adicional) {
      const marcados = this.escolha.marcados;
      if (this.marcado(adicional)) {
        this.escolha.marcados = marcados.filter((id) => id !== adicional.id);
      } else if (grupo.max_escolhas === 1) {
        const doGrupo = grupo.adicionais.map((a) => a.id);
        this.escolha.marcados = [...marcados.filter((id) => !doGrupo.includes(id)), adicional.id];
      } else if (this.quantosNoGrupo(grupo) < grupo.max_escolhas) {
        this.escolha.marcados = [...marcados, adicional.id];
      }
    },

    // Checkbox fica travado quando o grupo já chegou no máximo.
    bloqueado(grupo, adicional) {
      return grupo.max_escolhas > 1 && !this.marcado(adicional) && this.quantosNoGrupo(grupo) >= grupo.max_escolhas;
    },

    regraDoGrupo(grupo) {
      const { min_escolhas: min, max_escolhas: max } = grupo;
      if (min === max) return `Escolha ${min}`;
      if (min > 0) return `Escolha de ${min} a ${max}`;
      return max === 1 ? "Opcional" : `Até ${max}`;
    },

    get escolhaCompleta() {
      return this.escolha.produto.grupos.every((grupo) => this.quantosNoGrupo(grupo) >= grupo.min_escolhas);
    },

    get totalDaEscolha() {
      return this.precoDoItem({
        produto_id: this.escolha.produto.id,
        quantidade: this.escolha.quantidade,
        adicionais: this.escolha.marcados,
      });
    },

    adicionarAoCarrinho() {
      if (!this.escolhaCompleta) return;
      this.carrinho.push({
        produto_id: this.escolha.produto.id,
        quantidade: this.escolha.quantidade,
        adicionais: [...this.escolha.marcados],
        observacao: this.escolha.observacao.trim(),
      });
      this.painel = null;
    },

    // --- Carrinho ---

    abrirCarrinho() {
      this.etapa = "itens";
      this.erroGeral = "";
      this.painel = "carrinho";
    },

    nomeDoItem(item) {
      return this.produtos[item.produto_id]?.nome ?? "";
    },

    nomesDosAdicionais(item) {
      return item.adicionais.map((id) => this.adicionais[id]?.nome).join(", ");
    },

    precoDoItem(item) {
      const produto = this.produtos[item.produto_id];
      if (!produto) return 0;
      const extras = item.adicionais.reduce((soma, id) => soma + centavos(this.adicionais[id]?.preco ?? 0), 0);
      return (centavos(produto.preco) + extras) * item.quantidade;
    },

    mudarQuantidade(indice, diferenca) {
      const item = this.carrinho[indice];
      item.quantidade = Math.min(50, item.quantidade + diferenca);
      if (item.quantidade < 1) this.carrinho.splice(indice, 1);
      if (!this.carrinho.length) this.fecharPainel();
    },

    get quantidadeTotal() {
      return this.carrinho.reduce((soma, item) => soma + item.quantidade, 0);
    },

    get subtotal() {
      return this.carrinho.reduce((soma, item) => soma + this.precoDoItem(item), 0);
    },

    get taxa() {
      return this.cliente.tipo === "entrega" ? this.taxaEntrega : 0;
    },

    get total() {
      return this.subtotal + this.taxa;
    },

    // --- Envio ---

    async enviar() {
      this.enviando = true;
      this.erros = {};
      this.erroGeral = "";
      try {
        const resposta = await fetch("/api/pedidos", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...this.cliente, itens: this.carrinho }),
        });
        const dados = await resposta.json();
        if (resposta.ok) {
          this.resultado = dados;
          this.carrinho = [];
          this.etapa = "enviado";
          window.location.href = dados.whatsapp_url; // abre a conversa com a loja
        } else if (dados.erros) {
          this.erros = dados.erros;
          this.erroGeral = dados.erros.itens || dados.erros.geral || "Confira os campos destacados.";
        } else {
          this.erroGeral = dados.erro || "Não deu para enviar o pedido. Tente de novo.";
        }
      } catch {
        this.erroGeral = "Sem conexão. Confira a internet e tente de novo.";
      } finally {
        this.enviando = false;
      }
    },
  }));
});

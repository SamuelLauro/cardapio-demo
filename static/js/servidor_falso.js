/*
  "Servidor falso" da demo estática (GitHub Pages). Só existe na versão gerada por
  app/demo_estatica/gerar.py: no sistema de verdade quem responde é o FastAPI.

  Intercepta as duas chamadas do carrinho.js:
    GET  /api/cardapio -> lê o cardapio.json gerado junto com a página
    POST /api/pedidos  -> confere os campos, calcula o total e devolve o link do WhatsApp
                          (ou, no pedido de mesa, só o código: na demo não existe cozinha)

  Na demo NADA é salvo: o cálculo aqui no navegador é só para a mensagem. No sistema real o
  backend recalcula tudo pelo banco (o frontend nunca decide preço).
*/

(() => {
  const DEMO = window.DEMO || {};
  const fetchOriginal = window.fetch.bind(window);
  const ALFABETO = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  let cardapio = null;

  const centavos = (texto) => Math.round(Number(texto) * 100);
  const reais = (c) => "R$ " + (c / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
  const responder = (status, corpo) =>
    new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json" } });

  async function carregarCardapio() {
    // DEMO.raiz: "" na página inicial, "../../" nas páginas das mesas (m/<token>/).
    if (!cardapio) {
      cardapio = await (await fetchOriginal((DEMO.raiz || "") + "cardapio.json")).json();
      // As fotos no JSON são relativas à raiz do site; numa página de mesa, ajusta o caminho.
      for (const categoria of cardapio.categorias)
        for (const produto of categoria.produtos)
          if (produto.foto_url) produto.foto_url = (DEMO.raiz || "") + produto.foto_url;
    }
    return cardapio;
  }

  function validar(pedido) {
    const erros = {};
    if (!pedido.itens || !pedido.itens.length) erros.itens = "O carrinho está vazio.";
    if (pedido.mesa_token) return erros; // na mesa: nome opcional, sem telefone nem endereço
    if (!(pedido.cliente_nome || "").trim()) erros.cliente_nome = "Informe seu nome.";
    if ((pedido.cliente_telefone || "").replace(/\D/g, "").length < 10)
      erros.cliente_telefone = "Informe o telefone com DDD.";
    if (pedido.tipo === "entrega" && !(pedido.endereco || "").trim())
      erros.endereco = "Informe o endereço de entrega.";
    return erros;
  }

  async function criarPedido(pedido) {
    const erros = validar(pedido);
    if (Object.keys(erros).length) return responder(422, { erros });

    const dados = await carregarCardapio();
    const codigo = Array.from({ length: 6 }, () => ALFABETO[Math.floor(Math.random() * ALFABETO.length)]).join("");
    const produtos = {};
    const adicionais = {};
    for (const categoria of dados.categorias)
      for (const produto of categoria.produtos) {
        produtos[produto.id] = produto;
        for (const grupo of produto.grupos) for (const a of grupo.adicionais) adicionais[a.id] = a;
      }

    const entrega = pedido.tipo === "entrega";
    const linhas = [`*Pedido ${codigo}* - ${dados.loja.nome} (DEMONSTRAÇÃO)`, entrega ? "Entrega" : "Retirada no local", ""];

    let subtotal = 0;
    for (const item of pedido.itens) {
      const produto = produtos[item.produto_id];
      if (!produto) continue;
      const extras = item.adicionais.map((id) => adicionais[id]).filter(Boolean);
      const unitario = centavos(produto.preco) + extras.reduce((s, a) => s + centavos(a.preco), 0);
      subtotal += unitario * item.quantidade;
      linhas.push(`${item.quantidade}x ${produto.nome} - ${reais(unitario * item.quantidade)}`);
      for (const a of extras) linhas.push(`   + ${a.nome}`);
      if (item.observacao) linhas.push(`   Obs.: ${item.observacao}`);
    }
    if (pedido.mesa_token) {
      // Mesa: o sistema real salva o pedido e ele aparece nos pedidos ao vivo. Aqui só o código.
      return responder(201, { id: Date.now(), codigo, total: (subtotal / 100).toFixed(2) });
    }
    const taxa = entrega ? centavos(dados.loja.taxa_entrega) : 0;
    const pagamento = { pix: "Pix", cartao: "Cartão", dinheiro: "Dinheiro" }[pedido.forma_pagamento];

    linhas.push("", `Subtotal: ${reais(subtotal)}`);
    if (entrega) linhas.push(`Taxa de entrega: ${reais(taxa)}`);
    linhas.push(`*Total: ${reais(subtotal + taxa)}*`, "", `Pagamento: ${pagamento}`);
    linhas.push(`Nome: ${pedido.cliente_nome}`, `Telefone: ${pedido.cliente_telefone}`);
    if (entrega) linhas.push(`Endereço: ${pedido.endereco}`);
    if (pedido.observacao) linhas.push(`Obs.: ${pedido.observacao}`);

    const destino = DEMO.whatsapp ? `https://wa.me/${DEMO.whatsapp}` : "https://wa.me/";
    return responder(201, {
      codigo,
      total: ((subtotal + taxa) / 100).toFixed(2),
      whatsapp_url: `${destino}?text=${encodeURIComponent(linhas.join("\n"))}`,
    });
  }

  window.fetch = async (endereco, opcoes = {}) => {
    const url = typeof endereco === "string" ? endereco : endereco.url;
    if (url.endsWith("/api/cardapio")) return responder(200, await carregarCardapio());
    if (url.endsWith("/api/pedidos") && (opcoes.method || "GET").toUpperCase() === "POST")
      return criarPedido(JSON.parse(opcoes.body));
    return fetchOriginal(endereco, opcoes);
  };
})();

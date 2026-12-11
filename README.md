# Cardápio Online (demonstração)

**Demo:** https://samuellauro.github.io/cardapio-demo/

Versão estática de demonstração de um sistema de cardápio online para hamburgueria: o cliente monta o
pedido pelo celular (com adicionais estilo iFood) e envia pelo WhatsApp da loja.

> Nesta demo nada é salvo: o pedido só abre o WhatsApp com a mensagem pronta.
> Quer testar o sistema completo, com painel admin, pedidos ao vivo, mesas com QR code e caixa?
> Entre em contato comigo para receber um link de teste.

## O sistema completo

O código do sistema fica num repositório privado. Ele roda com:

- **Backend:** Python 3.12, FastAPI, SQLAlchemy 2 assíncrono, PostgreSQL, Alembic, Pydantic v2
- **Frontend:** Jinja2 + HTMX + Alpine.js + Tailwind CSS, renderizado pelo próprio FastAPI
- **Infra:** Docker, pytest, deploy na Oracle Cloud

Algumas decisões de projeto:

- Dinheiro em `Numeric(10,2)` / `Decimal`, nunca `float`
- O navegador envia só IDs e quantidades; o backend recalcula todos os preços
- Cada item do pedido guarda uma cópia do nome e do preço, então mudar o cardápio não altera pedidos antigos
- Fotos tratadas no upload com Pillow (até 800px, convertidas para WebP)
- Mesas com QR code apontando para um token aleatório, nunca o número da mesa

## Como esta demo é gerada

Os arquivos daqui saem do próprio sistema, por um comando que pede a página e o cardápio ao app e salva
tudo como arquivos estáticos. Um script pequeno (`static/js/servidor_falso.js`) responde no lugar da API.

Feito por [Samuel Lauro](https://github.com/SamuelLauro).

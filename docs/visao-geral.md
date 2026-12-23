# Visão geral

O Finanpy é uma aplicação web para controle de finanças pessoais. A proposta é ser simples e enxuta, usando ao máximo os recursos nativos do Django.

## Stack

| Camada | Tecnologia |
|---|---|
| Linguagem | Python 3.12 |
| Framework | Django 6.1.4 |
| Banco de dados | SQLite |
| Estilo | TailwindCSS 4 (CLI) |

## Estado atual

As Sprints 0 (setup) e 1 (design system e layouts) do [PRD](../PRD.md) estão concluídas, e a Sprint 2 (site público, cadastro e login) está em andamento. Existem:

- o projeto Django `core`, com as configurações globais;
- o usuário customizado `users.User`, com login por email;
- as apps `accounts`, `categories`, `profiles` e `transactions`, apenas com os arquivos gerados pelo Django;
- os estilos do design system, em `static/css/input.css`, e os [templates base](estrutura.md#templates);
- a landing page, em `/`;
- o Django Admin, em `/admin/`.

Ainda não há cadastro, login, área logada nem testes.

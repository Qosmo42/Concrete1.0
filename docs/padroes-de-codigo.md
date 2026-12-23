# Padrões de código

Guidelines definidos no [PRD](../PRD.md), válidos para todo código novo.

## Geral

- Mantenha o código simples, sem over engineering.
- Não adicione bibliotecas ou funcionalidades fora do escopo do PRD.
- Escreva o código em inglês e os textos da interface em português brasileiro.
- Siga a PEP 8 e use aspas simples sempre que possível.
- Prefira os recursos nativos do Django.

## Organização

- Cada domínio fica em sua própria app, registrada em `INSTALLED_APPS` após as apps do Django.
- Signals ficam no `signals.py` da app correspondente.

## Models

- Toda model tem `created_at` (`auto_now_add=True`) e `updated_at` (`auto_now=True`).
- `verbose_name` e `verbose_name_plural` são escritos em português.
- Choices usam `models.TextChoices`, com valores em inglês e rótulos em português.
- Valores monetários usam `DecimalField(max_digits=12, decimal_places=2)`, nunca `float`.

## Views

- Use Class Based Views.
- Filtre toda query pelo usuário logado.
- O acesso a registros de outro usuário retorna 404.

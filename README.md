# dsh-placas-preco

Plugin do DSH que acompanha preços de placas-mãe LGA 1700 com 4 slots DDR4 nas principais lojas brasileiras, com painel na barra lateral, preço alvo por placa, histórico de coletas e destaque para oferta abaixo do alvo.

A coleta roda no servidor do DSH quando você aperta atualizar no painel: primeiro leitura direta da página e, quando a loja responde 403, leitura pelo Chromium em modo sem tela. Nenhuma loja recebe login, senha ou resolve tela de verificação por automação. Mercado Livre entra pela API oficial depois que o usuário conecta um aplicativo de desenvolvedor na seção Mercado Livre das configurações, com as credenciais guardadas no cofre de credenciais do DSH.

A interface é só em português por escopo do plugin, voltado ao mercado brasileiro.

## Desenvolvimento

Requer Node 22 ou mais novo. Sem etapa de construção e sem dependência nova de npm: o cliente é carregado pelo ModuleLoader do DSH e o servidor usa só a biblioteca padrão, além de `@deepseek-ai/schemastery` já presente no perfil.

```sh
node --test test/*.test.mjs
```

Testes usam fixtures de páginas reais de loja salvas em `test/fixtures/`, recortadas na sondagem de 20 de dezembro de 2026. Veja `docs/SOURCES.md` para o resultado por loja e a conferência de slots do catálogo.

## Instalação local

Instale pelo gerenciador de plugins do DSH informando este diretório, ou com a ferramenta `plugin_manager` no modo `install_bundle` com o caminho absoluto desta pasta. Depois da instalação, abra o painel "Preços de placas" na barra lateral e aperte atualizar.

O estado do painel fica em `$DSH_HOME/dsh-placas-preco/state.json`. O caminho do Chromium pode ser ajustado na página de configurações do plugin; vazio, o plugin procura o binário mais novo em `~/.cache/ms-playwright`.

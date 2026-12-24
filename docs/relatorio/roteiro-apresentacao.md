# Roteiro de apresentação e demonstração — ParkFlow

## 1. Introdução (1 minuto)

Apresentar o problema: o motorista esquece a vaga e precisa reconhecer o caminho de volta. O ParkFlow registra uma vaga e calcula um percurso interno de pedestres, com origem escolhida manualmente.

## 2. Arquitetura (2 minutos)

Mostrar as quatro camadas: presentation, application, domain e infrastructure. Explicar o Repository no SQLite e Strategy no algoritmo de rota. Explicar que `map_definition.py` é a fonte única da geometria.

## 3. Planta (1 minuto)

Mostrar as seis fileiras e 94 códigos, os corredores, seis acessos ao shopping e dois elevadores. Explicar os três estados (Livre, Ocupada, Bloqueada), sem categorias ou reserva. Mostrar que cada vaga é um item gráfico independente e clicável.

## 4. Registrar e encontrar meu carro (3 minutos)

1. Selecionar uma vaga livre por clique ou código.
2. Confirmar registro e mostrar que ela muda para ocupada.
3. Escolher uma origem (entrada/saída/elevador ou vaga).
4. Calcular rota, mostrar distância e orientações resumidas por trechos retos e curvas.
5. Avançar uma ou mais etapas; mostrar que cada avanço leva o marcador ao fim do segmento descrito pela instrução atual e que o marcador é manual.
6. Encerrar com confirmação e mostrar vaga liberada.

## 5. Operador (2 minutos)

Digitar senha `admin`; demonstrar a mensagem e repetição de senha incorreta (sem expor código). Filtrar por estado e código, mudar uma vaga não ativa e observar planta, tabela e indicadores. Demonstrar que a vaga do carro ativo não pode ser liberada.

## 6. Testes e persistência (1 minuto)

Executar `py -3 -m pytest -q`. Mostrar reabertura do repository e migração de banco de teste. Deixar claro se o teste Qt está disponível e só apresentar resultados realmente obtidos.

## 7. Limites e encerramento (1 minuto)

Explicar que não há GPS, sensores, câmeras ou integração real; a origem é manual e a distância em metros é estimada pela largura de referência das vagas, não é uma medição topográfica. Diferenciar o que foi testado automaticamente do que foi validado visualmente no Windows.

## Checklist de preparação

- [ ] Confirmar `PARKFLOW · V2.6 · 94 VAGAS` no rodapé.
- [ ] Backup do banco e teste de migração em cópia.
- [ ] Executar teste Qt no Windows e confirmar os boxes.
- [ ] Ensaiar senha, filtros e mudança de estado.
- [ ] Ensaiar persistência após fechar/reabrir.
- [ ] Confirmar resolução, zoom e redimensionamento.
- [ ] Registrar divisão real das tarefas da equipe.
- [ ] Levar código, banco de demonstração e backup.

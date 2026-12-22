# 00 · Estados de la consulta

Código: `packages/domain/src/consultas/maquina-estados.ts`. La tabla de transiciones sale de un solo archivo (`TRANSICIONES_CONSULTA` en `packages/shared`) y la usan el dominio y el trigger de la base; una prueba de integración compara ambas.

```mermaid
stateDiagram-v2
  [*] --> Nueva
  Nueva --> EnAtencion
  Nueva --> Derivada
  EnAtencion --> EsperandoAfiliado
  EnAtencion --> Derivada
  EnAtencion --> Resuelta
  Derivada --> RespuestaDelArea
  Derivada --> Escalada: vence el plazo del área
  Escalada --> Derivada: otra persona
  Escalada --> EnAtencion
  RespuestaDelArea --> EsperandoAfiliado
  RespuestaDelArea --> Resuelta
  RespuestaDelArea --> Derivada: se devuelve al área
  RespuestaDelArea --> EnAtencion
  EsperandoAfiliado --> EnAtencion: el afiliado escribe
  EsperandoAfiliado --> Cerrada: 7 días sin respuesta
  Resuelta --> EnAtencion: reapertura (suma 1)
  Resuelta --> Cerrada: 7 días
  Cerrada --> [*]
```

## Reglas

- Una transición que no está en el diagrama se rechaza con `TransicionInvalida` (código `TRANSICION_INVALIDA`). La base la rechaza también con el trigger.
- **Reabierta no es un estado.** Al reabrir, la consulta vuelve a En atención y `reabierta_veces` suma 1. La bandeja muestra la etiqueta "Reabierta" mientras `reabierta_veces > 0` y la consulta sigue abierta.
- **Reapertura:** solo desde Resuelta y dentro de los días configurados (7 por defecto) contados desde `resuelta_en`. Pasado ese plazo se crea una consulta nueva.
- **Separar:** si el mensaje que reabrió la consulta era otro tema, la operadora lo separa con un clic: la original vuelve a Resuelta con su fecha original y `reabierta_veces - 1`, y se arma una consulta nueva (`separarReapertura`).
- **Cierre automático:** Esperando afiliado y Resuelta pasan a Cerrada a los 7 días de entrar a ese estado (`consultasACerrar`, lo corre el worker).
- Cerrada es final. Un mensaje nuevo abre otra consulta.
- **Prioridad:** sale del tema (`prioridad_defecto`). Los temas sensibles se marcan urgentes en la configuración.

## Plazos

- Cada tema define `plazo_horas` y, opcionalmente, `tipo_plazo` (`habiles` o `corridas`).
- Sin `tipo_plazo`: las normales cuentan horas hábiles y las urgentes horas corridas (`tipoPlazoEfectivo`).
- Las horas hábiles se calculan en una sola función, `sumarHorasHabiles`, con el horario de la organización (varios tramos por día), sus feriados y su zona horaria. El cierre del horario es exclusivo.
- La consulta tiene un plazo de primera respuesta (`consultas.plazo_vence_en`); cada derivación tiene el plazo del área (`derivaciones.plazo_vence_en`).

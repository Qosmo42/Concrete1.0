# 03 · Derivación y escalamiento

Código: `packages/domain/src/derivacion/derivacion.ts` y `plazos/escalamiento.ts`. El aviso al área se manda por correo (en desarrollo, a Mailpit).

```mermaid
flowchart TD
  A[Operadora deriva la consulta<br/>área, responsable, plazo y nota interna obligatoria] --> B[Derivada: se calcula el plazo del área]
  B --> C[Correo al área]
  C --> D{¿El área responde en plazo?}
  D -->|sí| E[Respuesta del área]
  D -->|no| F[Escalada: la ve la administración]
  F --> G{Decisión de la administración}
  G -->|derivar a otra persona| B
  G -->|la toma la operadora| H[En atención]
  E --> I{La operadora revisa}
  I -->|incompleta| B
  I -->|la retoma ella| H
  I -->|envía la respuesta| J[Esperando afiliado]
  I -->|envía y resuelve| K[Resuelta]
  J -->|el afiliado escribe| H
  J -->|7 días sin respuesta| L[Cerrada]
  K -->|7 días| L
  K -->|el afiliado vuelve a escribir dentro de 7 días| H
```

## Reglas

- **Nota interna obligatoria** al derivar (`NotaObligatoria`). Una respuesta del área no puede estar vacía (`RespuestaVacia`).
- Se puede derivar desde Nueva, En atención, Escalada (a otra persona) y Respuesta del área (se devuelve). No desde Resuelta, Cerrada ni Esperando afiliado.
- **Circuito de revisión:** el área responde, la operadora revisa y envía. No se revisa una derivación que el área no respondió (`DerivacionSinRespuesta`). Queda registrado quién revisó y cuándo.
- **Escalamiento** (`evaluarVencimientos`, lo corre el worker): una consulta Derivada cuyo plazo del área venció pasa a Escalada. No se re-escala lo ya escalado ni se tocan Resuelta o Cerrada.
- **Urgente que vence fuera de horario:** se avisa a la administración y la consulta queda arriba de todo en la bandeja (`ordenarBandeja`). Se avisa una sola vez por consulta (la función recibe las ya avisadas).
- **Orden de la bandeja:** urgentes vencidas fuera de horario, urgentes, vencidas, el resto y al final lo resuelto o cerrado; dentro de cada grupo, el plazo más cercano primero.
- **Permisos:** el responsable de área ve solo lo derivado a su área y devuelve a la operadora; no responde al afiliado.

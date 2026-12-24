# Meta y recuperación · diseño sin ejecución automática

```mermaid
flowchart LR
 M[Métrica insuficiente] --> H[Hipótesis]
 H --> C[Configuración permitida]
 C --> I[Copia experimental aislada]
 I --> E[Entrenamiento limitado]
 E --> R[Registro externo]
```

```mermaid
flowchart TD
 A[Estable de solo lectura] --> Eval[Evaluador independiente]
 B[Candidata congelada] --> Eval
 Test[Prueba reservada] --> Eval
 Eval --> G{Mejora sin regresiones}
 G -->|No| D[Descartar y registrar]
 G -->|Sí| P[Proponer activación humana]
```

```mermaid
flowchart LR
 P[Aprobación] --> B[Activar versión B]
 B --> F{Fallo}
 F -->|Sí| A[Restaurar puntero a A]
 A --> V[Verificar pesos y configuración y vocabulario]
 F -->|No| K[Mantener B]
 M[(Memoria personal separada)] --> S[Sesión]
 V --> S
 K --> S
```

Permitir únicamente plantillas de K, tasa, repaso y rango dentro de límites externos. Separar procesos y permisos de escritura. El supervisor conserva recursos, versiones inmutables, permisos, datos finales y evaluador. Registrar semilla, entorno, versión, hipótesis y métricas incluso en fallo. Comparar una variable por vez antes de búsqueda automática para evitar atribuciones falsas. Probar fallo forzado y restauración con consulta de memoria corregida. No hay autorreescritura, promoción automática ni checkpoints todavía.

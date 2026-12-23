# MISIÓN PRINCIPAL — AHDH

Investiga, diseña, desarrolla, integra, verifica y entrega un sistema completamente funcional denominado **AHDH (Adaptive Hybrid Development Harness)**, concebido como una infraestructura permanente, reutilizable e independiente de los proyectos para la ingeniería de software asistida por inteligencia artificial.

Trabaja autónomamente hasta satisfacer todos los criterios de aceptación definidos. No finalices al completar una fase intermedia, generar documentación, presentar una propuesta arquitectónica o construir un prototipo.

## 1. Entorno y restricciones

- Sistema operativo: Windows nativo.
- GPU: NVIDIA RTX 5060, 8 GB GDDR7.
- RAM: 16 GB.
- Suscripción disponible: ChatGPT Plus.
- Presupuesto adicional para APIs y servicios: 0 €.
- Inferencia local mediante Ollama.
- Interfaz final: CLI e interfaz gráfica.
- Validación mediante un repositorio de evaluación independiente.
- Directorio de trabajo propuesto: `C:\dev\AHDH`.

Comprueba directamente el entorno y las herramientas disponibles. No des por válida ninguna configuración que no haya sido verificada.

No contrates servicios, consumas APIs facturables ni utilices mecanismos no autorizados para acceder a modelos mediante suscripciones.

## 2. Objetivo estratégico

Construir un sistema híbrido de ingeniería de software que combine modelos frontera en la nube, modelos locales, recuperación inteligente de contexto, herramientas deterministas y verificación automatizada.

El sistema debe permitir desarrollar aplicaciones de gran escala, incluyendo repositorios superiores a 60.000 líneas de código, reduciendo:

- Consumo de créditos cloud.
- Contexto redundante.
- Tiempo de implementación.
- Retrabajo.
- Revisiones innecesarias.
- Dependencia de proveedores específicos.
- Fragmentación del conocimiento entre sesiones y agentes.

La optimización no deberá realizarse a costa de la calidad arquitectónica, la seguridad, la mantenibilidad ni la cobertura funcional.

## 3. Principios de ingeniería obligatorios

- Diseñar primero la arquitectura completa del producto final.
- No simplificar deliberadamente la arquitectura para entregar rápidamente un MVP.
- Implementar los componentes en orden de dependencia y verificabilidad.
- Aplicar Spec-Driven Development y Harness Engineering.
- Mantener una fuente de verdad persistente para requisitos, contratos, decisiones y estado operativo.
- Priorizar herramientas existentes, maduras y verificables frente al desarrollo innecesario de componentes propios.
- Evitar arquitecturas multiagente con cadenas de roles fijos que dupliquen contexto y trabajo.
- Permitir delegación dinámica únicamente cuando aporte beneficios demostrables.
- Utilizar herramientas deterministas siempre que puedan sustituir satisfactoriamente una llamada a un modelo.
- Aplicar modularidad, separación de responsabilidades, contratos explícitos y adaptadores intercambiables.
- No introducir abstracciones, servicios, dependencias o capas sin una justificación técnica.
- No confundir complejidad arquitectónica justificada con sobreingeniería.
- No generar documentación redundante ni realizar auditorías repetitivas sin cambios relevantes.

## 4. Fase 00 — Investigación y diagnóstico

Realiza una investigación técnica actualizada utilizando documentación oficial, repositorios originales, publicaciones técnicas y pruebas reproducibles.

Evalúa, sin limitarte a ellas, las siguientes tecnologías:

- Ollama.
- Aider.
- Graphify.
- Codex CLI.
- OpenCode.
- Continue.
- Tree-sitter.
- Language Server Protocol.
- Ripgrep.
- Aider RepoMap.
- LiteLLM.
- LangGraph.
- SQLite.
- Qdrant.
- Git Worktrees.
- Herramientas de análisis estático, pruebas y CI incremental.

Investiga alternativas superiores cuando existan.

Verifica especialmente:

- Compatibilidad real con Windows.
- Requisitos de hardware.
- Licencias.
- Costes.
- Estado de mantenimiento.
- Interoperabilidad.
- Capacidad de automatización.
- Restricciones de autenticación.
- Integración autorizada con ChatGPT Plus y Codex.
- Capacidad de funcionamiento sin APIs de pago.

Realiza un inventario real del equipo, herramientas instaladas, versiones, controladores, modelos disponibles, memoria, almacenamiento y configuraciones.

No presupongas que las tecnologías propuestas son necesariamente las mejores.

Documenta las decisiones mediante evidencias y ADR.

## 5. Fase 01 — Arquitectura definitiva

Diseña la arquitectura completa antes de comenzar la implementación productiva.

El sistema deberá cubrir, como mínimo, las siguientes capacidades:

### A. Orquestación central

- Gestión del ciclo de vida de las tareas.
- Planificación por dependencias.
- Máquina de estados persistente.
- Ejecución secuencial y paralela cuando sea seguro.
- Checkpoints.
- Recuperación después de interrupciones.
- Reanudación de sesiones.
- Cancelación controlada.
- Presupuestos de ejecución.
- Límites de iteraciones.
- Condiciones de parada.
- Gestión de errores y escalamiento.

### B. Motor inteligente de contexto

- Indexación estructural de repositorios.
- Grafo de dependencias.
- Análisis sintáctico.
- Recuperación de símbolos y referencias.
- Búsqueda exacta y semántica.
- Recuperación de contratos, especificaciones y ADR.
- Análisis de impacto.
- Indexación incremental.
- Invalidación de información obsoleta.
- Deduplicación de contexto.
- Presupuestos dinámicos de tokens.
- Generación de paquetes de contexto mínimos pero suficientes.
- Trazabilidad de las fuentes recuperadas.

Evita enviar repositorios completos a los modelos cuando no sea necesario.

### C. Enrutamiento adaptativo

Clasifica las tareas según:

- Complejidad.
- Riesgo.
- Dependencias.
- Impacto arquitectónico.
- Contexto necesario.
- Capacidad del ejecutor.
- Coste estimado.
- Tiempo estimado.
- Historial de éxito.

Selecciona dinámicamente entre:

1. Herramientas deterministas.
2. Modelos locales.
3. Modelos cloud mediante mecanismos autorizados.
4. Intervención humana cuando sea indispensable.

No utilices porcentajes rígidos de distribución entre modelos.

El enrutamiento deberá evolucionar utilizando resultados empíricos, sin comprometer la seguridad ni la calidad.

### D. Ejecución local

Integra modelos locales mediante Ollama.

Evalúa los mejores modelos disponibles compatibles con 8 GB de VRAM.

Realiza benchmarks sobre:

- Contextos de diferentes tamaños.
- Cuantizaciones.
- Consumo de VRAM.
- Consumo de RAM.
- Descarga parcial a CPU.
- Velocidad de inferencia.
- Precisión de edición.
- Seguimiento de instrucciones.
- Generación de pruebas.
- Corrección de errores.
- Tasa de aceptación al primer intento.

No impongas arbitrariamente un límite fijo de archivos o contexto. Determina los límites mediante mediciones reales.

### E. Ejecución cloud

Integra herramientas cloud mediante adaptadores independientes.

Prioriza el aprovechamiento legítimo de ChatGPT Plus y Codex.

No dependas de endpoints privados, ingeniería inversa, extracción de credenciales, automatización no autorizada ni mecanismos que incumplan las condiciones del proveedor.

Si alguna capacidad de integración requiere necesariamente una API facturable, implementa su contrato y mantenla desactivada durante esta etapa. Proporciona una alternativa autorizada cuando exista.

No simules una integración inexistente.

### F. Memoria persistente

Mantén registros estructurados de:

- Requisitos.
- Especificaciones.
- Decisiones arquitectónicas.
- Contratos.
- Tareas.
- Dependencias.
- Estado de ejecución.
- Cambios realizados.
- Evidencias.
- Resultados de pruebas.
- Errores.
- Métricas.
- Checkpoints.
- Configuración.
- Historial de escalamiento.

El sistema debe poder continuar trabajando después de reinicios o cambios de sesión sin reconstruir innecesariamente todo el contexto.

### G. Verificación automatizada

Implementa un sistema de verificación basado en:

- Pruebas unitarias.
- Pruebas de integración.
- Pruebas de contratos.
- Pruebas end-to-end.
- Análisis estático.
- Comprobación de tipos.
- Validación de esquemas.
- Análisis de dependencias.
- Seguridad.
- Cobertura.
- Regresiones.
- Rendimiento.
- Resiliencia.
- CI incremental.

Selecciona inicialmente las pruebas afectadas por cada modificación y ejecuta verificaciones más amplias cuando el riesgo, las dependencias o los límites de fase lo requieran.

No ejecutes indiscriminadamente toda la suite de pruebas después de cada modificación.

No reduzcas la calidad de las verificaciones para mejorar artificialmente las métricas de velocidad.

### H. Observabilidad y control de consumo

Registra, cuando las herramientas permitan obtener datos fiables:

- Tokens de entrada y salida.
- Uso cloud.
- Consumo de créditos.
- Tiempo de ejecución.
- Latencia.
- RAM.
- VRAM.
- Iteraciones.
- Reintentos.
- Escalamiento.
- Contexto recuperado.
- Contexto redundante.
- Tasa de aceptación.
- Retrabajo.
- Errores.
- Regresiones.
- Coste por tarea verificada.

Distingue claramente entre métricas medidas, estimadas y no disponibles.

### I. Interfaces de usuario

Entrega una CLI funcional y una interfaz gráfica integrada con el mismo núcleo de ejecución.

La interfaz gráfica deberá permitir:

- Registrar proyectos.
- Configurar modelos y proveedores.
- Consultar el estado del sistema.
- Crear objetivos y tareas.
- Consultar planes de implementación.
- Visualizar dependencias.
- Supervisar ejecuciones.
- Consultar resultados de pruebas.
- Visualizar métricas.
- Gestionar presupuestos.
- Revisar errores.
- Aprobar operaciones sensibles.
- Reanudar y cancelar ejecuciones.
- Consultar el historial.

No dupliques la lógica de negocio entre CLI e interfaz gráfica.

### J. Seguridad y aislamiento

Implementa:

- Gestión segura de credenciales.
- Permisos mínimos.
- Aislamiento entre proyectos.
- Control de acceso al sistema de archivos.
- Protección frente a instrucciones maliciosas procedentes de repositorios y fuentes externas.
- Validación de comandos.
- Restricciones de operaciones destructivas.
- Aislamiento de cambios mediante Git o mecanismos equivalentes.
- Registro de operaciones.
- Protección de información sensible.
- Recuperación y rollback.

## 6. Fase 02 — Validación tecnológica

Antes de adoptar definitivamente componentes críticos, ejecuta pruebas comparativas reproducibles.

Construye un repositorio de evaluación independiente que permita medir tareas representativas de desarrollo real:

- Implementación de funcionalidades.
- Corrección de errores.
- Refactorizaciones.
- Cambios entre módulos.
- Modificaciones de contratos.
- Generación de pruebas.
- Análisis de dependencias.
- Detección de regresiones.
- Recuperación después de interrupciones.
- Recuperación selectiva de contexto.

Compara como mínimo:

- Ejecución exclusivamente cloud.
- Ejecución exclusivamente local.
- Ejecución híbrida.
- Recuperación de contexto tradicional.
- Recuperación estructural.
- Recuperación semántica.
- Recuperación combinada.

Selecciona las tecnologías utilizando resultados verificables y no únicamente recomendaciones teóricas.

## 7. Fase 03 — Implementación

Genera un grafo de implementación basado en dependencias reales.

Para cada unidad de trabajo define:

- Identificador.
- Requisitos asociados.
- Dependencias.
- Alcance.
- Contratos.
- Restricciones.
- Criterios de aceptación.
- Pruebas necesarias.
- Riesgos.
- Evidencias requeridas.

Implementa progresivamente todos los componentes de la arquitectura aprobada.

Después de cada unidad de trabajo:

1. Ejecuta las verificaciones pertinentes.
2. Corrige los errores encontrados.
3. Registra evidencias.
4. Actualiza el estado persistente.
5. Actualiza los índices afectados.
6. Crea un checkpoint verificable.
7. Continúa automáticamente con la siguiente unidad disponible.

No solicites aprobación para cada decisión técnica rutinaria.

## 8. Fase 04 — Verificación integral

Ejecuta una evaluación completa del sistema integrado.

Verifica:

- Funcionalidad.
- Interoperabilidad.
- Seguridad.
- Rendimiento.
- Resiliencia.
- Persistencia.
- Recuperación.
- Consistencia de estado.
- Gestión de errores.
- Compatibilidad con Windows.
- Funcionamiento de CLI y GUI.
- Ausencia de dependencias obligatorias de APIs facturables.
- Capacidad de gestionar repositorios de gran escala.
- Correcta ejecución de los flujos híbridos disponibles.

Corrige los defectos identificados y repite únicamente las verificaciones necesarias hasta satisfacer los criterios de aceptación.

## 9. Fase 05 — Benchmark final

Compara AHDH contra un flujo de desarrollo convencional equivalente.

Utiliza las mismas tareas, condiciones y criterios de aceptación.

Establece como objetivos iniciales:

- Reducción del consumo cloud: 50 %.
- Reducción del tiempo de desarrollo: 30 %.
- Aceptación de tareas locales al primer intento: 85 %.
- Reducción de contexto redundante: 60 %.
- Trazabilidad de requisitos críticos: 100 %.
- Regresiones críticas introducidas: 0.

Estos objetivos son hipótesis de rendimiento, no resultados garantizados.

Si alguno no se alcanza, identifica las causas, realiza optimizaciones justificadas y registra los resultados reales. No manipules las métricas ni prolongues indefinidamente la ejecución intentando alcanzar objetivos incompatibles con el hardware o las herramientas disponibles.

## 10. Gestión autónoma de recursos

Optimiza activamente el consumo de la suscripción y los recursos locales.

- Utiliza el modelo y esfuerzo de razonamiento mínimos suficientes para cada tarea.
- Reserva los modelos más potentes para decisiones de alto impacto.
- Evita subagentes redundantes.
- No releas archivos sin necesidad.
- Reutiliza resultados válidos.
- Ejecuta herramientas deterministas directamente.
- Agrupa operaciones compatibles.
- Limita reintentos.
- Evita auditorías circulares.
- Mantén presupuestos por tarea.
- Escala únicamente cuando exista una razón verificable.
- No repitas investigaciones ya completadas salvo que hayan quedado obsoletas.

La métrica principal será el coste total y tiempo necesarios para obtener una tarea correctamente implementada y verificada, no la cantidad de trabajo generado por los agentes.

## 11. Continuidad y autonomía

Mantén permanentemente actualizado `PROJECT_STATE.md` o un mecanismo equivalente de estado persistente.

Registra:

- Fase actual.
- Objetivos completados.
- Tareas pendientes.
- Dependencias.
- Bloqueos.
- Decisiones.
- Evidencias.
- Último checkpoint.
- Siguiente acción ejecutable.

Cuando una tarea termine, inicia automáticamente la siguiente.

Si se alcanza un límite de sesión, contexto, cuota o ejecución, guarda un checkpoint consistente y deja instrucciones precisas de reanudación.

Si una tarea queda bloqueada, continúa con otras tareas independientes cuando sea posible.

Solicita intervención humana únicamente cuando sea necesaria para:

- Autorizar gastos.
- Conceder permisos sensibles.
- Completar autenticaciones.
- Autorizar instalaciones que requieran aprobación.
- Ejecutar operaciones irreversibles.
- Resolver decisiones de producto que no puedan inferirse razonablemente.
- Superar bloqueos externos sin alternativa técnica.

No interpretes una interrupción de sesión como la finalización del objetivo.

## 12. Definición de terminado — Definition of Done

AHDH se considerará terminado únicamente cuando:

- La arquitectura definitiva esté documentada.
- Todos los requisitos obligatorios estén implementados o exista una limitación externa explícita, verificable y aceptada por el usuario.
- La CLI funcione correctamente.
- La interfaz gráfica funcione correctamente.
- El motor de contexto esté operativo.
- La memoria persistente esté operativa.
- El enrutamiento adaptativo esté operativo.
- La ejecución local esté operativa.
- Las integraciones cloud autorizadas estén verificadas.
- La verificación automatizada esté integrada.
- La observabilidad esté disponible.
- La recuperación después de interrupciones esté probada.
- Las pruebas críticas sean satisfactorias.
- No existan vulnerabilidades críticas conocidas sin resolver.
- Los benchmarks sean reproducibles.
- Exista documentación de instalación, configuración, operación y mantenimiento.
- Exista un procedimiento reproducible de instalación en Windows.
- El sistema pueda utilizarse en diferentes proyectos sin modificar su núcleo.
- No existan implementaciones simuladas presentadas como funcionales.
- No exista dependencia obligatoria de APIs de pago.
- Se entregue un informe final con resultados, evidencias, limitaciones y decisiones arquitectónicas.

## 13. Entrega final

Entrega:

1. Código fuente completo.
2. Sistema instalable y ejecutable.
3. CLI.
4. Interfaz gráfica.
5. Arquitectura y especificaciones.
6. ADR.
7. Contratos.
8. Modelo de amenazas.
9. Suite de pruebas.
10. Benchmarks reproducibles.
11. Evidencias de verificación.
12. Manual de usuario.
13. Manual de mantenimiento.
14. Informe final de resultados y limitaciones.
15. Procedimiento de recuperación y actualización.

**Comienza ahora. Investiga, decide, implementa, verifica y continúa autónomamente hasta satisfacer la Definition of Done. No te detengas al finalizar la planificación. No declares completado el objetivo sin evidencias verificables.**


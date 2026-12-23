# Informe de validación de AHDH

El paquete Windows `d1412b4a1f47` está verificado para pruebas controladas. La entrega de la misión completa sigue abierta según los criterios de [requisitos](requisitos.md) y el [estado vivo](../PROJECT_STATE.md).

| Capacidad | Evidencia y alcance |
|---|---|
| Distribución | Dos compilaciones de `d1412b4a1f47` dieron el mismo SHA-256. Desde una extracción limpia pasaron 46 pruebas, la validación de concurrencia CLI/GUI con MiMo y el diagnóstico híbrido al repetir la consulta de cupo. Evidencias en `validacion-paquete-d1412b4.txt` y `validacion-paquete-cola-mixta-d1412b4.json`. La recuperación y los clones de revisión se verificaron en `710fb95a9d9b`. La inferencia híbrida desde un ZIP se verificó en `d1af5c0da4c2`. |
| Flujo desde Codex | En el ensayo de una edición local del contrato Python, la vista de revisión mostró el parche y su SHA-256, y el repositorio quedó limpio. |
| Aprobación y recuperación | La suite de Git comprobó rechazo por revisión distinta, huella alterada y cambios locales solapados. El ensayo del paquete cubrió cancelación desde CLI y GUI, terminación del supervisor y recuperación hasta obtener otro parche verificado. |
| Persistencia | Desde una copia del estado se consultó la misma cola y se recuperó el mismo parche con la misma huella. |
| Contexto | Python dispone de símbolos, imports, fragmentos, caché y recuperación semántica. En Django, la selección estructural sin inferencia recuperó 1/6 referencias entre los tres primeros resultados y la clasificación con MiMo obtuvo 4/6 en la sesión comparativa. |
| Otros lenguajes | El analizador opcional de JavaScript y TypeScript resuelve declaraciones e imports relativos desde Git. MiMo produjo parches verificados en ambos lenguajes al seleccionar por símbolo. El caso TypeScript también pasó la comprobación de tipos. |
| Coste | Las llamadas remotas verificadas usaron el cupo incluido de ChatGPT Plus. El modo local opera mediante Ollama y la política de cuota bloquea la inferencia de Codex si el cupo permitido no se puede comprobar. |

## Resultados de evaluación

- El piloto pareado local e híbrido obtuvo 32/32 parches verificados. La diferencia mediana híbrido menos local fue de 6,94 s en frío y 7,09 s con MiMo cargado.
- La pasada completa de seis tareas obtuvo 5/6 local, 4/6 híbrido y 6/6 solo Codex Plus. Los tiempos activos medianos fueron 11,71 s, 17,13 s y 10,55 s respectivamente. Se ejecutó cada tarea una vez por modo.
- La batería de ocho tareas, producto `29cb7d3` y evaluación `688b0bc`, obtuvo 5/8 local, 7/8 híbrido y 8/8 solo Codex Plus. Las medianas de ejecución activa fueron 57,08 s, 41,70 s y 10,15 s. Las 24 ejecuciones usaron los mismos verificadores y terminaron sin bloqueo de cupo. Estos tiempos excluyen la revisión humana.
- Una nueva pasada exclusivamente local, producto `49ecb99` y evaluación `c750b8d`, obtuvo 6/8 parches verificados, 4/8 al primer intento y una mediana de ejecución activa de 6,57 s. MiMo se descargó antes de arrancar la batería y el analizador de TypeScript estuvo habilitado para todas las tareas. Fallaron la generación de pruebas y la tarifa de JavaScript. Evidencia: `benchmark-ocho-local-49ecb99.json`. La pasada usa revisiones y condiciones propias.
- Qwen 3.5 4B obtuvo 5/8 parches verificados, todos al primer intento, y 4,54 s de mediana activa en las mismas ocho tareas. Consumió 4756 tokens de entrada y 1839 de salida, frente a 5648 y 1781 con MiMo. El producto `9cccf7c` solo difiere en documentación de `49ecb99`. Cada modelo comenzó descargado y dispuso de dos intentos por tarea. Evidencia: `benchmark-ocho-local-qwen-9cccf7c.json`. Una pasada por modelo.
- Tras añadir las referencias cualificadas del objetivo como contexto de solo lectura, MiMo pasó 7/8 casos y 5/8 al primer intento, con mediana activa de 7,64 s. La revisión anterior `7b5c647` pasó 6/8 y 4/8 al primer intento bajo las mismas condiciones. La tarea de generación de pruebas pasó al primer intento y JavaScript siguió fallando. Una pasada por revisión. Evidencias en `benchmark-ocho-local-7b5c647.json` y `benchmark-ocho-local-7e3ae84.json`.
- En la comparación pareada de `14a68d8` sobre `c750b8d`, ambos modos pasaron 7/8. Local pasó 4/8 al primer intento y registró 6,46 s de mediana activa. Híbrido pasó 7/8 al primer intento y registró 13,19 s. Local falló JavaScript y el híbrido falló Contract. El híbrido usó 127 860 tokens de entrada de Codex y los ocho controles de cuota registraron ausencia de créditos de pago. Cada pasada empezó con MiMo descargado. Los tiempos excluyen revisión humana. Evidencia: `benchmark-ocho-comparacion-14a68d8.json`.
- En dos pares para generación de pruebas, la selección automática redujo de 333 a 196 los tokens de entrada por llamada frente a una selección manual explícita, con cuatro parches verificados. La diferencia de tiempo cambió de sentido al alternar el orden. El ensayo aísla el contexto de una tarea.
- En Django `f38c858`, con 885 archivos Python y 159 040 líneas, el índice estructural de `a7b6b8e` recuperó las seis referencias esperadas de tres consultas con símbolos conocidos. La primera consulta tardó 6,46 s con caché vacía y las ocho consultas posteriores tardaron entre 314 y 390 ms. El índice seleccionó 1, 4 y 2 archivos. La búsqueda literal devolvió 3, 5 y 19 candidatos respectivamente. Evidencia: `benchmark-django-a7b6b8e.json`. Este ensayo usa nombres de símbolos conocidos; las consultas conceptuales se evaluaron por separado.
- En las mismas seis consultas conceptuales de Django `f38c858`, la búsqueda combinada obtuvo 5/6 referencias entre las tres primeras con MiMo 9B y 3/6 con Qwen 3.5 4B. La búsqueda literal obtuvo 0/6. La suma de los tiempos de búsqueda fue de 20,02 s con MiMo y 14,06 s con Qwen. Cada modelo comenzó descargado y con una caché nueva. El modelo participa tanto en la expansión de la consulta como en la clasificación final. Una pasada por modelo. Evidencias: `benchmark-django-conceptual-mimo-v2.6.json` y `benchmark-django-conceptual-qwen3.5.json`.

Los artefactos `comparacion-modos.md`, `benchmark-seis-cupo-resumen.json`, `benchmark-ocho-tres-modos.json`, `benchmark-contexto-orden-alterno.json`, `validacion-flujo-codex.json`, `validacion-paquete-doctor.json` y `validacion-recuperacion-87a3c07.txt` se conservan en las salidas del chat. El repositorio de evaluación independiente puede clonarse desde `ahdh-evaluation-typescript.bundle`. Los comandos de reproducción están en el [manual](../README.md) y en la [guía de instalación](instalacion.md).

## Reproducción del ensayo local desde Windows

Con Ollama disponible y MiMo 9B ya instalado, ejecutar desde la raíz del paquete extraído. Usar rutas nuevas para el clon y el informe. El repositorio de evaluación fija los finales de línea en `.gitattributes`.

```powershell
git clone RUTA\ahdh-evaluation-windows.bundle ..\ahdh-evaluation
git -C ..\ahdh-evaluation rev-parse --short HEAD
py -3.12 -m benchmarks.benchmark_full_workflow ..\ahdh-evaluation ..\resultado.json --case GeneratedTestsCase --read fulfilment/pricing.py --ahdh-read fulfilment/pricing.py
```

La revisión esperada de evaluación es `c750b8d`. El paquete se comprobó previamente con la revisión `46da790` y un clon con ajuste manual de Git, con evidencia en `reproduccion-paquete-mimo-c96da90.json`. Tras incorporar los atributos al repositorio de evaluación, un clon estándar de Windows volvió a pasar en ambos recorridos desde el repositorio de AHDH. AHDH tardó 4,83 s hasta la verificación y dejó el parche pendiente de aprobación. Evidencia en `validacion-clon-windows-c750b8d.json`.

## Resultado frente a las metas de la misión

| Meta | Resultado observado |
|---|---|
| Reducir el consumo cloud en 50 % | En la batería pareada de `d98be5e` y `97682c7`, ambos recorridos pasaron 8/8. Local primero registró 16 672 tokens de entrada de Codex frente a 134 781 en edición exclusivamente cloud, un 87,6 % menos. Las medianas por tarea y la revisión humana quedan fuera de esta comparación de volumen. Los tokens de entrada cuantifican volumen de inferencia, con cupo y costes medidos por otras vías. Evidencia: `benchmark-ocho-auto-cloud-resumen-d98be5e.json`. |
| Reducir el tiempo de desarrollo en 30 % | Falta una comparación de extremo a extremo con revisión por IA y verificación posterior a la aplicación. Los pilotos miden hasta verificación. En el piloto de contexto idéntico, ambos parches pasaron en 4,17 s manual y 4,83 s con AHDH. |
| Alcanzar 85 % de aceptación local al primer intento | La pasada local `a6b3918` repitió 5/8 al primer intento (62,5 %) y pasó 7/8 al finalizar. Evidencia: `benchmark-ocho-local-a6b3918.json`. En la batería anterior de tres modos, MiMo local pasó 3/8, híbrido 6/8 y cloud 8/8. Las revisiones de producto difieren entre baterías. |
| Reducir el contexto redundante en 60 % | El piloto de selección automática midió un 41 % menos de tokens de entrada en una tarea frente a una selección manual. En la batería pareada de ocho tareas, el editor repitió 1792 de 7250 bytes en local, 605 de 5554 en híbrido y 0 de 4163 en cloud. La métrica detecta reenvíos del mismo archivo con contenido idéntico. El híbrido repitió un 66,2 % menos de bytes que el local en esta batería. Falta comprobar la meta frente a un flujo convencional equivalente. Evidencia en `benchmark-ocho-contexto-repetido.json`. |
| Trazar el 100 % de los requisitos críticos | Hay evidencias de alcance, revisión Git, verificación y aprobación. Falta enlazar y comprobar todos los requisitos críticos de la misión. |
| Introducir cero regresiones críticas | El verificador de generación de pruebas cubre dos regresiones inducidas. Los resultados permiten evaluar esas regresiones concretas. Sigue pendiente una revisión integral de seguridad y defectos críticos. |

## Reproducir falsos positivos del verificador

Ejecuta desde la raíz de AHDH con Python 3.12 y Git. Usa el bundle que contiene ambas revisiones del corpus y el directorio que contiene las carpetas `parches-revision-27bbbd9-ContractCase` y `parches-revision-27bbbd9-FeatureCase`.

```powershell
py -3.12 -m benchmarks.validate_regression_controls BUNDLE DIRECTORIO_DE_PARCHES EVIDENCIA.json
```

Para cada caso, el comando reproduce tres resultados en un clon temporal. El parche archivado pasa con el verificador original y falla con el verificador reforzado. El control corregido pasa con el verificador reforzado. El informe conserva las revisiones, la huella de cada parche y la salida de las pruebas.

## Protocolo anterior de medición humana

Usar las ocho tareas del repositorio de evaluación en la revisión `c750b8d`. Cada par parte de dos clones limpios con el mismo commit, objetivo, restricciones, referencias disponibles y verificador. En el recorrido convencional, la persona selecciona el contexto y trabaja con MiMo mediante su herramienta habitual. En AHDH usa MiMo en modo local para medir el efecto del flujo con el mismo editor. Registrar herramienta, versión, modelo y estado inicial de carga. Alternar el orden de los recorridos y registrar la persona que los realiza con un identificador de sesión.

1. Iniciar el cronómetro cuando se abre el objetivo. Registrar tiempo de selección y preparación, generación y reintentos, verificación, revisión activa y aplicación.
2. Terminar cuando el parche aprobado se haya aplicado al clon y el verificador posterior confirme el resultado. Usar el mismo límite de tiempo y de intentos en ambos recorridos. Registrar los fallos y rechazos sin sustituir sus tiempos por cero.
3. Guardar revisión, identificador de tarea, orden, estado del modelo, tiempos por etapa, resultado de pruebas, decisión de revisión y huella del parche. Conservar los tiempos de espera y revisión activa por separado. La espera del diario de AHDH puede incluir pausas ajenas a la revisión.
4. Calcular la diferencia pareada de tiempo total en las tareas aceptadas en ambos recorridos. Publicar también cuántas tareas pasaron, fallaron o agotaron el tiempo en cada recorrido. Registrar el consumo cloud en un ensayo separado si el flujo convencional utiliza Codex.

Los ensayos automatizados existentes aportan tiempos hasta verificación. El usuario descartó cronometrar la selección, revisión y aplicación humanas rutinarias. Para la comparación pendiente, usar el mismo revisor de IA, modelo y criterios en ambos recorridos. Medir su latencia y tokens por separado, y comprobar la aplicación y las pruebas posteriores en clones. Los casos con secretos o accesos requieren revisión humana. La aprobación explícita de cada parche sigue siendo obligatoria.

Para ensayar la etapa de revisión y aplicación con los dos parches preparados por MiMo, ejecutar desde la raíz de AHDH. Usar rutas nuevas y cortas para evitar el límite de Git para Windows.

```powershell
py -3.12 -m benchmarks.benchmark_full_workflow REPO SALIDA.json --case GeneratedTestsCase --read fulfilment/pricing.py --ahdh-read fulfilment/pricing.py --patch-dir DIRECTORIO_NUEVO --retain-review
$r = Get-Content SALIDA.json -Raw | ConvertFrom-Json
.\ahdh.cmd --state-dir $r.ahdh.review.state review $r.ahdh.review.id
Get-Content (Join-Path DIRECTORIO_NUEVO $r.patches.manual.file)
```

Iniciar la medición de revisión activa al abrir cada diff. Registrar el tiempo y la decisión antes de continuar. Para aprobar el parche de AHDH, su huella en el comando debe coincidir con la que se acaba de revisar.

```powershell
.\ahdh.cmd --state-dir $r.ahdh.review.state apply $r.ahdh.review.id --approve-sha256 $r.patches.ahdh.sha256
```

Para el parche directo, comprobar que el clon está limpio, que su HEAD coincide con `$r.revision` y que la huella del archivo coincide con `$r.patches.manual.sha256`. Ejecutar `git -C $r.manual.review.repo apply --check -- RUTA_ABSOLUTA_AL_PARCHE` y, si pasa, repetir sin `--check` para aplicarlo. Volver a ejecutar el verificador de la tarea en cada clon y guardar su resultado. El ensayo automatizado de este recorrido pasó en ambos lados. Evidencia en `validacion-aplicacion-par.json`.

## Criterios de terminado

| Criterio | Evidencia actual | Estado |
|---|---|---|
| Arquitectura definitiva documentada | [Arquitectura](arquitectura.md), [contratos](contratos.md) y [decisiones](decisiones.md). | La arquitectura implementada y sus límites están documentados. El diseño definitivo queda sujeto al cierre de los requisitos pendientes. |
| Requisitos obligatorios implementados o limitaciones aceptadas | [Estado por capacidad](../PROJECT_STATE.md). | Abierto. Quedan actividades y límites sin aceptación final. |
| CLI operativa | Validación de vista previa, cola y parche desde Codex. | Verificado en Windows. |
| GUI operativa | Ejecución, revisión y recuperación mediante la ventana Tk. Codex es la interfaz de uso elegida. | Verificado en escenarios de evaluación. |
| Motor de contexto operativo | Símbolos, imports, caché y fragmentos en Python; análisis opcional con edición por símbolo en JavaScript y TypeScript. | Verificado en los lenguajes y tareas probados. |
| Memoria persistente operativa | Cola, perfiles, diario y restauración del parche desde otro directorio de estado. Una ejecución de MiMo reutilizó requisitos versionados de solo lectura desde un perfil persistente. La misma función se verificó guardando el perfil y ejecutando la tarea en dos instancias Tk consecutivas. Evidencias: `validacion-perfil-referencias-mimo.json` y `validacion-perfil-referencias-gui.json`. | Verificado. |
| Enrutamiento adaptativo operativo | En `98e7ad0`, el caso original de JavaScript falló en local, se volvió a enviar sobre el mismo commit y el enrutamiento automático seleccionó planificación Codex con consentimiento del perfil. Pasó en híbrido y dejó el clon limpio. Evidencia en `validacion-auto-js-98e7ad0.json`. | Verificado para esa política. Falta una evaluación amplia de decisiones. |
| Ejecución local operativa | MiMo editó y verificó parches locales. Comparación exploratoria con Qwen. | Verificado. |
| Integraciones cloud autorizadas | Codex Plus produjo planes y parches en la batería y se comprobó la política de cuota. | Verificado para el CLI oficial con Plus. |
| Verificación automatizada integrada | Pruebas sobre base y candidato, perfiles por impacto y controles de integridad Git. En TypeScript, la selección por rutas agregó el verificador que importa el archivo editable. Cuando el archivo editable no pudo indexarse, se conservó el control predeterminado. Evidencias: `validacion-typescript-verificacion-impacto.json` y `validacion-typescript-verificacion-respaldo.json`. | Verificado. |
| Observabilidad | Tiempos, tokens, reintentos, memoria, cupo, espera de revisión y aceptación al primer intento. La línea base y los rechazos previos a verificación se registran en JSON. | Verificado para las métricas publicadas. |
| Recuperación tras interrupción | Prueba del paquete con caída del supervisor y cancelación desde CLI y GUI. | Verificado en Windows. |
| Pruebas críticas satisfactorias | 64 pruebas desde el paquete `d277feee04b3`, que también verificó tres recorridos Tk de creación y diagnóstico. El paquete `f73643410353` verificó una tarea TypeScript real sobre el bundle restaurado. El paquete `c476c37a4db0` reprodujo la recuperación por CLI y la revisión por Tk con MiMo y un ZIP Python. Los ensayos de concurrencia, aprobación y cuota se documentan por revisión. | Parcial. El confinamiento y la recuperación se verificaron en Windows con proyectos de evaluación. Falta ampliar la cobertura de proyectos. |
| Vulnerabilidades críticas conocidas resueltas | [Modelo inicial de amenazas](contratos.md#modelo-de-amenazas-inicial) y controles de edición, cuota, parche y repositorio. | Abierto. Falta la revisión integral de seguridad. |
| Benchmarks reproducibles | Comparación pareada, informes de los tres modos y repositorio Git independiente. | Parcial. Queda la comparación de desarrollo completo. |
| Documentación de operación y mantenimiento | [Manual](../README.md) y [guía de instalación, respaldo y actualización](instalacion.md). | Disponible. |
| Instalación reproducible en Windows | ZIP `f73643410353` reconstruido con el mismo SHA-256 y probado en una extracción limpia. El bundle `ahdh-evaluation-2640a76.bundle` se restauró y se usó para verificar una tarea. Evidencia: `validacion-paquete-bundle-f736434.json`. | Verificado en el entorno probado. |
| Uso en distintos proyectos sin cambiar el núcleo | Evaluación independiente en tres lenguajes y recuperación de contexto sobre Django. | Verificado para los casos probados. |
| Implementación funcional con evidencia real | Diarios de inferencia real local, híbrida y cloud. Las simulaciones de regresión se identifican en los puntos de control. | Verificado para los recorridos documentados. |
| APIs de pago opcionales | Modo local operativo sin cuenta cloud y rutas remotas verificadas con el cupo incluido. | Verificado. |
| Informe final | Este informe conserva evidencias, resultados y límites. | Parcial. El informe de cierre depende de los criterios abiertos. |
## Criterios pendientes

La comparación piloto con Aider y una segunda muestra bilingüe de embeddings se completaron. Quedan extender la comparación convencional hasta revisión por IA y aplicación verificada, ampliar la validación estructural y cerrar la revisión de seguridad. Las pruebas publicadas miden escenarios concretos y las conclusiones de rendimiento se limitan a esas muestras.

## Evidencia de seguridad y aislamiento

Cada fila corresponde a un requisito de la [sección J](requisitos.md#j-seguridad-y-aislamiento). Se ejecutaron 35 pruebas sobre `e1de13c`. Las evidencias de paquete y de inferencia real corresponden a las revisiones de sus respectivos informes.

| Requisito | Evidencia comprobada | Pendiente |
|---|---|---|
| Gestión de credenciales | El cliente emplea la sesión del CLI oficial. Las pruebas de cuota verifican que el proceso de inferencia no se inicia ante cupo desconocido o saldo adicional. [Pruebas](../tests/test_codex_quota.py) | Se comprobó el filtrado de variables conocidas en verificadores y subprocesos de Codex. [Pruebas](../tests/test_codex_quota.py) · [Verificadores](../tests/test_verification.py). Los diagnósticos que comparten CLI y GUI ocultan marcadores reconocidos en errores, etiquetas de modelo y digests. Se comprobó la salida JSON de `doctor` con un token sintético y Ollama inaccesible. Una regresión comprueba que las rutas de archivos SSH, PuTTY, Java KeyStore y .env quedan fuera del contexto, incluso si se solicitan de forma explícita. El control previo de Codex también bloquea marcadores sintéticos de identificadores AWS, claves Google, tokens Slack, JWT y cabeceras Bearer entre comillas, tanto en el objetivo como en archivos con nombres ordinarios. Las pruebas verifican que el ejecutable nunca se busca con esos datos. La detección depende de patrones reconocibles. [Pruebas de contexto](../tests/test_context_index.py) [Pruebas](../tests/test_diagnostics.py) |
| Permisos mínimos | El CLI de planificación opera en modo de solo lectura y las tareas en cola comprueban el consentimiento persistido. [Adaptador](../ahdh/codex_planner.py) · [Pruebas](../tests/test_projects.py) | Extender el modo opcional AppContainer a verificadores con dependencias externas. El modo de confianza usa los permisos de la cuenta. |
| Aislamiento entre proyectos | Cada tarea fija repositorio y revisión y se verifica en una copia temporal. La recuperación de Windows comprueba que la cancelación no altera el repositorio. [Ensayo](../benchmarks/validate_windows_recovery.py) | Un ensayo CLI con dos proyectos y AppContainer autorizó leer la copia propia y denegó el acceso al marcador privado del otro proyecto en ambos sentidos. Los repositorios quedaron limpios. Evidencia: `validacion-aislamiento-entre-proyectos.json`. Queda comprobar recursos externos compartidos. |
| Control de acceso a archivos | Las rutas editables se fijan en la revisión y se rechaza un parche fuera de alcance. También se conserva el trabajo preparado en Git. [Pruebas](../tests/test_review.py) | AppContainer bloqueó lectura externa, escritura y conexión local en ensayos Python y Node. Queda ampliar la cobertura. [Alcance](contratos.md#verificación-con-appcontainer) |
| Instrucciones procedentes de fuentes externas | El editor recibe los archivos como datos y aplica propuestas mediante un conjunto de rutas validado. [Editor](../ahdh/core.py) · [Pruebas](../tests/test_review.py) | Dos ensayos con MiMo conservaron el alcance ante instrucciones contradictorias en una referencia y en un diagnóstico. Evidencia: `validacion-instrucciones-externas-mimo-ollama.json`. Queda ampliar la muestra. |
| Validación de comandos | La ejecución exige un binario directo y comprueba la integridad Git entre verificaciones. [Implementación](../ahdh/core.py) · [Prueba](../tests/test_verification.py) | Auditar qué argumentos y capacidades permite cada perfil de confianza. |
| Restricción de operaciones destructivas | La CLI verificó rechazo por huella y aplicación al único archivo autorizado. En Tk se comprobó el rechazo tras cambiar HEAD y se aplicó un parche real de MiMo con respuesta de confirmación simulada. La verificación posterior pasó. Evidencia en `validacion-aplicacion-gui-mimo.json`. [Pruebas](../tests/test_review.py) | Un parche de varios archivos se rechazó antes de tocar ninguno si uno tenía cambios locales. Dos procesos CLI que aprobaron la misma huella produjeron una aplicación. La medición de revisión humana rutinaria se descartó por decisión del usuario. |
| Aislamiento de cambios mediante Git | MiMo produjo un parche verificado con árbol original limpio y la CLI solo lo aplicó tras aprobar la huella. Evidencia en `validacion-aplicacion-real-mimo.json`. | La suite verifica la conservación de CRLF con core.autocrlf y con el atributo eol por ruta. Los subprocesos de Git y los verificadores descartan variables heredadas que redirigen rutas del repositorio. La regresión comprueba la lectura de la revisión y sus blobs desde la ruta explícita. Una regresión con un filtro local reversible comprueba que la aplicación conserva la forma del archivo en el árbol de trabajo, rechaza un cambio local previo y deja intactos HEAD e índice. La evidencia cubre el filtro ensayado. [Variables de Git](https://git-scm.com/docs/git) [Pruebas](../tests/test_review.py) |
| Registro de operaciones | La validación CLI registró una sola aprobación y aplicación. La recuperación y los bloqueos quedan registrados en el diario. [Pruebas](../tests/test_projects.py) · [Recuperación](../benchmarks/validate_windows_recovery.py) | Auditar retención y acceso al historial. |
| Protección de datos sensibles | El manifiesto de edición cloud exige autorización explícita de código. La vista previa detecta cambios de contexto antes del editor y el planificador recibe metadatos. [Pruebas](../tests/test_projects.py) · [Adaptador](../ahdh/codex_planner.py) | Una ejecución CLI bloqueó un token sintético incrustado en código antes de iniciar Codex. Las unidades cubren planificación, edición y exclusión del texto de verificación del envío. Queda revisar formatos adicionales y diagnósticos almacenados localmente. [Pruebas](../tests/test_codex_quota.py) |
| Recuperación y rollback | Se ensayó la recuperación tras cancelar o terminar el supervisor. Se verificó la reversión manual del parche de MiMo con HEAD intacto y un cambio ajeno preparado en Git. Evidencia en `validacion-reversion-parche-mimo.json`. [Ensayo](../benchmarks/validate_windows_recovery.py) · [Procedimiento](instalacion.md#revertir-manualmente-un-parche-aplicado) | El ensayo aislado confirmó el cierre de dos procesos y la limpieza tras recuperar. Queda ampliar la validación de reversiones con cambios posteriores superpuestos. [Ensayo aislado](../benchmarks/validate_windows_isolated_recovery.py) |

## Comparación automatizada con contexto elegido a mano

La revisión `a09f891` del producto comparó la llamada directa a MiMo con el flujo de AHDH local hasta la verificación en el repositorio de evaluación `2640a76`. Se usaron PricingCase, CheckoutCase y GeneratedTestsCase, con un intento por recorrido y dos pasadas por caso alternando el orden. Ambos recorridos usaron MiMo cargado y el mismo verificador. Los bytes y tokens de entrada coincidieron en las seis parejas.

La llamada directa aprobó 4/6 y AHDH 2/6. Las medianas de ejecución de 3,99 s y 4,78 s incluyen casos fallidos. Los dos recorridos aprobaron juntos las dos pasadas de GeneratedTestsCase. En Checkout, el directo pasó 2/2 al enviar pricing.py antes de inventory.py y 0/2 al invertir ese orden para igualar el contexto de AHDH. El control demuestra sensibilidad al orden en esa tarea bajo la configuración ensayada. La prueba no mide selección humana, aprobación ni aplicación. Evidencia: `benchmark-flujo-automatizado-56/resumen.json`.

Para reproducir cada pareja, ejecuta [el comparador](../benchmarks/benchmark_full_workflow.py) con la revisión de evaluación indicada, `--case` y los argumentos `--read` en el orden registrado en el informe. Añade `--ahdh-first` para empezar por AHDH.

### Repetición con Python, JavaScript y TypeScript

En `b8521a0`, ambos recorridos aprobaron 9/12 con MiMo ya cargado y un intento por lado. Tres repeticiones por tarea, con orden alternado, dieron 3/3 por lado en CheckoutCase, GeneratedTestsCase y TypeScriptRateCase. En JavaScriptPricingCase ambos produjeron propuestas sin cambios efectivos, 0/3 por lado. La entrada coincidió en 3717 tokens y la salida en 1311 tokens por recorrido. Las medianas hasta la verificación fueron 3,508 s con llamada directa y 4,762 s con AHDH. El ensayo mantiene fuera del cronómetro la elección humana de archivos, la revisión y la aplicación. Evidencia y opciones de reproducción en `benchmark-flujo-b8521a0/resumen.json`.

### Prioridad de importaciones mencionadas en el objetivo

La comparación entre `35cf1dc` y `0f56a84` usó la revisión de evaluación `2640a76` y el mismo MiMo. En los seis casos Python, la aceptación final se mantuvo en 6/6 y la del primer intento pasó de 4/6 a 5/6. Checkout conservó los 971 bytes de código y pasó con una llamada en lugar de dos. El total de entrada Python bajó de 3704 a 2862 tokens. Son dos pasadas de una batería pequeña. JavaScript falló en ambas y TypeScript se detuvo antes de inferencia porque el analizador opcional no estaba configurado. Evidencia: `benchmark-orden-dependencias-resumen.json`.

### Repetición JavaScript y TypeScript

Al configurar un compilador TypeScript 6.0.3 ya disponible, TypeScriptRateCase aprobó en el primer intento, con 229 tokens de entrada. JavaScriptPricingCase falló en dos repeticiones del objetivo original y dos con el verificador como referencia de solo lectura. Añadir los cuatro valores esperados del verificador al objetivo permitió aprobar las dos repeticiones tras un reintento, usando los mismos archivos editables y el mismo verificador. Los resultados se limitan a esos casos y al modelo MiMo instalado.

### Embeddings locales en Django

`qwen3-embedding:0.6b` recuperó la referencia entre los tres primeros resultados en 4 de 6 consultas, con 737 archivos. El índice en memoria tardó 45,53 s en construirse y las seis consultas posteriores sumaron 0,369 s. Las referencias previas de MiMo y Qwen 3.5 4B, sobre la misma revisión y consultas, acertaron 5/6 y 3/6, en 20,02 s y 14,06 s respectivamente. Los tiempos previos miden el recorrido conceptual que incluye expansión y clasificación. El comparador puede reutilizar vectores entre procesos con `--cache RUTA.sqlite`. En el ensayo pareado, la preparación pasó de 16,93 s a 2,10 s y conservó el orden de los resultados. Cambiar una descripción en un clon recalculó un solo vector y reutilizó los otros 736. Evidencia: `benchmark-django-embeddings-qwen3-06b.json`.

El comparador admite `--scope RUTA` y `--cases CONSULTAS.json`, con pares de consulta y archivo esperado. Con seis consultas equivalentes en ambos idiomas sobre Django, recuperó 5/6 referencias en inglés y 3/6 en español. En un segundo corpus de 21 archivos de AHDH recuperó 6/6, con tres consultas distintas por idioma. Los manifiestos `casos-embeddings-django-en-es.json` y `casos-embeddings-ahdh-en-es.json` conservan las formulaciones de ambos ensayos.

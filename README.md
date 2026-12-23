# Adaptive Hybrid Development Harness

AHDH para Windows. La CLI y la interfaz de escritorio usan el mismo núcleo, historial SQLite y archivos de revisión. Requisitos actuales: Python 3.12 con Tk, Git y Ollama con MiMo 9B disponible localmente.

## Ejecutar una tarea

Ejecuta estos comandos desde la raíz de AHDH con Ollama activo en el puerto indicado por el manifiesto.

```powershell
py -3.12 -m ahdh run C:\ruta\tarea.json
py -3.12 -m ahdh show ID_DE_EJECUCION
py -3.12 -m ahdh gui
```

Ejemplo de manifiesto. La revisión de origen es el HEAD confirmado del repositorio. Usa `symbols` para resolver símbolos de Python o `files` para indicar rutas editables de forma explícita.

```json
{
  "version": 1,
  "repo": "C:/ruta/repositorio",
  "objective": "Incluye 5000 céntimos en el umbral de envío gratuito.",
  "symbols": ["shipping.shipping"],
  "verify": ["py.exe", "-3.12", "-B", "verify.py"],
  "model": "mimo-v2.6:9b",
  "endpoint": "http://127.0.0.1:11434"
}
```

Con `symbols`, los archivos que definen esos símbolos son editables. Con `files`, solo esas rutas son editables. Se pueden combinar para añadir contexto de otros símbolos. Si omites ambos campos, AHDH busca identificadores exactos del objetivo en las definiciones de Python y pide un nombre cualificado si hay ambigüedad.

La resolución incorpora dependencias locales mediante imports estáticos de Python, incluidos imports relativos, paquetes con raíz `src/` y dependencias transitivas. Cada ruta se envía una vez. Los imports agregan contexto de solo lectura y cada archivo registra su procedencia junto con su hash. La GUI muestra esa información en **Contexto** y la CLI la devuelve con `show`. La selección usa un máximo de 16 000 bytes, 32 archivos de contexto y ocho editables. La lectura automática cubre archivos Python UTF-8 de hasta 12 000 bytes. Los imports dinámicos y otros lenguajes se pueden atender con rutas explícitas.

Usa manifiestos y repositorios de confianza. AHDH ejecuta el verificador con los permisos del usuario, dentro de una copia de trabajo temporal. La copia aísla cambios de Git, pero por sí sola no confina el acceso de un ejecutable al equipo. El comando de verificación lo elige el usuario. La respuesta del modelo solo aporta texto de reemplazo en los archivos autorizados.

La ejecución compara la verificación antes y después y registra estados, métricas y diff en `.ahdh`. `review` indica que la propuesta existe y pasó la comprobación. El parche queda pendiente hasta que apruebes su aplicación. AHDH comprueba la huella exacta, el commit Git de origen y los cambios locales en los archivos del parche antes de escribir.

## Construcción por dependencias

1. Núcleo de tareas, repositorio aislado, selección explícita, adaptador Ollama, verificación, historial, CLI y GUI.
2. Selección Python por símbolos y dependencias con presupuesto. Quedan la política de proyectos, la caché incremental y otros analizadores de lenguajes.
3. Enrutamiento local e híbrido, integración de Codex con sesión de ChatGPT, control de cuota y permisos de red, diagnósticos estructurados y reintentos.
4. Revisión y aplicación explícita del parche con control de revisión. Incluye cancelación y recuperación de tareas. Incluye cola persistente y ejecución serial. Quedan las migraciones de estado, la distribución de escritorio y la validación integral.

El repositorio de evaluación vive fuera del producto. La línea de base comparativa se mantiene como evidencia de la Fase 00. Consulta el [diseño de referencia](docs/arquitectura.md).



## Usar Codex Plus como planificador

Agrega `"planner": "codex-plus"` al manifiesto y conserva `"model": "mimo-v2.6:9b"`. Omite `planner` o usa `"planner": "local"` para mantener todo el trabajo en el equipo.

El modo híbrido envía a Codex el objetivo y las rutas relativas seleccionadas con el motivo de inclusión y el permiso de edición. Revisa esos campos antes de activar el modo para un proyecto. Los archivos fuente se incluyen una sola vez en la petición local a MiMo, junto con la instrucción devuelta por Codex. Los archivos de dependencia mantienen el permiso de solo lectura. En la GUI el resultado aparece en **Plan** y en la CLI se consulta con `show`.

AHDH reutiliza el inicio de sesión de Codex CLI con ChatGPT Plus. Verifica el tipo de cuenta, las ventanas de cuota y la ausencia de créditos de pago antes de cada plan. Si alguna comprobación falla, el trabajo queda en `planner_blocked`. La integración no realiza compras, no inicia una sesión de API y no cambia tu configuración habitual de Codex. La planificación se ejecuta en una carpeta temporal con las herramientas de ejecución y búsqueda deshabilitadas.

## Revisar y aplicar un parche

En la terminal, usa el identificador de una ejecución con estado `review`.

```powershell
py -3.12 -m ahdh review ID_DE_EJECUCION
py -3.12 -m ahdh apply ID_DE_EJECUCION --approve-sha256 HUELLA_MOSTRADA_POR_REVIEW
```

En la GUI, revisa **Cambios para revisar** y elige **Aprobar y aplicar…**.
Para recuperar otra ejecución, usa **Abrir revisión…** e introduce su identificador.
La confirmación muestra el repositorio, el commit Git y la huella del parche.

La aplicación modifica el directorio de trabajo. El índice y el historial de Git se conservan.
Si HEAD cambió, si el parche fue alterado o si los archivos afectados tienen cambios locales,
AHDH rechaza la aplicación y guarda el motivo en el historial.


## Cancelar y recuperar tareas

La CLI muestra el identificador de ejecución al comenzar. Pulsa Ctrl+C en esa terminal o cancela por identificador desde otra terminal. En la GUI, usa **Cancelar tarea**.

```powershell
py -3.12 -m ahdh cancel ID_DE_EJECUCION
py -3.12 -m ahdh recover ID_DE_EJECUCION
```

La cancelación detiene el trabajador de AHDH y los procesos que lanzó en Windows. El servidor de Ollama es un servicio externo y conserva su propio ciclo de vida. La copia temporal Git se limpia y un parche generado antes de cancelar queda fuera del flujo de aprobación.

**Recuperar tarea…** en la GUI y `recover` en la CLI crean una nueva ejecución con el manifiesto guardado, ligada a la revisión original y a su historial. Si el directorio de trabajo ya apunta a otro commit, crea una tarea nueva. Se vuelven a ejecutar la copia y la verificación. Si ya hay un plan de Codex y la selección de contexto coincide, la recuperación reutiliza ese plan. El nuevo parche requiere su propia aprobación.

Windows puede enviar un alias de ejecución a un proceso intermediario ajeno a la tarea.
AHDH resuelve `py.exe -3.x` mediante el registro a un Python instalado cuando `py.exe` es un alias.
Para otros alias, especifica el ejecutable nativo del verificador en el manifiesto.


## Cola de tareas

```powershell
py -3.12 -m ahdh enqueue C:uta	area.json
py -3.12 -m ahdh queue
py -3.12 -m ahdh work
```

`enqueue` guarda la tarea sin iniciar un proceso. `work` procesa las tareas pendientes en orden de llegada y termina al vaciarse la cola. `run` añade su manifiesto a la misma cola y espera el resultado de esa tarea. Conserva el mismo `--state-dir` para compartir la cola y el historial entre la CLI y la GUI.

El manifiesto admite `"depends_on": ["ID_DE_TAREA"]` y el formulario ofrece **Dependencias de tareas**. Los identificadores deben corresponder a tareas anteriores en el mismo diario. La tarea espera hasta que cada requisito tenga una verificación satisfactoria (`review` o `checked`). Un requisito fallido termina la tarea dependiente con `dependency_failed`. `run` y `check` pueden devolver `queued` con salida 1 si aún esperan requisitos; `work` procesa las tareas disponibles. La revisión de Git queda fijada al encolar. Si una tarea necesita el código de un parche anterior, aprueba y confirma ese parche antes de encolar la nueva tarea.

En la GUI, **Añadir a cola** guarda el manifiesto. En la pestaña **Cola**, **Procesar cola** inicia el procesamiento, **Cancelar seleccionada** cancela la tarea elegida y el doble clic abre su revisión. **Ejecutar** añade el manifiesto y espera su resultado respetando el orden de la cola.

Un bloqueo compartido por los procesos de AHDH de la misma sesión de Windows permite ejecutar una tarea cada vez, incluso si hay dos trabajadores abiertos. Cada tarea guarda el HEAD del envío y edita una copia Git independiente. Si HEAD cambia antes de que le toque el turno, la tarea queda obsoleta. Las propuestas aprobadas se siguen aplicando por separado, con comprobación del commit y de los cambios locales afectados.

## Reintentos de verificación

El manifiesto admite `"max_attempts": 2` por defecto. El valor cuenta el primer intento y puede ir de 1 a 4. Con 1 se desactiva el reintento.

Si el comando de verificación termina con error, MiMo recibe la versión candidata de cada archivo una sola vez, la instrucción original y el último diagnóstico de pruebas (hasta 3000 bytes). Se conserva el plan ya obtenido de Codex. Las dependencias siguen siendo de solo lectura y cada intento se comprueba en un directorio de trabajo limpio y aislado.

En la GUI, **Verificación** muestra los intentos y la salida de pruebas. En la CLI, `show ID` muestra los eventos `attempt_verification`. Al agotarse el límite, el estado es `verification_failed` y el último parche queda disponible para diagnóstico sin opción de aprobarlo. Si pasa, el parche queda pendiente de la aprobación habitual.

En el modo de edición con Codex Plus, el reintento recibe el código de salida del verificador. La salida completa se conserva en el historial local.

## Métricas por tarea

```powershell
py -3.12 -m ahdh metrics ID_LOCAL ID_HIBRIDO
py -3.12 -m ahdh metrics --json ID_LOCAL ID_HIBRIDO
```

En la GUI, **Métricas** muestra los datos de la revisión abierta. Para comparar, selecciona varias tareas en **Cola** y pulsa **Comparar métricas**.

El tiempo de cola va desde el envío hasta que se despacha la tarea. El tiempo activo incluye la preparación, los modelos, la verificación y la limpieza. También se muestran los tiempos de Codex, MiMo y pruebas por separado. Los tokens son los conteos de entrada y salida reportados por cada modelo. El JSON presenta el detalle por etapa, incluidas las lecturas de caché cuando el modelo las devuelve y el resultado de cada intento de verificación. Si una ejecución antigua carece de una medición, se muestra sin dato. Un plan recuperado no suma otra llamada ni tokens de Codex.

El análisis estructural Python se guarda en `context-index.sqlite` por blob Git y versión del analizador. Al cambiar una revisión se reanalizan los blobs nuevos y se vuelven a resolver las rutas e imports relativos. El evento de contexto muestra cuántos blobs se leyeron y cuántos se reutilizaron.
Las dependencias Python que no caben completas pueden entrar como fragmentos de solo lectura de definiciones importadas. El contexto registra los rangos de líneas y la huella del archivo original.

## Proyectos guardados

`py -3.12 -m ahdh project-add perfil.json` registra un perfil. `projects` lista los perfiles y `project-add --replace` actualiza uno explícitamente. En la GUI, usa **Proyectos** para editar y guardar el mismo JSON.

Ejemplo de perfil: `{"name":"demo","repo":"C:/dev/demo","verify":["py.exe","-3.12","-B","verify.py"],"planner":"local","allow_cloud":false}`. Los perfiles aceptan también `model`, `endpoint` y `max_attempts`. Seleccionar `codex-plus` requiere `allow_cloud: true`.

Para una tarea, usa `{"version":1,"project":"demo","objective":"Corrige el error","files":["shipping.py"]}`. La tarea hereda la configuración del proyecto al entrar en cola. Los cambios posteriores al perfil se aplican a nuevas tareas.

### Enrutamiento de un perfil

Con `"planner":"auto"`, AHDH comienza en local. Puede elegir Codex Plus al volver a enviar la misma tarea sobre el mismo commit si el último resultado local comparable falló la verificación y el perfil tiene `"allow_cloud":true`. Un fallo comparable del modo híbrido evita volver a escalar automáticamente. Los cambios de modelo, endpoint, verificador, presupuesto o alcance hacen que el historial deje de ser comparable. `queue` y `show ID` muestran la decisión y las ejecuciones en las que se basó. La recuperación conserva la decisión original.

## Búsqueda semántica local

`py -3.12 -m ahdh search C:/dev/repo "cuánto cuesta mandar un paquete" --scope src` clasifica candidatos Python comprometidos en Git. En la GUI, **Búsqueda** utiliza el modelo y endpoint de un perfil guardado. Usa `.` para abarcar todo el repositorio y un ámbito más acotado para archivos que podrían quedar fuera del catálogo.

AHDH preselecciona hasta 12 archivos por coincidencias léxicas en las rutas. El modelo local clasifica sus rutas, símbolos y descripciones de módulo. La salida registra el commit, la huella del modelo y cuántos candidatos se clasificaron. Esta búsqueda exploratoria requiere Ollama en loopback y comparte el bloqueo de ejecución de AHDH. Los resultados se pueden incorporar a una tarea mediante sus archivos o símbolos.

Para incluir recuperación semántica en una tarea, añade `"semantic_scope": "src"` al JSON de entrada compartido por CLI y GUI. Usa `"."` para todo el repositorio. La descripción de la tarea debe ocupar como máximo 1800 bytes en UTF-8 con esta opción. MiMo clasifica los candidatos de la revisión fijada y agrega hasta tres archivos de solo lectura al contexto, dentro del presupuesto existente. El diario registra la revisión, el modelo, los tokens y los archivos añadidos.

La búsqueda reutiliza el índice local de símbolos y documentación del código. En ámbitos con más de doce archivos elegibles, MiMo genera términos de búsqueda en inglés y después clasifica hasta doce candidatos. La respuesta incluye el catálogo presentado al modelo y el total de tokens de ambas llamadas. El índice se reconstruye de forma incremental cuando cambian los blobs de Git.

Las métricas por tarea muestran el total de MiMo y el desglose de búsqueda semántica. En JSON, `mimo_editor` conserva la medición de edición y `mimo_search` incluye el tiempo de recuperación, clasificación y preparación del contexto. Las llamadas de búsqueda no cuentan como reintentos de edición. Un asterisco indica que faltan conteos de tokens.

Las métricas muestran el pico de memoria comprometida del proceso de trabajo y sus descendientes, medido por Windows. El JSON lo publica en bytes como `resources.worker_peak_commit_bytes`. Ollama funciona como servicio separado, por lo que su memoria y la VRAM quedan fuera del alcance de este contador. Las tareas anteriores a esta medición muestran el valor como ausente.

La columna de VRAM muestra el mayor valor de memoria residente que Ollama informó para el modelo después de las propuestas de edición. Se identifica el modelo por su digest y se registra el número de muestras. El valor describe la residencia del modelo en el servicio compartido. El pico transitorio durante la generación y la memoria total de la GPU quedan fuera de esta medición.

### Perfiles de verificación

En el JSON del proyecto, `verify` es el comando predeterminado. Añade `verification_profiles` para guardar secuencias de controles. Por ejemplo:

```json
{
  "name": "envios",
  "repo": "C:/dev/envios",
  "verify": ["py.exe", "-3.12", "-m", "unittest", "tests.test_unit"],
  "verification_profiles": {
    "contratos": [
      ["py.exe", "-3.12", "-m", "unittest", "tests.test_unit"],
      ["py.exe", "-3.12", "-m", "unittest", "tests.test_contracts"]
    ]
  }
}
```

En el manifiesto añade `"project": "envios"` y `"verification_profile": "contratos"`. La CLI y la GUI leen el mismo manifiesto. La cola fija los comandos al recibir la tarea. AHDH los ejecuta en el orden declarado y detiene la secuencia de ese intento tras el primer fallo.

Para seleccionar los controles automáticamente, añade al proyecto `"verification_paths": {"contratos": ["src/envios", "src/tarifa.py"]}`. Una ruta puede identificar un archivo o un prefijo de directorio. AHDH usa los archivos editables de la revisión encolada, incluidos los resueltos por símbolo. Combina los perfiles coincidentes, deduplica los comandos idénticos y conserva el comando por defecto cuando algún archivo editable queda sin regla. Una elección explícita mediante `verification_profile` tiene prioridad.

Las reglas de verificación también se aplican a los módulos Python que consumen los archivos editables mediante imports estáticos directos o transitivos de la revisión fijada. El diario enumera los consumidores que motivaron la decisión. Si queda un archivo editable o consumidor sin regla, los controles elegidos se complementan con la verificación predeterminada.

### Edición exclusivamente cloud

Con `"editor": "codex-plus"` y `"allow_cloud_source": true` puedes autorizar el envío del contexto de código seleccionado al CLI oficial de Codex. Estas opciones se configuran en el manifiesto directo o en el perfil guardado del proyecto. Usa `"planner": "local"` y omite `semantic_scope` en este modo. AHDH comprueba la sesión Plus, el cupo incluido y la ausencia de créditos de pago antes de cada llamada. La verificación, el parche y la aprobación se gestionan en el equipo local; la columna Codex registra el consumo de edición.

### Usar AHDH desde Codex

Abre en Codex el repositorio que quieres trabajar y señala el manifiesto de AHDH o indica el proyecto, objetivo, archivos o símbolos y los controles de verificación. Por ejemplo:

> Ejecuta esta tarea con AHDH en modo local. Muéstrame el resultado de las pruebas, el parche y su SHA-256. Espera mi aprobación antes de aplicarlo.

Codex puede invocar `C:\dev\AHDH\ahdh.cmd` desde el repositorio que tengas abierto. Usa el mismo `--state-dir` para ejecutar, consultar y aprobar. Para una tarea aprobada, indica el identificador de ejecución y la huella que revisaste. AHDH comprueba la huella y la revisión Git antes de aplicar. El modo local usa MiMo para editar; el planificador remoto y el envío de código tienen autorizaciones separadas en el manifiesto o perfil.

Las métricas de contexto distinguen los bytes seleccionados de los preparados para el editor y los repetidos en intentos posteriores. Se considera repetido el contenido idéntico de la misma ruta dentro de una tarea. Se mide el código sin el envoltorio JSON y antes de enviar la petición, por lo que un intento interrumpido puede aparecer como preparado. Este contador es independiente de los tokens y del uso de caché del proveedor.

La comparación de selección manual y automática se puede repetir con `py -3.12 -m benchmarks.benchmark_manual_context REPO SALIDA.json --case GeneratedTestsCase --read fulfilment/pricing.py --pairs 2`. El comando usa el mismo editor MiMo y verificador en ambos lados, en copias separadas. Alterna el orden de las variantes y registra una edición por lado. Ten Ollama activo y usa `--endpoint` si escucha en otro puerto local.

Antes de lanzar una tarea desde Codex, `ahdh.cmd doctor` comprueba Git y si el modelo configurado está disponible en Ollama local. Indica `--endpoint` o `--model` si usas otros valores. Añade `--codex` para consultar la cuenta Plus y el cupo incluido. El diagnóstico devuelve JSON y un código distinto de cero si alguna comprobación falla. La consulta no ejecuta inferencia ni crea un diario de tareas.

Usa `doctor --mode cloud` si la tarea será exclusivamente con Codex Plus. En ese modo, el diagnóstico puede pasar con Ollama apagado. Para comprobar ambos servicios usa `doctor --mode hybrid`.

Antes de lanzar una tarea desde Codex, usa `ahdh.cmd preview RUTA_AL_MANIFIESTO` para consultar la revisión, el alcance editable, el contexto estructural y los controles seleccionados. La vista previa muestra el enrutamiento que corresponde al estado actual. Una tarea posterior vuelve a resolver la decisión al encolarse. La búsqueda semántica, cuando se configura, se ejecuta durante la tarea.

Usa `run --expect-revision HASH MANIFIESTO` o `enqueue --expect-revision HASH MANIFIESTO` con la revisión completa que devuelve la vista previa. Si HEAD cambió, AHDH rechaza la tarea antes de encolarla. La selección de reglas y el enrutamiento siguen evaluándose con la configuración y el historial vigentes al encolar.

Para exigir que el encolado coincida con la vista previa, usa `run --expect-preview HUELLA MANIFIESTO` o `enqueue --expect-preview HUELLA MANIFIESTO` con el campo `sha256` que devuelve `preview`. AHDH vuelve a calcular la huella de la tarea resuelta y la vista previa antes de encolar. Si cambió el objetivo, el alcance estructural, la revisión, el modo o los controles, genera una nueva vista previa. La búsqueda semántica se resuelve durante la ejecución.

Para reproducir el recorrido de prueba desde Codex con un manifiesto de evaluación limpio, ejecuta `py -3.12 -m benchmarks.validate_codex_workflow RUTA_AHDH MANIFIESTO ESTADO_NUEVO`. El comando usa la huella de la vista previa al ejecutar y comprueba la huella del parche en la salida de `review`. El directorio de estado queda disponible para consultar el resultado. El parche queda pendiente de aprobación.

### Contexto de JavaScript y TypeScript

Para activar el analizador opcional, define `AHDH_TYPESCRIPT` en la sesión que ejecuta AHDH con la ruta absoluta a un `typescript.js` instalado y de confianza. AHDH utiliza Node.js para analizar los blobs de Git. Puedes declarar símbolos de nivel superior en `symbols`. Los imports y las reexportaciones estáticas relativas pueden añadir contexto de solo lectura. Los aliases de `tsconfig`, CommonJS y los imports dinámicos siguen fuera del alcance del analizador.

Para incorporar un contrato o una decisión técnica, cita su ruta relativa exacta en el objetivo, por ejemplo `docs/ADR-001.md`. AHDH incorpora documentos versionados `.md` y `.rst` con rutas sin espacios dentro del presupuesto de contexto. La vista previa muestra la referencia como `objective_document` de solo lectura. Para rutas con espacios, usa el campo `read_only` del manifiesto o perfil.

Para registrar trazabilidad explícita de requisitos, declara un mapa de identificador a documento versionado en el manifiesto o perfil:

```json
{
  "requirements": {
    "REQ-001": "docs/requirements.md",
    "REQ-002": "docs/requirements.md"
  }
}
```

El objetivo puede mencionar los identificadores. AHDH añade las rutas obligatorias como referencias de solo lectura y guarda el mapa en la vista previa y el diario. Varios identificadores del mismo archivo comparten una sola copia de contexto. La huella del documento figura entre los archivos seleccionados y el resultado de las pruebas se conserva en la misma ejecución.

Añade `read_only` al manifiesto para incluir hasta ocho archivos de referencia de la revisión fijada. Por ejemplo, `"read_only": ["fulfilment/pricing.py"]` aporta el módulo a una tarea de generación de pruebas. Las referencias consumen el mismo presupuesto de contexto y quedan fuera del alcance editable. También puedes guardar `read_only` en el perfil del proyecto para reutilizar requisitos, contratos o decisiones versionados. La lista se hereda si el manifiesto omite el campo. Una lista explícita lo sustituye para esa tarea. Usa `[]` si la tarea necesita editar una de las referencias del perfil o prescindir de ellas.

Las métricas JSON de Codex incluyen `quota_snapshots` cuando el diario contiene una lectura previa a la llamada. Cada lectura indica la etapa y los porcentajes de las ventanas del proveedor. Son lecturas de la cuenta en ese momento; no se atribuye su variación a una sola tarea.

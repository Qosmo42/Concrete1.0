# Instalación y mantenimiento de AHDH en Windows

## Instalar y arrancar

1. Comprueba que `py -3.12 --version` y `git --version` funcionan. Para editar con un modelo local, instala Ollama según su documentación oficial y configura la opción `endpoint` del proyecto. El planificador Codex Plus es opcional.
2. Si recibiste el archivo ZIP, compara su huella mediante `Get-FileHash -Algorithm SHA256 -LiteralPath RUTA_AL_ZIP` con el archivo `.sha256` publicado junto al binario.
3. Extrae el ZIP en una carpeta de tu elección. Para conservar el historial entre versiones, elige una carpeta persistente separada y pásala en todos los comandos mediante `--state-dir`.

Desde PowerShell, sustituye las rutas del ejemplo:

```powershell
& 'C:\Apps\AHDH\ahdh.cmd' --state-dir 'C:\Datos\AHDH' --help
& 'C:\Apps\AHDH\ahdh.cmd' --state-dir 'C:\Datos\AHDH' gui
```

La distribución utiliza las dependencias disponibles en el equipo. La aplicación puede registrarse y consultar la cola sin una cuenta de Codex. Usa una ruta de estado corta, como `C:\Datos\AHDH`. En rutas de estado muy anidadas, Git para Windows puede rechazar la copia de trabajo interna con `$GIT_DIR too big` incluso con rutas largas activadas. Consulta el [manual de uso](../README.md) para añadir perfiles, encolar, cancelar, recuperar y revisar parches.

En la ventana de AHDH, abre **Estado** y pulsa **Comprobar entorno** para ver Git, Python y la disponibilidad del modelo local. Puedes elegir un proyecto para consultar su configuración o activar **Consultar ChatGPT Plus** para ver el cupo incluido. La consulta de estado no solicita inferencia.

Para iniciar una tarea desde la GUI, guarda un perfil en **Proyectos** y selecciónalo en **Nueva tarea**. Escribe el objetivo y, si quieres acotar el cambio, indica archivos editables o símbolos. **Intentos máximos** permite usar un límite inferior al del perfil. En un manifiesto con perfil, el mismo campo se llama `max_attempts`. Al dejarlo vacío se usa el límite del perfil. Puedes abrir **Vista previa** para consultar la revisión Git, el alcance editable y las referencias en **Contexto**. La pestaña **Dependencias** muestra qué importaciones aportaron contexto y qué perfiles de verificación se eligieron. Vuelve a **Nueva tarea** y pulsa **Añadir tarea a cola** y luego **Procesar cola**. Si cambian la tarea, la revisión o la configuración que viste, vuelve a generar la vista previa. También puedes abrir un manifiesto JSON existente desde la barra superior.

## Limitar el tiempo activo de una tarea

El campo opcional `max_seconds` del manifiesto o perfil fija un plazo en segundos enteros positivos. Una tarea basada en un perfil con plazo puede establecer un valor inferior o igual. En la ventana, **Plazo activo (s, opcional)** permite fijarlo al crear una tarea.

El supervisor mide el plazo desde la salida de la cola y termina el proceso trabajador y sus descendientes cuando se agota. El historial registra `timed_out` (plazo agotado), permite recuperar la tarea y conserva el repositorio original. El plazo no incluye la espera en cola ni la revisión posterior. Ollama es un servicio externo al grupo de procesos del trabajador.

## Actualizar y volver a una versión anterior

Detén el procesamiento y cierra las interfaces. Conserva la carpeta de la versión anterior y haz una copia de la carpeta de estado. Extrae la versión nueva en otra carpeta y arráncala con el mismo `--state-dir`. Comprueba `queue` y `projects`. Si necesitas volver atrás después de que una versión cambie el esquema de estado, conserva la carpeta de estado nueva y restaura la copia previa en otra ruta antes de iniciar la versión anterior. Comprueba las tareas que se hayan ejecutado desde la copia antes de volver a encolarlas.

## Construir la distribución

En una copia Git del producto:

```powershell
.\build-release.ps1 -OutputDirectory 'C:\Distribuciones\AHDH'
```

El ZIP se construye a partir del commit indicado y tiene un comprobante SHA-256. El estado operativo, los resultados y las credenciales se gestionan fuera del paquete.

## Pedir una revisión a Codex

Abre un parche verificado y pulsa **Revisar con IA…**. Confirma el envío del objetivo, el diff y el resultado de verificación. El resultado incluye el estado aprobado del parche y, cuando existe, el código de salida de la revisión base. La salida de las pruebas se conserva en el diario local. En la CLI, la confirmación es explícita:

```powershell
py -3.12 -m ahdh review-ai ID --allow-cloud-source
```

AHDH solicita GPT-6.3 Astra con tu sesión ChatGPT Plus y aplica la comprobación de cuota previa. La revisión guarda observaciones, consumo y huella del parche en el historial. Repetirla para la misma ejecución y huella recupera el informe guardado. La aplicación del parche sigue requiriendo aprobación humana. [Modelos de Codex](https://learn.chatgpt.com/docs/models)

## Verificar una revisión desde CI

Indica el perfil y las rutas o símbolos afectados en un manifiesto de tarea. Fija el commit que el sistema de CI acaba de comprobar:

```powershell
$revision = git rev-parse HEAD
py -3.12 -m ahdh --state-dir 'C:\Datos\AHDH-ci' check tarea.json --expect-revision $revision
```

`check` selecciona los controles por los mismos perfiles y reglas que el flujo de edición. Ejecuta las pruebas en una copia del commit con el aislamiento configurado. Registra el resultado en el diario y devuelve 0 si los controles pasan, 1 si fallan y 2 ante un error de entrada como una revisión distinta. El comando ejecuta únicamente su comprobación, usa cero llamadas a MiMo o Codex y no genera parches. Las ediciones pendientes siguen en cola. La plataforma de CI debe preparar el manifiesto con sus rutas afectadas.

Para reproducir el ensayo con el ZIP extraído, ejecuta desde una copia Git del producto con Python 3.12, Git y Node disponibles.

```powershell
py -3.12 -m benchmarks.validate_packaged_ci 'C:\Apps\AHDH' 'C:\Evaluacion\ahdh-evaluation-2640a76.bundle' 'C:\Evaluacion\resultado-ci.json'
```

El ensayo restaura el bundle en una carpeta temporal. Comprueba los códigos 1 en la revisión original, 2 al exigir una revisión anterior y 0 tras aplicar una corrección sintética en el clon. El JSON conserva las métricas de los dos controles ejecutados.

## Comprobar un respaldo


Cierra AHDH y asegúrate de que la cola ha terminado o se ha cancelado antes de copiar la carpeta de estado. Copia la carpeta completa, incluidos `history.sqlite` y `artifacts`, en una ruta nueva. Los repositorios de los proyectos se respaldan por separado y las revisiones registradas siguen apuntando a sus rutas originales.

Arranca el ejecutable con `--state-dir` apuntando a la copia. Comprueba `queue` y `projects`. Si hay un parche pendiente, consulta `review ID` y compara la huella SHA-256 con la del estado original. Antes de reanudar la cola desde una copia, comprueba qué cambios llegaron al repositorio después de crear el respaldo.

## Repetir la prueba de recuperación

Desde una copia Git del producto, indica la ruta de un paquete extraído y una carpeta para conservar la evidencia:

```powershell
py -3.12 -m benchmarks.validate_windows_recovery 'C:\Apps\AHDH' 'C:\Datos\AHDH-evidencias'
```

La prueba necesita Ollama y MiMo disponibles localmente. Abre un servicio de prueba en un puerto local y crea repositorios sintéticos. La ejecución comprueba cancelación desde CLI y GUI, terminación del supervisor, cierre de procesos descendientes y recuperación hasta obtener un parche verificado. Cierra el resto de ejecuciones de AHDH antes de iniciarla, ya que el turno de ejecución se comparte en Windows.

Para repetir la prueba con un verificador Python aislado en AppContainer, ejecuta desde la copia Git:

```powershell
py -3.12 -m benchmarks.validate_windows_isolated_recovery 'C:\Datos\AHDH-evidencias\caida-appcontainer.json'
```

Usa un nombre de informe nuevo en una carpeta existente. La prueba necesita MiMo disponible en Ollama. Detiene el supervisor de la tarea de evaluación, comprueba el cierre del verificador y su hijo, recupera el parche hasta revisión y comprueba la limpieza del repositorio y el perfil temporal.

## Revertir manualmente un parche aplicado

Este procedimiento se verificó para un parche aplicado al directorio de trabajo, con HEAD todavía en la revisión aprobada y sin cambios posteriores en las rutas del parche. Obtén la revisión y el SHA-256 de `ahdh show ID` y asigna a `$parche` la ruta absoluta de `artifacts\ID.patch` en el directorio de estado.

Desde el repositorio, verifica que `git rev-parse HEAD` coincide con la revisión aprobada y que `Get-FileHash -Algorithm SHA256 $parche` coincide con la huella registrada. Revisa `git diff` y `git diff --cached` para las rutas afectadas. Continúa únicamente si el parche es todo el cambio de trabajo en esas rutas y el índice no contiene cambios en ellas.

```powershell
git apply --reverse --check -- $parche
if ($LASTEXITCODE -eq 0) { git apply --reverse -- $parche }
```

Comprueba luego `git status --short` y `git diff`. Si HEAD cambió, el parche ya se confirmó mediante un commit o hay trabajo adicional en esas rutas, este procedimiento requiere revisar el historial y los cambios antes de operar. El diario de AHDH conserva el evento histórico de aplicación.

Si el parche ya se guardó en un commit propio, identifica ese commit y revisa su diff y los cambios posteriores. El procedimiento validado para un árbol limpio y sin cambios posteriores superpuestos es `git revert ID_DEL_COMMIT`. Git registra la reversión mediante un nuevo commit. Si se producen conflictos, revisa los archivos afectados antes de continuar. El ensayo restauró el archivo del parche y conservó un commit posterior e independiente de documentación.

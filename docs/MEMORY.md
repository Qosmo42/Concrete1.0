# Memoria bajo control del usuario

```mermaid
flowchart LR
 T[Turno] --> W[Trabajo en RAM]
 W -->|Cierre| X[Descartar]
 T -->|Orden explícita| F[Ficha con origen y fecha UTC]
 F --> DB[(SQLite)]
 DB -->|Consulta por clave| R[Respuesta]
 DB -->|Corrección| U[Actualizar la misma fila]
 DB -->|Olvido| D[Borrar fila e índice de clave]
```

La memoria de trabajo guarda hasta cuatro intercambios en RAM y se limpia al manejar memoria. La semántica admite hechos declarados. Las preferencias son fichas consultables, todavía sin aplicación automática. No se deducen hechos de una conversación. Una declaración de usuario no equivale a una experiencia verificada.

La clave primaria impide duplicados. Se adquiere bloqueo de escritura antes de consultar, se verifica dentro de la transacción y se responde tras el commit. Una contradicción exige corrección explícita. Con varias fichas se exige la clave para corregir. La frase natural de corrección solo apunta a app. Usar /listar para revisar procedencia y antigüedad. Pendientes caducidad por dominio, episodios autorizados, procedimientos versionados, inferencias separadas y evidencias con verificador externo.

SQLite sustituye archivos sueltos por transacciones y restricciones locales. [secure_delete](https://sqlite.org/pragma.html#pragma_secure_delete) y ausencia de historial reducen restos en la base activa. La prueba busca el nombre eliminado en bytes del archivo. No garantiza borrado físico de SSD, copias, terminal ni registros de otros procesos. Base y exportación son texto sin cifrado lógico. El WAV temporal se elimina al terminar normalmente. Importar solo copias propias, pues pueden reintroducir datos olvidados y el origen declarado no se autentica. Se rechazan colisiones sin sobrescribir. Para búsqueda aproximada futura ver RESEARCH.

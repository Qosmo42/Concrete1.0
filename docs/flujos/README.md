# Flujos del producto

Cada flujo tiene un diagrama y las reglas que lo gobiernan. Las reglas viven en `packages/domain` (puras, sin base ni cola) y cada una tiene su prueba al lado. Los diagramas se leen en cualquier visor de Mermaid.

- [00 · Estados de la consulta](00-estados-de-la-consulta.md)
- [01 · Recepción de un mensaje](01-recepcion-de-un-mensaje.md)
- [02 · Alta y validación](02-alta-y-validacion.md)
- [03 · Derivación y escalamiento](03-derivacion-y-escalamiento.md)
- [04 · Aviso a un grupo](04-aviso-a-un-grupo.md)
- [05 · Cambio de número](05-cambio-de-numero.md)

Todo se calcula en UTC y se muestra en la zona horaria de cada organización (`organizaciones.zona_horaria`). Los nombres de las personas ("afiliado", "socio", etc.) son etiquetas configurables (`etiquetas_ui`); en el código la entidad es `afiliados`.

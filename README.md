# Panel de avisos por WhatsApp

Página para enviar avisos a proveedores y encargos a compañeros por WhatsApp, con registro de cada paso.
Funciona solo con GitHub: la página se publica con GitHub Pages y los datos se guardan en un repositorio **privado** aparte.

**Este repositorio es público y no contiene datos.** Teléfonos, comunidades y avisos están en el repositorio privado de datos,
y la página solo los ve quien tenga una clave de acceso a ese repositorio.

## Cómo se usa

1. **Nuevo aviso**: elige proveedor y comunidad, escribe la incidencia y pulsa ENVIAR. Se guarda con un código (AV-0001…)
   y se abre WhatsApp con el mensaje escrito. Lo envías desde tu WhatsApp.
2. **Cuando el proveedor conteste**, abre el aviso y pega su respuesta en «Respuesta de…». Si dice OK, vale o 👍, pasa a
   «En curso»; si dice RESUELTO, HECHO o SI, pasa a «Resuelto». Cualquier otra cosa queda guardada como respuesta.
3. **Recordatorios**: los avisos sin novedades en 3 días salen arriba en «Pendientes de recordatorio». «Recordar» abre
   WhatsApp con el mensaje «¿Está resuelto? Responda SI o NO» y lo apunta en el historial.
4. **Encargos**: «A un compañero» manda el encargo por WhatsApp a uno de los cuatro compañeros.
5. **Proveedores**: en la pestaña Proveedores se dan de alta con nombre y WhatsApp.

## Trazabilidad

Cada acción (alta, envío, respuesta, cambio de estado, nota, recordatorio) se guarda en el aviso con fecha y autor,
y además es un commit en el repositorio de datos, por ejemplo `AV-0012: respuesta recibida (Ana)`.
El historial de commits de GitHub no se puede cambiar sin que quede rastro.

## Límites

- Las respuestas de WhatsApp no llegan solas: hay que pegarlas en el panel.
- «Soy…» indica quién hace cada cosa. Si todos usáis la misma clave de GitHub, el autor del commit será el mismo y el
  nombre real queda en el texto del commit y en el historial del aviso.
- Todos los avisos están en un solo archivo (`avisos.json`). Va bien hasta varios miles de avisos.

## Pruebas

```
npm test
```

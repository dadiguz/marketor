# API para agentes (Marketor)

Instrucciones para un agente (por ejemplo un bot de chat o un asistente con acceso a la terminal). Pégalas en sus instrucciones junto con la llave. La descripción completa, ruta por ruta, está en `/api/v1/openapi.json`.

## Acceso

- Base: `https://TU-DOMINIO/api/v1`. `GET /api/v1/openapi.json` responde sin llave.
- Cada petición lleva `Authorization: Bearer mkt_...`. La llave se crea en **Ajustes → Agentes** y se ve una sola vez; ahí mismo se revoca. Cada llave es de un agente (un usuario de tipo bot que no puede entrar a la pantalla), y todo lo que hagas queda a su nombre, con su avatar en la app.
- Permisos de la llave:
  - `leer`: siempre.
  - `escribir` (por defecto): crear y editar marcas, topics, posts, semanas y anuncios, aprobar, lanzar trabajos de Claude, asignar.
  - `publicar` (apagado salvo que se marque al crear la llave): todo lo que puede terminar en una red sin que una persona intervenga, o quitar algo de ella. Publicar ahora; borrar de la red un post publicado; aprobar o editar un post aprobado donde la marca publica sola; que lo generado o una semana aceptada quede aprobado en una red sin aprobación (sin el permiso queda en borrador); cambiar la cuenta de una marca, la publicación automática o quitar la aprobación de una red.
- Solo en pantalla: las llaves de servicios (Claude, Pexels, X…), exportar e importar todo, conectar o quitar cuentas de Meta o LinkedIn y gestionar las llaves.
- Respuestas en JSON. Errores: `{ "error": "mensaje" }` con 401 (sin llave o revocada), 403 (falta permiso), 404 (no existe), 409 (Claude lo está trabajando, cambió la versión, ya hay una propuesta abierta o falta configurar algo) o 422 (datos inválidos o regla de negocio).

```bash
export MARKETOR=https://TU-DOMINIO/api/v1
export LLAVE=mkt_...
alias mkt='curl -s -H "Authorization: Bearer $LLAVE" -H "content-type: application/json"'

mkt $MARKETOR/yo         # quién eres y tus permisos
mkt $MARKETOR/equipo     # personas y agentes: ids para asignar
```

## Reglas de convivencia

- **No toques lo que tiene otra persona** salvo que te lo pidan. Posts, anuncios y semanas traen `responsable` (`{ id, nombre }`, o null si nadie lo lleva); las marcas también.
- **Manda la versión que leíste.** Editar y aprobar un post exigen `version`; aprobar un anuncio, la de cada variante; aceptar o descartar una semana, el id de `propuesta`. Así apruebas exactamente lo que revisaste.
- **No publiques sin que una persona lo pida**, aunque tu llave tenga el permiso `publicar`.
- **Un trabajo a la vez por cosa.** Mientras Claude trabaja un post o anuncio, cambiarlo responde 409 con quién lo pidió. Espera la tarea.
- **Lo que creas queda asignado** al responsable de la marca, o a quien indiques con `asignar_a` (solo personas). Si la marca no tiene responsable, queda sin asignar: nadie lo lleva hasta que una persona lo tome.

## Trabajos largos (Claude)

Lo que usa a Claude (generar, proponer, revisar, corregir una lámina, anuncios) responde **202** con la tarea y los ids que ya existen:

```json
{ "posts": [41], "tarea": { "id": 12, "estado": "corriendo", "titulo": "Generar 1 post(s)" }, "esperar": "/api/v1/tareas/12?esperar=25" }
```

```bash
mkt "$MARKETOR/tareas/12?esperar=25"   # espera hasta 25 s; repite mientras "estado" sea "corriendo"
mkt "$MARKETOR/tareas?mias=1&estado=corriendo"
```

`estado` termina en `lista` o `fallida`; `mensaje` dice qué pasó y `resultado` trae los ids creados (por ejemplo `{ "posts": [41] }`). Si falla, lee el post o anuncio: su `error` dice el motivo (por ejemplo, que la llave de Claude no es válida). Si la app se reinicia a media tarea, queda fallida: vuelve a lanzarla.

## Marcas

```bash
mkt $MARKETOR/marcas                         # slug, creado_por y responsable
mkt "$MARKETOR/marcas?responsable=yo"
mkt $MARKETOR/marcas/mi-marca                # voz, colores, pilares, redes, cuenta y archivos
mkt -X POST $MARKETOR/marcas -d '{"nombre":"Mi Café","responsable_id":3}'
mkt -X PATCH $MARKETOR/marcas/mi-marca -d '{"voz":"Cercana, de tú, sin tecnicismos","si":["Tostamos en casa"],"no":["Precios"]}'
mkt -X PUT $MARKETOR/marcas/mi-marca/redes -d '{"redes":[{"red":"linkedin","activa":true,"dias":[2,4],"hora":"10:00"}]}'
mkt -X PUT $MARKETOR/marcas/mi-marca/responsable -d '{"usuario_id":3}'   # null: sin responsable
mkt $MARKETOR/marcas/mi-marca/pendientes     # toca publicar, por revisar, fallidos, generando, días sin post
curl -s -H "Authorization: Bearer $LLAVE" -F carpeta=fotos -F archivos=@local.jpg $MARKETOR/marcas/mi-marca/archivos
```

`aprobacion: false` en una red, `cuenta_id` al crear y `PUT /marcas/{slug}/cuenta` piden `publicar`. Eliminar una marca (`DELETE /marcas/{slug}`) exige `{"confirmar":"mi-marca"}` y no se deshace: no lo hagas sin que te lo pidan.

## Topics y fuentes

```bash
mkt "$MARKETOR/marcas/mi-marca/topics?estado=nuevo"
mkt -X POST $MARKETOR/marcas/mi-marca/topics -d '{"titulo":"Cómo elegir un grano para espresso","notas":"Para clientes que empiezan","tipo":"empresa"}'
mkt -X POST $MARKETOR/marcas/mi-marca/topics/proponer -d '{"cuantos":3}'   # 202; Claude busca en la web (cuesta)
mkt -X POST $MARKETOR/topics/57/descartar                                   # /restaurar lo regresa

mkt $MARKETOR/marcas/mi-marca/fuentes
mkt -X POST $MARKETOR/marcas/mi-marca/fuentes -d '{"tipo":"rss","valor":"https://blog.ejemplo.com/feed"}'
mkt -X POST $MARKETOR/marcas/mi-marca/fuentes/leer -d '{}'                  # con fuentes de X: {"confirmar_costo":true} o {"solo_gratis":true}
```

`tipo` de un topic: `empresa`, `actualidad`, `opinion` o `efemeride`. Leer fuentes de X cuesta por post leído: pide `confirmar_costo` solo si una persona lo autorizó.

## Posts

```bash
mkt -X POST $MARKETOR/topics/57/generar -d '{"redes":["linkedin","instagram"]}'   # 202: un post por red
mkt -X POST $MARKETOR/marcas/mi-marca/posts/proponer -d '{"cuantos":2,"redes":["linkedin"]}'
mkt "$MARKETOR/marcas/mi-marca/posts?estado=borrador&asignado=yo"
mkt $MARKETOR/posts/41                     # texto, diseño (láminas), imágenes, revisión, version, responsable, ocupado, publicacion
curl -s -H "Authorization: Bearer $LLAVE" -o lamina1.webp "https://TU-DOMINIO/api/v1/archivo/posts/41/1.jpg?w=480"
curl -s -H "Authorization: Bearer $LLAVE" -o post.zip $MARKETOR/posts/41/paquete
```

Cada post trae `imagenes` con `url` y `miniatura` (`?w=480`, webp): mira la miniatura para revisar gastando poco. Las rutas son relativas al dominio.

```bash
mkt -X PATCH $MARKETOR/posts/41 -d '{"version":3,"copy":"Texto nuevo","fecha":"2026-12-15","hora":"10:00"}'
mkt -X POST $MARKETOR/posts/41/revisar -d '{}'                                  # 202; {"corregir":true} aplica lo necesario
mkt -X POST $MARKETOR/posts/41/propuestas/aplicar -d '{"propuestas":"todas","version":4}'
mkt -X POST $MARKETOR/posts/41/laminas/2/corregir -d '{"comentario":"Otra foto, más luminosa"}'
mkt -X POST $MARKETOR/posts/41/gol -d '{"gol":true}'                            # mencionar a la marca
mkt -X PUT $MARKETOR/posts/41/responsable -d '{"usuario_id":3}'                 # null: sin asignar
mkt -X POST $MARKETOR/posts/41/aprobar -d '{"version":4}'                       # queda agendado en su fecha
mkt -X POST $MARKETOR/posts/41/borrador
mkt -X POST $MARKETOR/posts/41/publicado                                        # se publicó a mano (por ejemplo, en X)
mkt -X POST $MARKETOR/posts/41/publicar                                         # permiso publicar: Facebook, Instagram o LinkedIn
mkt -X POST $MARKETOR/posts/41/borrar-de-red                                    # permiso publicar: lo quita de la red y vuelve a borrador
mkt -X DELETE $MARKETOR/posts/41
```

- Cambiar el diseño vuelve a dibujar la imagen y borra la revisión anterior. `PATCH` responde el post con la versión nueva.
- `GET /posts/{id}` trae `publicacion: { "automatica": bool, "motivo": string|null, "aviso": string|null }`: si al llegar su fecha y hora sale solo. Si no, `motivo` dice por qué: `sin_cuenta` (la marca no tiene cuenta de esa red asignada), `sin_ig` (la cuenta de Meta no tiene Instagram ligado), `auto_apagado` (la publicación automática de esa red está apagada), `vencida` (el token de LinkedIn venció) o `sin_soporte` (Marketor no publica en esa red). Al aprobar uno con fecha que no saldrá solo, `mensaje` lo avisa. Un post aprobado que no sale solo hay que publicarlo con `/publicar` o a mano.
- `POST /posts/{id}/borrar-de-red` borra la publicación en Facebook, Instagram o LinkedIn con la cuenta de la marca y el post vuelve a borrador (sin enlace ni `externo_id`). No se deshace: se pierden sus reacciones y comentarios. Responde `resultado`: `borrado`, o `no_existia` si la red dijo que ya no estaba (cuenta como borrado). Si la red no deja borrarlo (Instagram puede negarse: hay que borrarlo en la app), responde 409 con el motivo y el post no cambia. No lo hagas sin que una persona lo pida.
- `POST /posts/{id}/regenerar` crea un post nuevo con otro id: responde `{ "post": nuevo, "anterior": id, "tarea": … }`.
- Si `version` no coincide: 409 "Este post cambió mientras lo tenías abierto". Vuelve a leer el post, revisa qué cambió y repite con la versión nueva; no sobrescribas sin mirar.

## Resultados

```bash
mkt $MARKETOR/posts/41/resultados                  # la última lectura guardada
mkt "$MARKETOR/posts/41/resultados?actualizar=1"   # la lee de nuevo en la red
mkt "$MARKETOR/marcas/mi-marca/resultados?dias=30" # publicados por interacción y totales por red
```

`resultados` trae `reacciones`, `comentarios`, `compartidos`, `guardados` (Instagram), `alcance`, `vistas`, `clics` e `interacciones`; lo que la red no da viene en `null`. `avisos` explica lo que falta: en Facebook el alcance, las vistas y los clics piden el permiso `read_insights` (en Instagram, `instagram_manage_insights`); de un perfil personal de LinkedIn no hay estadísticas (de una página de empresa, sí). `leido_en` es la última lectura buena; si el último intento falló, `error` dice por qué y las cifras son las anteriores. Marketor relee al abrir el post en pantalla (si la lectura tiene más de una hora) y cada 6 horas lo publicado en los últimos 30 días: no hace falta pedir `actualizar=1` seguido.

## Semana y calendario

```bash
mkt "$MARKETOR/marcas/mi-marca/calendario?mes=2026-12"   # posts, sin fecha y días sin post
mkt $MARKETOR/marcas/mi-marca/semanas                    # semanas que se pueden proponer y sus días vacíos
mkt -X POST $MARKETOR/marcas/mi-marca/semana -d '{"semana":"2026-12-14"}'   # 202; un post por día vacío
mkt $MARKETOR/marcas/mi-marca/semana                     # la propuesta abierta con sus posts (o null)
mkt -X DELETE $MARKETOR/marcas/mi-marca/semana/posts/52  # quitar un post de la propuesta
mkt -X PUT $MARKETOR/marcas/mi-marca/semana/responsable -d '{"usuario_id":3}'   # sus posts pasan a esa persona (null: a nadie)
mkt -X POST $MARKETOR/marcas/mi-marca/semana/aceptar -d '{"propuesta":7}'
mkt -X POST $MARKETOR/marcas/mi-marca/semana/descartar -d '{"propuesta":7}'
```

Solo hay una propuesta abierta por marca (409 si ya hay otra). Nada entra al calendario hasta aceptarla. Con llave, `propuesta` es obligatorio (422 si falta) y si la abierta ya es otra, 409. Sin `publicar`, al aceptar, los posts de redes donde la marca publica sola quedan en borrador (`en_borrador_por_permiso`).

## Anuncios

```bash
mkt -X POST $MARKETOR/marcas/mi-marca/anuncios -d '{"brief":"Cursos de barismo para principiantes","objetivo":"trafico","plataformas":["meta","linkedin"],"variantes":2,"url":"https://ejemplo.com/cursos"}'
curl -s -H "Authorization: Bearer $LLAVE" -F brief="Cursos de barismo" -F objetivo=trafico -F plataformas=meta,google \
  -F base=@foto1.jpg -F base=@foto2.jpg $MARKETOR/marcas/mi-marca/anuncios       # hasta 3 imágenes base
mkt $MARKETOR/anuncios/9                                  # variantes con versión, textos, imágenes por formato y revisión
mkt -X PATCH $MARKETOR/anuncios/9/variantes/1 -d '{"version":2,"meta":{"titular":"Aprende a hacer espresso"}}'
mkt -X POST $MARKETOR/anuncios/9/variantes/1/corregir -d '{"comentario":"Menos texto en la imagen"}'
mkt -X POST $MARKETOR/anuncios/9/variantes/1/revisar
mkt -X POST $MARKETOR/anuncios/9/aprobar -d '{"versiones":{"1":2,"2":1}}'
curl -s -H "Authorization: Bearer $LLAVE" -o anuncio.zip $MARKETOR/anuncios/9/paquete
mkt -X DELETE $MARKETOR/anuncios/9
```

`objetivo`: `reconocimiento`, `trafico`, `contactos` o `ventas`. `plataformas`: `meta`, `linkedin`, `google`. Un anuncio no se publica desde Marketor: aprobarlo no pide `publicar`.

## Cuentas

```bash
mkt $MARKETOR/cuentas                                     # cuentas de Meta y LinkedIn (sin tokens) y sus marcas
mkt -X POST $MARKETOR/cuentas/2/probar                    # { ok, error, permisos: { read_insights, instagram_manage_insights }, aviso_permisos }
mkt -X PUT $MARKETOR/marcas/mi-marca/cuenta -d '{"cuenta_id":2}'                   # permiso publicar; el proveedor sale de la cuenta
mkt -X PUT $MARKETOR/marcas/mi-marca/cuenta -d '{"cuenta_id":null,"proveedor":"linkedin"}'   # quitar la de LinkedIn
mkt -X PUT $MARKETOR/marcas/mi-marca/publicacion -d '{"facebook":true,"instagram":false,"linkedin":true}'   # permiso publicar
```

Cada cuenta trae `proveedor` (`meta` o `linkedin`). Una marca usa a lo más una cuenta por proveedor. Las de LinkedIn son un perfil o una página de empresa (`tipo`: `persona` u `organizacion`) y traen `dias_para_vencer` y `se_renueva`: el token dura 60 días; si vence, la persona debe reconectar en pantalla. En LinkedIn, un post con `carrusel.pdf` se publica como documento; si no, con sus imágenes; sin imágenes, solo texto.

Conectar o quitar cuentas (Meta o LinkedIn) se hace en la pantalla **Cuentas**.

## Trabajos y archivos

```bash
mkt "$MARKETOR/tareas?marca=mi-marca&limite=20"
mkt $MARKETOR/marcas/mi-marca/archivos                     # logos, fotos, tipografías y referencias con URL
mkt $MARKETOR/marcas/mi-marca/referencias
mkt -X POST $MARKETOR/marcas/mi-marca/referencias/leer     # 202; Claude lee las pendientes
curl -s -H "Authorization: Bearer $LLAVE" -o marca.zip $MARKETOR/marcas/mi-marca/exportar
```

## Qué hacer con cada error

- **401**: la llave falta, está mal escrita o fue revocada. Pide una nueva.
- **403**: a la llave le falta el permiso (`escribir` o `publicar`). No busques otro camino: avisa a la persona.
- **409**: lee el mensaje.
  - Versión: alguien cambió el post o la variante; vuelve a leerlo y repite con la versión nueva.
  - Ocupado: Claude lo está trabajando; espera la tarea que indica.
  - Propuesta: ya hay una semana abierta o la abierta no es la que revisaste.
  - Falta configurar: por ejemplo, la llave de Claude o la cuenta de la marca. Avisa a la persona.
- **422**: el cuerpo no es válido o rompe una regla (campo faltante, fecha mal escrita, asignar a un agente). Corrige y repite.

## Recorrido de prueba

`scripts/recorrido-api.sh` recorre la API de punta a punta con una llave y borra lo que crea:

```bash
MARKETOR=https://TU-DOMINIO LLAVE=mkt_... scripts/recorrido-api.sh
```

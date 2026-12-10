#!/usr/bin/env bash
# Recorrido completo de la API de Marketor con una llave de agente (ver API.md).
#
#   MARKETOR=https://TU-DOMINIO LLAVE=mkt_... scripts/recorrido-api.sh
#
# Variables:
#   MARKETOR   origen de la app (con o sin /api/v1). Por defecto http://localhost:4331
#   LLAVE      llave mkt_… (Ajustes → Agentes). Mejor sin permiso "publicar": el paso de publicar espera 403.
#   MARCA      slug de la marca para el recorrido (por defecto, la primera)
#   PROPONER=1 también pide a Claude que proponga un topic (búsqueda web; cuesta)
#   RED        red del post generado (por defecto linkedin)
#
# Imprime cada paso con su código HTTP. Los pasos que usan a Claude pueden fallar (llave de Claude ausente o
# inválida): el script muestra el error de la tarea y sigue. Al final borra lo que creó (los topics creados
# quedan descartados: la API no los borra). Necesita curl y jq.
set -uo pipefail

MARKETOR="${MARKETOR:-http://localhost:4331}"
MARKETOR="${MARKETOR%/}"
MARKETOR="${MARKETOR%/api/v1}"
API="$MARKETOR/api/v1"
: "${LLAVE:?Falta LLAVE=mkt_…}"
RED="${RED:-linkedin}"
command -v jq >/dev/null || { echo "Necesita jq"; exit 1; }

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT
OK=0
MAL=0
POSTS=()
TOPICS=()
AD=""

# llamar MÉTODO RUTA [JSON]  → deja el cuerpo en $TMP/r y el código en $COD
llamar() {
  local metodo="$1" ruta="$2" datos="${3:-}"
  local args=(-s -o "$TMP/r" -w '%{http_code}' -X "$metodo" -H "Authorization: Bearer $LLAVE")
  [[ -n "$datos" ]] && args+=(-H 'content-type: application/json' -d "$datos")
  COD="$(curl "${args[@]}" "$API$ruta")"
}
cuerpo() { cat "$TMP/r"; }
campo() { jq -r "$1" "$TMP/r" 2>/dev/null; }

# paso "Nombre" CÓDIGO_ESPERADO  (después de llamar)
paso() {
  local nombre="$1" espera="$2" marca="ok"
  if [[ "$COD" == "$espera" ]]; then OK=$((OK + 1)); else marca="NO (esperaba $espera)"; MAL=$((MAL + 1)); fi
  printf '%-58s %s  %s\n' "$nombre" "$COD" "$marca"
  if [[ "$COD" != 2* ]]; then printf '    → %s\n' "$(campo '.error // empty' | head -c 200)"; fi
}
nota() { printf '    · %s\n' "$*"; }

# esperar_tarea ID  → espera hasta 3 min; deja la tarea en $TMP/r. Devuelve 0 si terminó "lista".
esperar_tarea() {
  local id="$1" estado=""
  for _ in 1 2 3 4 5 6 7; do
    llamar GET "/tareas/$id?esperar=25"
    estado="$(campo .estado)"
    [[ "$estado" != "corriendo" ]] && break
  done
  paso "  esperar tarea $id ($estado)" 200
  if [[ "$estado" == "lista" ]]; then nota "$(campo .mensaje)"; return 0; fi
  nota "la tarea no terminó bien: $(campo '.mensaje' | head -c 300)"
  return 1
}

echo "Marketor API: $API"
echo

# ---------- Quién soy y marcas ----------
llamar GET /yo
paso "GET /yo" 200
nota "$(campo '"\(.nombre) · permisos: \(.permisos | join(","))"')"
PUEDE_PUBLICAR="$(campo '.permisos | index("publicar") != null')"
[[ "$PUEDE_PUBLICAR" == "true" ]] && nota "la llave tiene permiso publicar: el paso de publicar se omite"

llamar GET /marcas
paso "GET /marcas" 200
MARCA="${MARCA:-$(campo '.marcas[0].slug')}"
[[ -z "$MARCA" || "$MARCA" == "null" ]] && { echo "No hay marcas: crea una en la app."; exit 1; }
nota "marca del recorrido: $MARCA"

llamar GET "/marcas/$MARCA"
paso "GET /marcas/$MARCA" 200

llamar GET /equipo
paso "GET /equipo" 200

# ---------- Topics ----------
llamar POST "/marcas/$MARCA/topics" '{"titulo":"Recorrido API: cómo medir el tiempo de respuesta de un equipo de soporte","notas":"Topic de prueba creado por scripts/recorrido-api.sh","tipo":"empresa"}'
paso "POST /marcas/$MARCA/topics" 201
TOPIC="$(campo .id)"
[[ "$TOPIC" =~ ^[0-9]+$ ]] && TOPICS+=("$TOPIC")
nota "topic $TOPIC"

llamar GET "/topics/$TOPIC"
paso "GET /topics/$TOPIC" 200

if [[ "${PROPONER:-0}" == "1" ]]; then
  llamar POST "/marcas/$MARCA/topics/proponer" '{"cuantos":1}'
  paso "POST /marcas/$MARCA/topics/proponer (opcional)" 202
  T="$(campo .tarea.id)"
  if [[ "$T" =~ ^[0-9]+$ ]] && esperar_tarea "$T"; then
    for id in $(campo '.resultado.topics[]? // empty'); do TOPICS+=("$id"); done
  fi
else
  nota "proponer topics omitido (PROPONER=1 para incluirlo; usa búsqueda web)"
fi

# ---------- Generar un post desde el topic ----------
llamar POST "/topics/$TOPIC/generar" "{\"redes\":[\"$RED\"]}"
paso "POST /topics/$TOPIC/generar" 202
for id in $(campo '.posts[]? // empty'); do POSTS+=("$id"); done
POST="$(campo '.posts[0] // empty')"
T="$(campo .tarea.id)"
nota "post $POST · tarea $T"
[[ "$T" =~ ^[0-9]+$ ]] && esperar_tarea "$T"

if [[ -n "$POST" ]]; then
  llamar GET "/posts/$POST"
  paso "GET /posts/$POST" 200
  nota "estado: $(campo .estado) · versión $(campo .version) · responsable: $(campo '.responsable.nombre // "nadie"')"
  [[ "$(campo .estado)" == "fallido" ]] && nota "error del post: $(campo '.error' | head -c 200)"
fi

# Sin Claude el post queda fallido: para seguir con editar/aprobar se crea uno a mano (no usa a Claude).
if [[ -z "$POST" || "$(campo .estado)" != "borrador" ]]; then
  llamar POST "/marcas/$MARCA/posts" "{\"red\":\"$RED\",\"titulo\":\"Recorrido API\",\"copy\":\"Post de prueba del recorrido de la API.\"}"
  paso "POST /marcas/$MARCA/posts (a mano, para seguir)" 201
  POST="$(campo .id)"
  [[ "$POST" =~ ^[0-9]+$ ]] && POSTS+=("$POST")
  llamar GET "/posts/$POST"
  paso "GET /posts/$POST" 200
fi
VERSION="$(campo .version)"
nota "post $POST · estado $(campo .estado) · versión $VERSION · imágenes: $(campo '.imagenes | length')"

# Miniatura: la del post, o la de cualquier post de la marca que tenga imágenes.
MINI="$(campo '.imagenes[0].miniatura // empty')"
if [[ -z "$MINI" ]]; then
  llamar GET "/marcas/$MARCA/posts?limite=50"
  MINI="$(campo '[.posts[] | select(.imagenes | length > 0)][0].imagenes[0].miniatura // empty')"
  [[ -n "$MINI" ]] && nota "el post no tiene imágenes; miniatura de otro post de la marca"
fi
if [[ -n "$MINI" ]]; then
  COD="$(curl -s -o "$TMP/mini" -w '%{http_code}' -H "Authorization: Bearer $LLAVE" "$MARKETOR$MINI")"
  paso "GET miniatura (?w=480)" 200
  nota "$(wc -c <"$TMP/mini" | tr -d ' ') bytes · $(file -b "$TMP/mini" | cut -c1-40)"
else
  nota "ningún post con imágenes: miniatura omitida"
fi

# ---------- Editar con versión ----------
llamar PATCH "/posts/$POST" "{\"version\":$((VERSION - 1)),\"copy\":\"Cambio con versión vieja\"}"
paso "PATCH /posts/$POST con versión vieja" 409
llamar PATCH "/posts/$POST" "{\"version\":$VERSION,\"copy\":\"Post de prueba del recorrido de la API (editado).\"}"
paso "PATCH /posts/$POST con la versión leída" 200
VERSION="$(campo .version)"
nota "versión nueva: $VERSION"

# ---------- Revisar (Claude) ----------
llamar POST "/posts/$POST/revisar" '{}'
paso "POST /posts/$POST/revisar" 202
T="$(campo .tarea.id)"
[[ "$T" =~ ^[0-9]+$ ]] && esperar_tarea "$T"

# ---------- Aprobar y publicar ----------
llamar GET "/posts/$POST"
VERSION="$(campo .version)"
llamar POST "/posts/$POST/aprobar" "{\"version\":$VERSION}"
paso "POST /posts/$POST/aprobar (versión $VERSION)" 200
nota "estado: $(campo '.post.estado // empty') · $(campo '.mensaje // empty')"

if [[ "$PUEDE_PUBLICAR" == "true" ]]; then
  nota "publicar omitido: la llave tiene permiso publicar y no se publica en un recorrido"
else
  llamar POST "/posts/$POST/publicar"
  paso "POST /posts/$POST/publicar sin permiso" 403
fi

llamar POST "/posts/$POST/borrador"
paso "POST /posts/$POST/borrador" 200

# ---------- Semana y calendario ----------
llamar GET "/marcas/$MARCA/semana"
paso "GET /marcas/$MARCA/semana" 200
nota "propuesta abierta: $(campo '.propuesta.id // .id // "ninguna"')"
llamar GET "/marcas/$MARCA/semanas"
paso "GET /marcas/$MARCA/semanas" 200
llamar GET "/marcas/$MARCA/calendario"
paso "GET /marcas/$MARCA/calendario" 200
llamar GET "/marcas/$MARCA/pendientes"
paso "GET /marcas/$MARCA/pendientes" 200

# ---------- Anuncio ----------
llamar POST "/marcas/$MARCA/anuncios" '{"brief":"Recorrido API: anuncio de prueba para un servicio de soporte técnico.","objetivo":"trafico","plataformas":["meta"],"variantes":1}'
paso "POST /marcas/$MARCA/anuncios (JSON)" 202
AD="$(campo '.anuncio.id // .id // empty')"
T="$(campo .tarea.id)"
nota "anuncio $AD · tarea $T"
[[ "$T" =~ ^[0-9]+$ ]] && esperar_tarea "$T"
if [[ -n "$AD" ]]; then
  llamar GET "/anuncios/$AD"
  paso "GET /anuncios/$AD" 200
  nota "estado: $(campo .estado) · variantes: $(campo '.variantes | length')"
fi

# ---------- Limpieza ----------
echo
for id in "${POSTS[@]}"; do
  llamar DELETE "/posts/$id"
  paso "DELETE /posts/$id" 200
done
if [[ -n "$AD" ]]; then
  llamar DELETE "/anuncios/$AD"
  paso "DELETE /anuncios/$AD" 200
fi
for id in "${TOPICS[@]}"; do
  llamar POST "/topics/$id/descartar"
  paso "POST /topics/$id/descartar" 200
done

echo
echo "Pasos como se esperaba: $OK · distintos: $MAL"
[[ "$MAL" == 0 ]]

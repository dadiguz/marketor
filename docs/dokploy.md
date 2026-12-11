# Subir Marketor a Dokploy

Marketor corre en un contenedor (este `Dockerfile`) con dos cosas aparte:

- **Postgres 16**: la base de datos. Un servicio de base en Dokploy.
- **Un volumen en `/data`**: logos, fotos, referencias, imágenes de los posts y fotos de banco.

La app trae su propio Chromium para dibujar las láminas. Corre con **una sola réplica**: el agendador y los trabajos en segundo plano viven en el proceso.

## 1. Google Cloud (inicio de sesión)

1. En Google Cloud, crea o elige un proyecto de la organización de la empresa.
2. **APIs y servicios → Pantalla de consentimiento de OAuth**: tipo **Interno**, para que solo entren cuentas de la organización.
3. **Credenciales → Crear credenciales → ID de cliente de OAuth → Aplicación web**.
4. **Orígenes autorizados de JavaScript**: `https://<tu-dominio>`.
5. **URI de redireccionamiento autorizados**: `https://<tu-dominio>/api/auth/callback/google`.
6. Copia el ID de cliente y el secreto: son `AUTH_GOOGLE_ID` y `AUTH_GOOGLE_SECRET`.

Aunque la pantalla sea interna, la app vuelve a comprobar que el correo sea del dominio `ALLOWED_EMAIL_DOMAIN` y que esté verificado.

## 2. Dokploy

1. **Proyecto nuevo** → agrega un servicio **Database → PostgreSQL 16**. Copia su URL de conexión **interna**: es `DATABASE_URL`. Programa respaldos de la base.
2. En el mismo proyecto, **Application** desde GitHub: repositorio `dadiguz/marketor`, la rama que vayas a desplegar, **Build type: Dockerfile**.
3. **Mounts → Volume**: nombre `marketor-data`, ruta en el contenedor `/data`. Programa respaldos del volumen también: ahí están las imágenes.
4. **Environment**: las variables de `.env.example`. Genera `AUTH_SECRET`, `APP_SECRET` y `BOT_TOKEN` con `openssl rand -base64 32`. Guarda `APP_SECRET` en tu gestor de contraseñas: sin él no se pueden leer los tokens guardados.
   - `AUTH_URL=https://<tu-dominio>`
   - `AUTH_TRUST_HOST=true`
   - `ALLOWED_EMAIL_DOMAIN=tu-empresa.com` (el dominio de los correos de tu equipo)
   - `TZ=America/Tijuana` (la zona de las publicaciones agendadas)
5. **Domains**: tu dominio con HTTPS hacia el puerto **3000**.
6. **Advanced → Replicas: 1**.
7. Deploy. El primer arranque crea las tablas solo.

## 3. Pasar los datos de la Mac

1. En la Mac, con la versión de escritorio (rama `main`), ve a **Ajustes → Exportar todo**. Baja un `.zip` con la base y los archivos.
2. Entra a la app en el servidor con tu cuenta de Google.
3. **Ajustes → Importar todo** y elige ese `.zip`. Reemplaza los datos del servidor (antes guarda un respaldo en `/data/respaldos`).
4. **Ajustes → API key de Claude**: pégala de nuevo (o define `ANTHROPIC_API_KEY`). Los tokens del llavero de la Mac no viajan en el `.zip`, a propósito.
5. **Cuentas**: conecta la cuenta de Facebook e Instagram y la de LinkedIn (sección siguiente), y asígnalas a cada marca en **Marca y redes**.

## 3b. LinkedIn

1. En [LinkedIn Developers](https://www.linkedin.com/developers/apps) → **Create app**. Liga la app a la página de empresa; un administrador de esa página debe verificarla (**Settings → Verify**).
2. **Products**: agrega **Sign In with LinkedIn using OpenID Connect** y **Share on LinkedIn** (perfil personal). Para publicar como página de empresa pide además **Community Management API** (LinkedIn la revisa; puede tardar y pedir datos de la empresa).
3. **Auth → OAuth 2.0 settings → Authorized redirect URLs**: agrega `https://<tu-dominio>/api/linkedin/callback`, exactamente igual (la misma URL aparece en **Cuentas** con botón para copiarla).
4. De **Auth** copia el **Client ID** y el **Primary Client Secret**. Pégalos en **Cuentas → Conectar LinkedIn** (se guardan cifrados con `APP_SECRET`) o defínelos en el entorno como `LINKEDIN_CLIENT_ID` y `LINKEDIN_CLIENT_SECRET`.
5. En **Cuentas** pulsa **Conectar LinkedIn**. Marca **También páginas de empresa** solo si la app ya tiene Community Management API; si LinkedIn rechaza esos permisos, conecta solo el perfil.
6. En **Marca y redes** de cada marca elige la cuenta de LinkedIn y, si quieres, enciende la publicación automática.

El token de LinkedIn dura 60 días. Una semana antes, **Cuentas** avisa y ofrece **Reconectar** (si la app recibe refresh token, se renueva sola). Opcional: `LINKEDIN_VERSION` (YYYYMM) fija la versión de la API REST de LinkedIn.

## 4. Agentes (API)

Los agentes usan la API en `https://<tu-dominio>/api/v1`; no necesita variables nuevas. La llave de cada agente se crea en **Ajustes → Agentes** (se ve una sola vez) y se revoca ahí mismo. `BOT_TOKEN` es el acceso anterior del bot y se retirará cuando migre a la API. Guía para el agente, con ejemplos y reglas: [API.md](../API.md). Para comprobar el despliegue de punta a punta:

```bash
MARKETOR=https://<tu-dominio> LLAVE=mkt_... scripts/recorrido-api.sh
```

## 5. Comprobar

- Sin sesión, cualquier página manda a la pantalla de entrada.
- Un Gmail personal no puede entrar.
- Genera un post: debe terminar con imágenes (Chromium dentro del contenedor).
- Agenda un post de prueba a dos minutos con publicación automática y revisa que salga a la hora local.

## Desarrollo local

```bash
docker compose up -d db
cp .env.example .env.local   # y llena AUTH_SECRET, APP_SECRET; ALLOW_DEV_LOGIN=true
npm run dev
```

Para probar la imagen completa: `docker compose up --build` (app en http://localhost:3000).

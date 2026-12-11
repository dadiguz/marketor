# Marketor

A local tool for planning social media posts. You load a brand (voice, colors, logos, photos), give it topics, and it drafts one post per network with a branded image. You review, approve and schedule them on a calendar.

The interface is in Spanish. Everything runs on your computer. Your brand, your posts and your keys never go into this repository.

## What you need

- Node.js 22.13 or newer, and Docker (for Postgres)
- Google Chrome or Chromium (it turns the post templates into images; the Docker image brings its own)
- A Claude API key (from console.anthropic.com)
- A Google OAuth client for sign-in (only accounts of `ALLOWED_EMAIL_DOMAIN` can enter)

## Run it locally

```bash
npm install
docker compose up -d db
cp .env.example .env.local   # fill AUTH_SECRET and APP_SECRET; ALLOW_DEV_LOGIN=true for a test login
npm run dev
```

Open http://localhost:4331, sign in (with `ALLOW_DEV_LOGIN=true`, use “Entrar en modo de prueba”), then **Ajustes → API key de Claude**.

## Deploy (Dokploy or any Docker host)

The `Dockerfile` builds the app with Chromium and fonts. It needs Postgres (`DATABASE_URL`) and a volume at `/data` for brand files and post images. Step-by-step guide in Spanish: [docs/dokploy.md](docs/dokploy.md).

## Brands

The repo ships with no brands. A brand is a package: a `.zip` with

- `marca.md`: description, voice, what it can and cannot claim, colors, font names, optional content pillars, networks (language, days, time, approval), sources and unused topics;
- `logos/`: `logo.*` (for dark backgrounds), `logo-claro.*` (for light backgrounds), `isotipo.*`;
- `fotos/`: the brand's own photos, with descriptive file names;
- `fuentes/`: font files, only if the fonts are not on Google Fonts;
- `referencias/` and `referencias.json`: reference screenshots and what Claude read from them.

- **Import**: on the home page, choose the `.zip` (or just a `marca.md`) and click **Importar marca**. Importing again updates the brand and keeps its posts.
- **Start from scratch**: click **Descargar plantilla marca.md**, fill it in and import it, or create the brand in the app.
- **Share**: on **Marca y redes**, click **Exportar marca (.zip)**. The package has no posts.

## How it works

- **Topics**: what to post about. Add them by hand or from sources. A topic can link to its source article; Claude then writes from that article instead of from memory.
- **Proponer topics**: you choose how many (1 to 10). Claude searches the web for what is being discussed these days, crosses it with the latest entries from your saved sources, and leaves that many topics with their links. The sites the topics came from are saved as RSS sources when they have a feed, so the next proposal starts from them. Each run costs a few web searches on your Claude key (about US$0.25 for three topics in testing).
- **Proponer posts** (in Posts): Claude drafts posts for you. It uses your unused topics first and, if there are not enough, proposes new ones with the web search above.
- **Proponer semana** (in Calendario): pick a week, this one or any of the next seven, and Claude drafts one post for every posting day that is still empty. The result is a proposal in its own tab, laid out day by day; you can open each post, look at its slides, run the quality review and fix slides there. Nothing enters the calendar until you click **Aceptar y calendarizar**; **Descartar propuesta** deletes it and frees its topics.
- **Background work**: long actions (proposing, generating, reviewing, fixing a slide) keep running while you move to other screens. A floating notice in the bottom-right corner shows each one until it finishes and you close it.
- **Sources**: RSS from any blog or outlet (free), your daily.dev account (personal token; free accounts get 200 requests per 30 days), or an X list or account (your app's Bearer Token; X charges per post read). Tokens go in **Ajustes**. Sources are read only when you click **Leer**, never on their own.
- **Referencias**: screenshots of posts you like. Claude reads each one once and uses its tone and structure as a style guide. They are never republished.
- **Posts**: one per network, in that network's language. The image is one slide or a carousel. Claude picks a layout for each slide (cover, bullet points, numbered step, card, checklist, two-column comparison, closing line, or a diagram: a cycle, a flow, stacked layers or a boxes-and-arrows system diagram, where Claude picks the shape, the boxes and the connections and the template draws it) and writes its text; fixed HTML templates draw it with the brand's colors, fonts, logo and photos. Images are 1080×1350 JPEG; carousels also come as a PDF.
- **Photos**: slides use the brand's own photos or free photos from the internet. With no setup they come from Openverse, limited to public-domain (CC0) stock photos. With a free Pexels API key in **Ajustes**, Pexels is searched first. A brand can ask for all photos in black and white. It can also turn on a vivid style for boxes-and-arrows diagrams (colored boxes with dark outlines and a code font); when off, they use the brand's own colors and fonts. Both are checkboxes in **Marca y redes** and lines under `## Estilo` in `marca.md` (`diagramas: vivos` or `sobrios`).
- **Quality review**: the writer and the reviewer share one list of quality criteria (post text matches the slides, no cited outlets, no third-party figures, readable hashtags, short titles, on-topic photos), so most issues are avoided when the post is first written. After generating a post, Chrome measures which slides have text that does not fit, and Claude looks at the final images. Changes it considers necessary or recommended are applied on their own (up to two rounds) and the post is reviewed again, so you receive it already corrected; what remains shows on the post as optional proposals with a before and after, each with an **Aplicar** button. After a slide is fixed with a comment, proposals are applied, the brand mention is added or removed, or an ad variant is fixed, a second review runs on its own so the score stays current (it only proposes). Reviewing by hand (**Revisar calidad**) only proposes. The review never approves or publishes.
- **Meter gol**: an optional switch per post. When it is on, the post text ties the topic to what the brand does with a line that starts with "En <brand>…", using only what the brand may claim about itself. Tick it when generating or proposing posts, or turn it on or off for an existing draft from the post page.
- **Photo choice**: for each slide Claude looks at up to four candidate photos and picks the one that fits what the slide says.
- **Fix one slide**: in a draft, every slide has a comment box and a **Corregir** button. Write what you want ("I don't like it, make another one with the same information", "another photo", "shorter title") and Claude redoes only that slide.
- **Anuncios**: assets for paid campaigns (not published from here). Describe what to promote, the goal and the platforms, optionally upload up to three base images; Claude writes variants with different angles, each drawn as square 1080×1080, vertical 1080×1350, story 1080×1920 and landscape 1200×628 as the platforms need, with its text for Meta, LinkedIn and Google Display (with character counters). Fix a variant with a comment, edit the texts, approve, and download a package with the images, a `textos.csv` and a note on where each size goes.
- **Cuentas**: Facebook pages (with their Instagram) and LinkedIn profiles or company pages are connected once, and each brand picks one per provider in **Marca y redes** (or when it is created).
- **Calendario**: each network has its posting days. New posts take the next free day.
- **Pendientes**: what needs doing today, in order.

## Publishing

- **Facebook and Instagram**: connected per brand in **Marca y redes**, with your own Meta app (the page shows the steps). You paste the App ID, the App Secret and a user token from the Graph API Explorer; Marketor keeps the page token in your keychain. Approved posts get a **Publicar ahora** button. Automatic publishing is off until you turn it on per network; then approved posts go out at their date and time while the app is running. A post more than a day late is not published on its own.
- **Instagram needs public image hosting**: it downloads the image from a public URL. Create a public Vercel Blob store and paste its read-write token in **Ajustes**. Images are uploaded right before publishing and deleted afterwards.
- **The Meta app must be in Live mode**, or only people with a role on the app can see the posts.
- **LinkedIn**: create an app at LinkedIn Developers with the products “Sign In with LinkedIn using OpenID Connect” and “Share on LinkedIn” (add “Community Management API” to post as a company page). In **Cuentas**, paste its Client ID and Client Secret (or set `LINKEDIN_CLIENT_ID` / `LINKEDIN_CLIENT_SECRET`), register the redirect URL shown there (`<origin>/api/linkedin/callback`) and click **Conectar LinkedIn**. Posts with a carousel PDF go out as a document post; otherwise with their images, or text only. Tokens last 60 days; the page warns a week before and offers **Reconectar** (with a refresh token they renew on their own).
- **X**: manual for now. Download the post package (images, carousel PDF and text), post it, and mark it as published.

## Agents and owners

- **Agents** use the same features through a REST API at `/api/v1`, with a key created in **Ajustes → Agentes** (`Authorization: Bearer mkt_…`). Keys have three permissions: read, write and publish; without publish, nothing an agent does can reach a network without a person stepping in. Guide with examples: [API.md](API.md). Full description: `/api/v1/openapi.json`. `scripts/recorrido-api.sh` walks through the API end to end with a key.
- **Owners**: each brand can have a person who runs it, and each post, ad and proposed week can be assigned to a person. Unassigned means nobody has it. What a person creates is assigned to them; what an agent creates goes to the brand's owner (or stays unassigned if the brand has none). The **Míos** filter shows only your work, and edits are checked against the version you read, so two people (or a person and an agent) do not overwrite each other.

## Where your data lives

The database is Postgres. Files (logos, photos, references, post images, stock photos) live in `MARKETOR_HOME` (`/data` in Docker, `~/.marketor` by default). Settings and secrets are stored in the database; secrets are encrypted with `APP_SECRET`, and environment variables such as `ANTHROPIC_API_KEY` take precedence. **Ajustes → Exportar todo** downloads the data and files (never secrets) as one `.zip`, and **Importar todo** restores it; it also accepts the `.zip` exported by the old desktop version (SQLite).

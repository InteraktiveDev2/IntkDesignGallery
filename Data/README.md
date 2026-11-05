# DESIGN.md Library — dataset para tu base de datos

Catálogo propio de referencias de diseño web (`design.md`-style) listo para cargar en una base de datos y usar como herramienta interna: búsqueda por rubro, estilo, color, tipografía, tema y fuente.

## Qué contiene

- **30.625 fichas únicas** después de deduplicar por dominio, imagen y URL entre 14 fuentes.
- Todas las fichas tienen **imagen** (URL directa) y **link a la ficha original**.
- **1.110 fichas** conservan la referencia al `DESIGN.md` original; el resto son fichas de link + preview.
- **32 rubros** normalizados, **22 estilos de diseño**, tema claro/oscuro, tags, tipografías, paleta y densidad cuando la fuente los publica.
- 20.549 fichas tienen sitio web real; 17.368 dominios únicos. Las 10.076 restantes son estilos genéricos sin web identificable.

## Archivos

| Archivo | Para qué |
|---|---|
| `design-md-library.db` | SQLite listo para usar. Tabla `designs` + índice de búsqueda de texto `designs_fts` (FTS5). |
| `design-md-library.csv` | Import universal (Excel, Sheets, Airtable, Supabase, Notion, Postgres `COPY`). UTF-8. |
| `design-md-library.jsonl` | 1 registro por línea, ideal para MongoDB, Elasticsearch o ingestión por API. |
| `README.md` | Este documento. |

La carpeta `designs/` con los `.md` completos **no se incluye en este checkout**: el flujo actual guarda link, imagen y metadata, no el markdown. Las fichas que tenían `DESIGN.md` conservan `has_design_md=yes` y el nombre de archivo original en `design_md_file`.

## Esquema (`designs`)

| Campo | Tipo | Descripción |
|---|---|---|
| `id` | TEXT PK | `dmd_00001`… |
| `name` | TEXT | Nombre de la marca o del estilo |
| `slug` | TEXT | slug del origen |
| `source` | TEXT | Galería principal (la de mayor calidad cuando hay duplicado) |
| `sources` | TEXT | Todas las galerías donde aparece, separadas por coma |
| `url` | TEXT | Link a la ficha original |
| `alt_urls` | TEXT | Fichas de las otras galerías que lo contienen (`;`) |
| `website` | TEXT | Web real de la marca (20.549 fichas) |
| `image_url` | TEXT | Imagen de la tarjeta (preview). Todas las fichas la tienen |
| `image_hires` | TEXT | Versión grande / detalle cuando existe |
| `video_url` | TEXT | Video de preview cuando existe |
| `category` | TEXT | Categoría original de la galería |
| `industry` | TEXT | Rubro canónico (32 valores, ver abajo) |
| `business_type` | TEXT | Modelo de negocio, hasta 3 valores canónicos (`;`) |
| `design_type` | TEXT | Categoría estética original |
| `design_styles` | TEXT | Estilos canónicos, hasta 4 (`;`) |
| `theme` | TEXT | `light` / `dark` / `both` / vacío |
| `tags` | TEXT | Tags originales + keywords detectadas (`;`, hasta 12) |
| `fonts` | TEXT | Familias tipográficas (`;`, hasta 4) |
| `color_count` | INT | Nº de colores únicos |
| `colors_hex` | TEXT | Paleta completa en hex separada por espacios |
| `color_primary` | TEXT | Color primario en hex |
| `colors_json` | JSON | Lista `{name, hex, group, role}` |
| `spacing_json` | JSON | Radios, gaps, max-width, densidad |
| `components_count`, `dos_count`, `donts_count` | INT | Reglas y componentes documentados |
| `description` | TEXT | Descripción del sistema (hasta 2.000 caracteres) |
| `has_design_md` | TEXT | `yes`/`no` |
| `design_md_file` | TEXT | Nombre del archivo original |
| `design_md_bytes` | INT | Tamaño del `.md` original |

## Rubros canónicos

`ai`, `agency`, `architecture`, `automotive`, `beauty`, `crypto`, `design`, `devtools`, `ecommerce`, `education`, `energy`, `entertainment`, `fashion`, `fintech`, `fitness`, `food`, `gaming`, `health`, `hospitality`, `legal`, `logistics`, `manufacturing`, `media`, `nonprofit`, `productivity`, `realestate`, `retail`, `saas`, `sports`, `technology`, `travel`, `other`.

Distribución actual (top): `design` 17.230 · `ecommerce` 4.079 · `saas` 1.354 · `agency` 1.269 · `technology` 831 · `ai` 606 · `fintech` 552 · `architecture` 540 · `media` 511 · `food` 455 · `devtools` 453 · `entertainment` 390 · `crypto` 275 · `fashion` 271 · `health` 241 · `education` 215.

## Estilos canónicos

`minimal-swiss`, `editorial`, `dark-cinematic`, `gradient-mesh`, `glassmorphism`, `brutalist`, `neubrutalism`, `retro-vintage`, `playful-colorful`, `luxury-premium`, `technical-terminal`, `organic-soft`, `typographic`, `monochrome`, `3d-immersive`, `motion-heavy`, `illustration-led`, `photo-led`, `collage`, `bento-grid`, `y2k`, `art-deco`.

No todas las fuentes publican estilos. 21.534 fichas quedan con `design_styles` vacío; cuando no hay señal, el pipeline no inventa un estilo.

## Fuentes y cobertura

| Fuente | Fichas finales | Qué aporta |
|---|---:|---|
| siteinspire | 7.839 | API MCP oficial, taxonomía de estilo/tipo/subject |
| land-book | 7.708 | JSON-LD + screenshots 1200px |
| lapa.ninja | 4.330 | Landing pages, taglines y links directos |
| ecomm.design | 3.177 | E-commerce puro (Playwright) |
| minimal.gallery | 2.546 | WP REST, mucho minimal |
| httpster | 2.281 | Estilos nativos + descripción editorial |
| design.fish | 1.266 | Dataset original |
| designmd.app | 757 | Dataset original |
| shadcn.io | 329 | Dataset original |
| webdesignhot | 184 | Dataset original |
| saaslandingpage | 132 | SaaS con tags de tecnología y fuentes |
| styles.refero.design | 48 | Dataset original |
| getmd.design | 17 | Dataset original |
| voltagent/awesome-design-md | 11 | Dataset original |

Las cifras son fichas finales por fuente principal después del merge; una misma marca puede aparecer en varias fuentes y queda registrada en `sources`/`alt_urls`.

## Pipeline de ingesta

El pipeline vive en `scripts/ingest/` y no tiene dependencias para las fuentes HTTP (usa `curl`).

```bash
# Scrapear todas las fuentes HTTP (siteinspire, land-book, lapa, httpster,
# minimal.gallery, saaslandingpage). Reanudable por caché en Data/raw/cache.
node scripts/ingest/run.mjs --source all --concurrency 6 --category-limit 15

# ecomm.design requiere Chromium/Playwright (usa el install de Scrappy).
node scripts/ingest/ecomm-playwright.mjs

# Clasificar, deduplicar y escribir el siguiente dataset.
node scripts/ingest/merge.mjs \
  --input Data/design-md-library.jsonl \
  --raw Data/raw \
  --out Data/design-md-library.next.jsonl \
  --report Data/ingest-report.md

# Validar y reemplazar los archivos canónicos.
cp Data/design-md-library.next.jsonl Data/design-md-library.jsonl
cp Data/design-md-library.next.csv Data/design-md-library.csv

# Regenerar el payload de la galería.
npm run data
```

La clasificación es determinística: primero usa las etiquetas de la fuente, después puntúa keywords en nombre/descripción/tags/dominio, y finalmente aplica el rubro por defecto de la galería. `design` es el default de las galerías de diseño; `ecommerce` y `saas` son defaults de sus verticales.

## Ejemplos de consulta

```sql
-- Fichas fintech con paleta oscura
SELECT name, url, color_primary, design_styles
FROM designs
WHERE business_type LIKE '%fintech%' AND theme = 'dark'
ORDER BY color_count DESC;

-- Búsqueda de texto completo
SELECT name, url FROM designs_fts WHERE designs_fts MATCH 'glassmorphism fintech' LIMIT 20;

-- Agrupar por rubro
SELECT industry, COUNT(*) FROM designs GROUP BY industry ORDER BY 2 DESC;

-- E-commerce con estilos detectados
SELECT name, industry, design_styles
FROM designs
WHERE industry = 'ecommerce' AND design_styles != ''
LIMIT 50;
```

Python:

```python
import sqlite3
con = sqlite3.connect("design-md-library.db")
con.row_factory = sqlite3.Row
for r in con.execute("SELECT * FROM designs WHERE image_url != '' LIMIT 5"):
    print(r["name"], r["image_url"], r["colors_hex"][:60])
```

Nota: no abras el `.db` directamente desde una carpeta de red (SQLite bloquea); cópialo a local primero si tu herramienta se queja.

## Notas de uso

- Las imágenes son hotlinks a los CDN de cada galería. Algunas (p. ej. `designmd.app`) pueden devolver 404 con el tiempo; las fuentes nuevas se validaron con Chrome UA y responden 200.
- `public/data/designs.json` pesa ~22 MB (≈3 MB gzip). Es el payload que carga la galería.
- Revisa las licencias de cada galería antes de uso comercial masivo. Los datos son interpretaciones extraídas de webs públicas, no guías de marca oficiales.

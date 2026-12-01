<img width="640" height="320" alt="Kolada MCP" src="https://github.com/user-attachments/assets/514f2796-ea48-4e6e-a9c1-20121a7cfeb4" />

# Kolada MCP Server

[![npm version](https://img.shields.io/npm/v/kolada-mcp-server.svg)](https://www.npmjs.com/package/kolada-mcp-server)
[![CI](https://github.com/isakskogstad/Kolada-MCP/actions/workflows/ci.yml/badge.svg)](https://github.com/isakskogstad/Kolada-MCP/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

**Ge din AI-assistent tillgång till statistik om Sveriges alla kommuner och regioner.**

Kolada MCP Server kopplar Claude, ChatGPT, Claude Code, Codex och andra MCP-klienter till [Kolada](https://kolada.se) – en öppen databas med cirka **5 900 nyckeltal** om skola, vård, omsorg, ekonomi, befolkning med mera för **290 kommuner och 21 regioner**. Ställ frågor på vanlig svenska och få källbelagda siffror tillbaka.

> **English:** An MCP server that gives AI assistants access to ~5,900 KPIs for all Swedish municipalities and regions from the open Kolada database. Tool descriptions are in Swedish; the code and this repo's developer docs are in English. Independent project – not affiliated with Kolada/RKA.

Fristående projekt av Isak Skogstad – inte knutet till Kolada eller RKA.

---

## Innehåll

- [Anslut direkt – ingen installation](#anslut-direkt--ingen-installation)
  - [Claude (webb, dator och mobil)](#claude-webb-dator-och-mobil)
  - [ChatGPT](#chatgpt)
  - [Claude Code, Codex och andra klienter](#claude-code-codex-och-andra-klienter)
- [Kom igång på två minuter](#kom-igång-på-två-minuter)
  - [Claude Code](#claude-code)
  - [Codex](#codex)
  - [Andra klienter](#andra-klienter)
- [Så använder du servern](#så-använder-du-servern)
- [Verktyg](#verktyg)
- [Prompts och resurser](#prompts-och-resurser)
- [Inställningar](#inställningar)
- [Kör som HTTP-server](#kör-som-http-server)
- [Felsökning](#felsökning)
- [Bygg vidare på servern](#bygg-vidare-på-servern)
- [Kolada: villkor och källhänvisning](#kolada-villkor-och-källhänvisning)

---

## Anslut direkt – ingen installation

Det finns en öppen, hostad version av servern som du kan ansluta till utan att installera något:

```text
https://kolada-mcp-bsjy.onrender.com/mcp
```

Ingen inloggning, ingen API-nyckel och inget konto behövs. Servern är skrivskyddad och hämtar bara öppen data från Kolada.

> **Bra att veta:** Servern körs på en gratisnivå och somnar efter en stunds inaktivitet. Det första anropet efter en paus kan därför ta upp till en minut – försök igen om klienten ger upp. Alla användare delar på samma hastighetsgräns mot Kolada, och tjänsten drivs utan garantier om tillgänglighet. Behöver du något du kan lita på i drift: [kör servern lokalt](#kom-igång-på-två-minuter) eller [driftsätt en egen](#kör-som-http-server).

### Claude (webb, dator och mobil)

Gäller [claude.ai](https://claude.ai) och Claude-appen för dator. En connector som du lägger till där följer med ditt konto och fungerar sedan även i mobilappen.

1. Öppna **Inställningar → Connectors**.
2. Välj **Lägg till anpassad connector** (_Add custom connector_).
3. Fyll i namnet `Kolada` och adressen `https://kolada-mcp-bsjy.onrender.com/mcp`. Lämna de avancerade OAuth-fälten tomma.
4. Klicka på **Lägg till**.
5. Starta en ny chatt, öppna menyn för verktyg och connectors och kontrollera att Kolada är påslagen. Ställ sedan din fråga.

Anpassade connectors finns för alla Claude-planer, men gratisplanen har en gräns för hur många du kan lägga till. I Team och Enterprise är det en ägare som lägger till connectorn för organisationen, varefter varje medlem ansluter den under sina egna inställningar.

### ChatGPT

ChatGPT ansluter till MCP-servrar via utvecklarläget, som finns på webben för betalplanerna (i arbetsytor för Business, Enterprise och Edu måste en administratör först tillåta det).

1. Öppna **Inställningar → Appar och connectors → Avancerade inställningar** och slå på **Utvecklarläge** (_Developer mode_).
2. Gå tillbaka till **Appar och connectors** och välj **Skapa** (_Create_).
3. Fyll i namnet `Kolada`, adressen `https://kolada-mcp-bsjy.onrender.com/mcp` och välj **Ingen autentisering** (_No authentication_).
4. Bekräfta att du litar på servern och klicka på **Skapa**.
5. Starta en ny chatt, välj Kolada under **+ → Mer** och ställ din fråga.

Menyerna i både Claude och ChatGPT byter namn då och då. Hittar du inte rätt: sök efter "connectors" eller "MCP" i inställningarna – det du ska fylla i är alltid bara adressen ovan, utan autentisering.

### Claude Code, Codex och andra klienter

```bash
# Claude Code
claude mcp add --transport http --scope user kolada https://kolada-mcp-bsjy.onrender.com/mcp

# Codex
codex mcp add kolada --url https://kolada-mcp-bsjy.onrender.com/mcp
```

| Klient     | Konfiguration                                                                                                            |
| ---------- | ------------------------------------------------------------------------------------------------------------------------ |
| Cursor     | `~/.cursor/mcp.json`: `{ "mcpServers": { "kolada": { "url": "https://kolada-mcp-bsjy.onrender.com/mcp" } } }`            |
| VS Code    | `.vscode/mcp.json`: `{ "servers": { "kolada": { "type": "http", "url": "https://kolada-mcp-bsjy.onrender.com/mcp" } } }` |
| Gemini CLI | `~/.gemini/settings.json`: `{ "mcpServers": { "kolada": { "httpUrl": "https://kolada-mcp-bsjy.onrender.com/mcp" } } }`   |

Stödjer din klient bara lokala servrar (stdio) kan du koppla den till den hostade servern med [`mcp-remote`](https://www.npmjs.com/package/mcp-remote):

```json
{
  "mcpServers": {
    "kolada": {
      "command": "npx",
      "args": ["-y", "mcp-remote", "https://kolada-mcp-bsjy.onrender.com/mcp"]
    }
  }
}
```

Servern talar MCP:s Streamable HTTP-transport (`POST /mcp`). Äldre klienter som bara stödjer SSE-transporten kan inte ansluta direkt – använd `mcp-remote` enligt ovan.

---

## Kom igång på två minuter

Vill du hellre köra servern på din egen dator – utan kallstarter och med en egen hastighetsgräns mot Kolada – gör du så här.

**Det enda du behöver** är [Node.js](https://nodejs.org) 20 eller senare. Kontrollera med:

```bash
node --version
```

Du behöver inte installera något annat i förväg. Kommandot `npx -y kolada-mcp-server` hämtar och startar servern, och det är din klient (Claude Code, Codex …) som kör det åt dig. Ingen API-nyckel och inget konto behövs – Koladas data är öppen.

### Claude Code

**Steg 1 – Lägg till servern.** Kör i en terminal:

```bash
claude mcp add --scope user kolada -- npx -y kolada-mcp-server
```

`--scope user` gör servern tillgänglig i alla dina projekt. Utelämnar du flaggan gäller den bara i mappen du står i (`local`). Allt efter `--` är kommandot som startar servern.

**Steg 2 – Kontrollera att den är ansluten.**

```bash
claude mcp list
```

Du ska se raden `kolada: npx -y kolada-mcp-server - ✓ Connected`.

**Steg 3 – Ställ en fråga.** Starta `claude` och skriv till exempel:

```text
Hur har andelen elever i årskurs 9 som är behöriga till gymnasiet utvecklats
i Malmö de senaste tio åren, jämfört med riket?
```

Första gången Claude vill använda ett Kolada-verktyg får du en fråga om att godkänna det. Välj "Yes, don't ask again" om du vill slippa frågan framöver.

**Bra att känna till i Claude Code**

| Vill du …                            | Gör så här                                                                                |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| se status och verktyg i en session   | skriv `/mcp`                                                                              |
| använda en färdig analysmall         | skriv `/mcp__kolada__` och välj i listan, t.ex. `/mcp__kolada__analyze_municipality Lund` |
| bifoga en resurs                     | skriv `@kolada:` och välj, t.ex. `@kolada:kolada://api-info`                              |
| slippa godkänna verktygen varje gång | lägg till `"mcp__kolada__*"` under `permissions.allow` i `~/.claude/settings.json`        |
| ta bort servern                      | `claude mcp remove kolada`                                                                |

<details>
<summary><strong>Dela servern med ditt team via <code>.mcp.json</code></strong></summary>

Lägg en fil som heter `.mcp.json` i projektets rot och checka in den. Alla som öppnar projektet i Claude Code får då en fråga om att godkänna servern.

```json
{
  "mcpServers": {
    "kolada": {
      "command": "npx",
      "args": ["-y", "kolada-mcp-server"]
    }
  }
}
```

Samma sak från terminalen: `claude mcp add --scope project kolada -- npx -y kolada-mcp-server`.

</details>

### Codex

Codex CLI, Codex i IDE:n och Codex-appen delar samma inställningar, så du behöver bara lägga till servern en gång.

**Steg 1 – Lägg till servern.** Kör i en terminal:

```bash
codex mcp add kolada -- npx -y kolada-mcp-server
```

**Steg 2 – Kontrollera att den finns.**

```bash
codex mcp list
```

**Steg 3 – Ställ en fråga.** Starta `codex` och skriv till exempel:

```text
Vilka tio kommuner hade högst kostnad per elev i grundskolan förra året? Använd Kolada.
```

Skriv `/mcp` i Codex för att se anslutna servrar och deras verktyg. Ta bort servern med `codex mcp remove kolada`.

<details>
<summary><strong>Alternativ: redigera <code>~/.codex/config.toml</code> själv</strong></summary>

`codex mcp add` skriver det här åt dig. Du kan också lägga in det för hand – globalt i `~/.codex/config.toml` eller per projekt i `.codex/config.toml` (gäller bara projekt du har markerat som betrodda).

```toml
[mcp_servers.kolada]
command = "npx"
args = ["-y", "kolada-mcp-server"]

# Valfritt:
# startup_timeout_sec = 20   # standard 10 – höj om första starten via npx är långsam
# tool_timeout_sec = 60
```

</details>

### Andra klienter

Servern fungerar i alla klienter som stödjer MCP över stdio. De allra flesta använder samma JSON-format:

```json
{
  "mcpServers": {
    "kolada": {
      "command": "npx",
      "args": ["-y", "kolada-mcp-server"]
    }
  }
}
```

| Klient         | Var konfigurationen läggs                                                                                    |
| -------------- | ------------------------------------------------------------------------------------------------------------ |
| Claude Desktop | Inställningar → Utvecklare → Redigera konfiguration (`claude_desktop_config.json`). Starta om appen efteråt. |
| Cursor         | `~/.cursor/mcp.json` eller `.cursor/mcp.json` i projektet                                                    |
| VS Code        | `.vscode/mcp.json` – observera att toppnyckeln där heter `servers` i stället för `mcpServers`                |
| Gemini CLI     | `~/.gemini/settings.json`                                                                                    |

Använder du redan servern i Claude Desktop kan du importera den till Claude Code med `claude mcp add-from-claude-desktop`.

---

## Så använder du servern

Du behöver inte kunna några ID:n eller verktygsnamn – beskriv bara vad du vill veta. Assistenten slår själv upp rätt kommun och nyckeltal och hämtar siffrorna.

**Exempel på frågor**

- _"Jämför lärartätheten i grundskolan i Stockholm, Göteborg och Malmö."_
- _"Vilka kommuner har lägst andel behöriga till gymnasiet? Visa de tio lägsta."_
- _"Hur har kostnaden för hemtjänst per invånare 80+ utvecklats i Umeå sedan 2015?"_
- _"Finns det något samband mellan lärartäthet och meritvärde i årskurs 9?"_
- _"Hitta grundskolorna i Lund och jämför deras resultat."_
- _"Vilka nyckeltal finns om sjukfrånvaro bland kommunanställda?"_

**Tips för bättre svar**

- Skriv på svenska – nyckeltalens namn och beskrivningar är på svenska.
- Be om jämförelse med **riket** eller med **liknande kommuner** för att sätta en siffra i sitt sammanhang.
- Be assistenten redovisa **nyckeltalets ID och definition**, så kan du kontrollera siffran på [kolada.se](https://kolada.se).
- Senaste året saknar ofta data. Fråga efter "senaste tillgängliga år".

Så här arbetar assistenten bakom kulisserna:

```text
1. search_municipalities   "Malmö"                    →  1280
2. search_kpis             "behöriga gymnasiet åk 9"  →  N15428
3. get_kpi_trend           N15428, 1280, från 2015    →  värden per år + förändring
```

---

## Verktyg

Servern har 21 verktyg. Alla är skrivskyddade – de hämtar bara öppen data.

### Hitta nyckeltal

| Verktyg                      | Vad det gör                                                  |
| ---------------------------- | ------------------------------------------------------------ |
| `search_kpis`                | Fritextsökning bland alla nyckeltal, med rankning och filter |
| `get_kpi`                    | Definition och metadata för ett nyckeltal                    |
| `get_kpis`                   | Metadata för flera nyckeltal samtidigt (max 50)              |
| `list_operating_areas`       | Alla verksamhetsområden med antal nyckeltal                  |
| `get_kpis_by_operating_area` | Nyckeltalen inom ett verksamhetsområde                       |
| `get_kpi_groups`             | Koladas färdiga nyckeltalsgrupper                            |
| `get_kpi_group`              | Nyckeltalen i en grupp                                       |

### Hitta kommuner, regioner och enheter

| Verktyg                       | Vad det gör                                                        |
| ----------------------------- | ------------------------------------------------------------------ |
| `search_municipalities`       | Sök kommuner och regioner och få deras ID                          |
| `get_municipality`            | Namn och typ för ett ID                                            |
| `get_municipality_groups`     | Sök kommungrupper, t.ex. "Storstäder" eller liknande kommuner      |
| `get_municipality_group`      | Medlemmarna i en kommungrupp                                       |
| `search_organizational_units` | Sök skolor, förskolor, äldreboenden m.m.                           |
| `get_organizational_unit`     | Namn, typ och kommun för en enhet                                  |
| `get_ou_types`                | Enhetstyper (V11 = förskola, V15 = grundskola …) med antal enheter |

### Hämta och analysera data

| Verktyg                             | Vad det gör                                                                      |
| ----------------------------------- | -------------------------------------------------------------------------------- |
| `get_kpi_data`                      | Värden per år för en kommun, region, kommungrupp eller enhet, uppdelat på kön    |
| `get_municipality_kpis`             | Vilka nyckeltal som finns för en kommun – valfritt bara de med data ett visst år |
| `compare_municipalities`            | Jämför 2–25 kommuner på ett nyckeltal, med rankning för senaste året             |
| `get_kpi_trend`                     | Utveckling över tid med förändring mellan mätningar                              |
| `analyze_kpi_across_municipalities` | Statistik och topp-/bottenlista över alla kommuner eller regioner                |
| `filter_municipalities_by_kpi`      | Alla kommuner över eller under ett tröskelvärde                                  |
| `compare_kpis`                      | Korrelation mellan två nyckeltal                                                 |

**ID-format**

| Vad         | Format                           | Exempel                   |
| ----------- | -------------------------------- | ------------------------- |
| Nyckeltal   | `N` eller `U` + fem siffror      | `N15033`                  |
| Kommun      | fyrsiffrig kommunkod             | `0180` (Stockholm)        |
| Region      | `0001`–`0025`                    | `0001` (Region Stockholm) |
| Riket       | `0000`                           |                           |
| Kommungrupp | börjar med `G`                   | `G114418`                 |
| Enhet       | enhetstyp + löpnummer            | `V15E018000101`           |
| Kön         | `T` totalt, `M` män, `K` kvinnor |                           |

## Prompts och resurser

**Prompts** är färdiga analysmallar som du själv startar. I Claude Code heter de `/mcp__kolada__<namn>`.

| Prompt                   | Argument                                     | Används för                             |
| ------------------------ | -------------------------------------------- | --------------------------------------- |
| `analyze_municipality`   | `municipality_name`, `focus_areas`           | Översikt av en kommun jämfört med riket |
| `compare_municipalities` | `municipalities`, `kpi_topics`               | Jämföra kommuner inom ett ämne          |
| `trend_analysis`         | `municipality`, `topic`, `years`             | Utveckling över tid                     |
| `find_schools`           | `municipality`, `school_type`, `school_name` | Hitta och jämföra skolor                |
| `regional_comparison`    | `group`, `topic`                             | Jämföra kommunerna i en grupp           |
| `kpi_discovery`          | `query`, `operating_area`                    | Utforska vilka nyckeltal som finns      |

**Resurser** är data som klienten kan bifoga i samtalet:

| URI                       | Innehåll                                            |
| ------------------------- | --------------------------------------------------- |
| `kolada://api-info`       | Begrepp, ID-format, arbetsgång och villkor          |
| `kolada://municipalities` | Alla kommuner och regioner                          |
| `kolada://kpi-catalog`    | Alla nyckeltal (stor – använd hellre `search_kpis`) |

## Inställningar

Allt är valfritt. Servern fungerar utan konfiguration.

| Miljövariabel         | Standard                   | Beskrivning                                        |
| --------------------- | -------------------------- | -------------------------------------------------- |
| `LOG_LEVEL`           | `info`                     | `debug`, `info`, `warn`, `error` eller `silent`    |
| `KOLADA_RATE_LIMIT`   | `5`                        | Max anrop per sekund mot Kolada                    |
| `KOLADA_TIMEOUT`      | `30000`                    | Timeout per anrop, millisekunder                   |
| `KOLADA_CACHE_TTL`    | `86400`                    | Hur länge kataloger cachas, sekunder               |
| `KOLADA_API_BASE_URL` | `https://api.kolada.se/v3` | Bas-URL till Koladas API                           |
| `PORT`                | `3000`                     | Port i HTTP-läge                                   |
| `HOST`                | `127.0.0.1`                | Adress i HTTP-läge (`0.0.0.0` för åtkomst utifrån) |
| `MCP_AUTH_TOKEN`      | –                          | Kräver `Authorization: Bearer <token>` i HTTP-läge |
| `MCP_CORS_ORIGIN`     | `*`                        | Tillåten origin i HTTP-läge                        |

Sätt en variabel när du lägger till servern:

```bash
claude mcp add --scope user --env LOG_LEVEL=warn kolada -- npx -y kolada-mcp-server
codex mcp add kolada --env LOG_LEVEL=warn -- npx -y kolada-mcp-server
```

## Kör som HTTP-server

Vill du dela en server mellan flera användare eller köra den i molnet kan du starta den med MCP:s Streamable HTTP-transport:

```bash
MCP_AUTH_TOKEN="$(openssl rand -base64 32)" HOST=0.0.0.0 npx -y kolada-mcp-server --http
```

Servern svarar på `POST /mcp` och har en hälsokontroll på `GET /health`. Den är tillståndslös (inga sessioner), så flera instanser kan ligga bakom en lastbalanserare. Sätt alltid `MCP_AUTH_TOKEN` om servern går att nå från internet.

Anslut sedan klienterna:

```bash
# Claude Code
claude mcp add --transport http kolada https://din-server.example/mcp \
  --header "Authorization: Bearer DIN_TOKEN"

# Codex – token läses från miljövariabeln KOLADA_MCP_TOKEN
codex mcp add kolada --url https://din-server.example/mcp \
  --bearer-token-env-var KOLADA_MCP_TOKEN
```

### Driftsätt en egen på Render

Repot innehåller en [`render.yaml`](render.yaml) som kör servern på Renders gratisnivå – det är så den [hostade servern](#anslut-direkt--ingen-installation) drivs.

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/isakskogstad/Kolada-MCP)

Bygget är `npm ci --include=dev && npm run build` och startkommandot `node dist/index.js --http`. Render sätter `PORT` själv; det enda som behövs är `HOST=0.0.0.0`. Utan `MCP_AUTH_TOKEN` är servern öppen för alla, vilket fungerar i Claude och ChatGPT utan vidare. Sätter du en token måste klienten kunna skicka en egen `Authorization`-rubrik – det kan Claude Code och Codex, men inte de anpassade connectorerna i Claude och ChatGPT, som bara stödjer OAuth eller ingen autentisering alls.

Gratisnivån stänger ner tjänsten efter cirka 15 minuter utan trafik och väcker den vid nästa anrop, vilket tar upp till en minut.

## Felsökning

| Problem                                        | Lösning                                                                                                                                                        |
| ---------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Servern visas som "failed" eller ansluter inte | Kontrollera `node --version` (minst 20). Kör `npx -y kolada-mcp-server --version` i terminalen – skrivs ett versionsnummer ut fungerar installationen.         |
| Timeout vid första starten                     | `npx` laddar ner paketet första gången. Starta klienten igen, eller höj tidsgränsen: `MCP_TIMEOUT=30000 claude` respektive `startup_timeout_sec = 30` i Codex. |
| Assistenten använder inte Kolada               | Nämn Kolada i frågan ("använd Kolada"), och kontrollera med `/mcp` att servern är ansluten.                                                                    |
| "Inga värden" för ett år                       | Data publiceras med fördröjning. Fråga efter senaste tillgängliga år.                                                                                          |
| Inga värden för män/kvinnor                    | Alla nyckeltal är inte könsuppdelade. `get_kpi` visar `is_divided_by_gender`.                                                                                  |
| Den hostade servern svarar inte direkt         | Den har somnat och startar om, vilket tar upp till en minut. Försök igen. `https://kolada-mcp-bsjy.onrender.com/health` visar när den är uppe.                 |
| Du vill se vad servern gör                     | Sätt `LOG_LEVEL=debug`. Loggarna skrivs till stderr.                                                                                                           |
| Du vill testa verktygen utan en AI-klient      | `npx @modelcontextprotocol/inspector npx -y kolada-mcp-server` öppnar MCP Inspector i webbläsaren.                                                             |

---

## Bygg vidare på servern

Repot är tänkt att vara lätt att förstå och bygga vidare på – både för den som vill förbättra Kolada-servern och för den som vill ha en mall för en egen MCP-server mot ett öppet API.

```bash
git clone https://github.com/isakskogstad/Kolada-MCP.git
cd Kolada-MCP
npm install
npm run dev          # starta från källkod (stdio)
npm run dev:http     # starta i HTTP-läge
npm run check        # typkontroll, lint, formatering, tester och bygge
npm run test:live    # kontraktstester mot riktiga Kolada
npm run smoke        # anropar alla 21 verktyg via en riktig MCP-klient (kräver npm run build)
npm run inspect      # öppna servern i MCP Inspector (kräver npm run build)
```

Peka din klient på den lokala versionen medan du utvecklar:

```bash
npm run build
claude mcp add kolada-dev -- node /absolut/sökväg/Kolada-MCP/dist/index.js
codex mcp add kolada-dev -- node /absolut/sökväg/Kolada-MCP/dist/index.js
```

### Så hänger koden ihop

```text
src/
├── index.ts          Startpunkt: väljer stdio eller HTTP
├── server.ts         Skapar MCP-servern och registrerar verktyg, resurser och prompts
├── http.ts           Streamable HTTP-transport (tillståndslös) med valfri bearer-token
├── config.ts         Läser miljövariabler
├── kolada/
│   ├── client.ts     HTTP-klient: hastighetsbegränsning, omförsök, timeout, paginering
│   ├── api.ts        Typade, cachade anrop: kpis(), municipalityData(), yearData() …
│   └── types.ts      Typer för Koladas svar
├── tools/
│   ├── define.ts     defineTool() + gemensam felhantering och loggning
│   ├── shared.ts     Återanvända Zod-scheman (ID-validering) och hjälpfunktioner
│   ├── kpi.ts        7 verktyg
│   ├── municipality.ts  4 verktyg
│   ├── ou.ts         3 verktyg
│   ├── data.ts       4 verktyg
│   └── analysis.ts   3 verktyg
├── prompts.ts        6 analysmallar
├── resources.ts      3 resurser
└── utils/            cache, fel, logger, statistik
tests/
├── helpers/fake-kolada.ts   Låtsas-Kolada med fixturdata
├── tools.test.ts            End-to-end: riktig MCP-klient → riktig server → låtsas-Kolada
├── http.test.ts             HTTP-transporten med riktig MCP-klient
├── client.test.ts           Paginering, omförsök, felkoder
└── live.test.ts             Kontraktstester mot riktiga API:et (körs veckovis i CI)
scripts/smoke.ts             Startar den byggda servern och anropar varje verktyg mot riktiga Kolada
```

### Lägg till ett verktyg

Ett verktyg är ett namn, en beskrivning som modellen läser, ett Zod-schema och en funktion. Lägg det i passande fil under `src/tools/`:

```ts
defineTool({
  name: 'get_latest_value',
  title: 'Senaste värdet',
  description: 'Hämta det senast publicerade värdet för ett nyckeltal i en kommun.',
  inputSchema: {
    kpi_id: kpiIdSchema.describe('KPI-ID, t.ex. "N15033".'),
    municipality_id: municipalityIdSchema.describe('Kommun-ID, t.ex. "0180".'),
  },
  handler: async ({ kpi_id, municipality_id }) => {
    const rows = await api.municipalityData(kpi_id, [municipality_id]);
    const latest = rows.sort((a, b) => b.period - a.period)[0];
    if (!latest) {
      throw new KoladaError('NO_DATA', 'Inga värden finns.', 'Kontrollera ID:n med get_kpi.');
    }
    return { year: latest.period, values: valuesByGender(latest, 'all'), source: SOURCE };
  },
}),
```

Det är allt – verktyget registreras automatiskt. Returnera vilket JSON-värde som helst; kasta `KoladaError` med ett förslag på nästa steg när något går fel, så kan modellen rätta sig själv. Lägg till ett test i `tests/tools.test.ts`.

### Designprinciper

- **Beskrivningarna är gränssnittet.** Modellen väljer verktyg utifrån `description` och parameterbeskrivningarna. Skriv vad verktyget gör, när det ska användas och ge exempel på värden.
- **Fel ska gå att agera på.** Varje fel har en kod och ett förslag ("Använd search_kpis för att hitta giltiga ID:n"). Tomma resultat förklaras i stället för att bara vara tomma.
- **Kompakta svar.** Svaren är kompakt JSON med namn i klartext, så att modellen inte behöver slå upp ID:n i efterhand eller lägga tokens på onödig data.
- **Validera allt som hamnar i en URL.** Alla ID:n kontrolleras mot strikta mönster innan de skickas till Kolada.
- **Få anrop.** Kataloger cachas ett dygn och söks lokalt. En rankning av alla kommuner kostar ett enda anrop.
- **Aldrig stdout.** I stdio-läge är stdout protokollkanalen. All loggning går till stderr.

### Släppa en ny version

1. Uppdatera `version` i `package.json` och `server.json` samt `CHANGELOG.md`.
2. Skapa och pusha en tagg: `git tag v3.0.1 && git push --tags`.
3. Workflowet `release.yml` publicerar till npm och MCP Registry och skapar en GitHub-release. Det kräver repo-hemligheten `NPM_TOKEN`.

Se [CHANGELOG.md](CHANGELOG.md) för vad som har ändrats mellan versionerna.

---

## Kolada: villkor och källhänvisning

Data kommer från [Kolada](https://kolada.se), som drivs av Rådet för främjande av kommunala analyser (RKA). Koladas villkor för API:et i korthet:

- Det är avgiftsfritt att använda data och kräver inget avtal. Kommersiell användning är tillåten.
- Ange källan: **"Källa: Kolada"**.
- Gör du egna bearbetningar får Kolada inte anges som källa för dem. Statistik som den här servern räknar ut (medelvärden, kvartiler, korrelationer) är sådana bearbetningar – skriv till exempel "egna beräkningar baserade på data från Kolada".
- Du får inte presentera en tjänst som ett officiellt samarbete med RKA/Kolada.
- Data revideras löpande, och nyckeltal kan tillkomma eller tas bort utan avisering.

Fullständiga villkor och API-dokumentation: [kolada.se/om-oss/api](https://kolada.se/om-oss/api/) · [api.kolada.se/v3/docs](https://api.kolada.se/v3/docs)

## Säkerhet

Servern läser bara öppen data och hanterar inga hemligheter utöver den valfria `MCP_AUTH_TOKEN`. Rapportera sårbarheter enligt [SECURITY.md](SECURITY.md).

## Licens

[MIT](LICENSE) © Isak Skogstad

import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ToolContext } from './tools/define.js';
import { municipalityTypeLabel } from './tools/shared.js';

export const API_INFO = `# Kolada

Kolada är en öppen databas med nyckeltal för Sveriges kommuner och regioner. Den drivs av
Rådet för främjande av kommunala analyser (RKA), en ideell förening med staten och Sveriges
Kommuner och Regioner (SKR) som medlemmar.

## Begrepp

- **Nyckeltal (KPI)** – ett mått, t.ex. "Elever i åk 9, meritvärde". ID: N eller U följt av
  fem siffror (t.ex. \`N15033\`). Det finns cirka 5 900 nyckeltal i 22 verksamhetsområden.
- **Kommun/region** – fyrsiffrigt ID. Kommuner har sin kommunkod (\`0180\` = Stockholm),
  regioner \`0001\`–\`0025\` och Riket \`0000\`.
- **Kommungrupp** – ID som börjar med \`G\`. Data för en grupp är gruppens medelvärde.
- **Enhet (OU)** – skola, förskola, äldreboende m.m. ID börjar med enhetstypen, t.ex.
  \`V15\` = grundskola.
- **Kön** – \`T\` = totalt, \`M\` = män, \`K\` = kvinnor. Alla nyckeltal är inte könsuppdelade.

## Arbetsgång

1. Hitta kommunens ID med \`search_municipalities\`.
2. Hitta nyckeltalets ID med \`search_kpis\` (svenska sökord) och läs definitionen med \`get_kpi\`.
3. Hämta värden med \`get_kpi_data\`, jämför med \`compare_municipalities\`, följ utvecklingen
   med \`get_kpi_trend\` eller ranka alla kommuner med \`analyze_kpi_across_municipalities\`.

## Villkor

- Ange alltid **"Källa: Kolada"** när data redovisas.
- Egna bearbetningar (t.ex. medelvärden och korrelationer som den här servern räknar ut) får
  inte presenteras som Koladas uppgifter – skriv "egna beräkningar baserade på data från Kolada".
- Data revideras löpande och nyckeltal kan tillkomma eller tas bort utan avisering.

API-dokumentation: https://api.kolada.se/v3/docs · Om API:et: https://kolada.se/om-oss/api/
`;

export function registerResources(server: McpServer, { api }: ToolContext): void {
  server.registerResource(
    'municipalities',
    'kolada://municipalities',
    {
      title: 'Kommuner och regioner',
      description: 'Alla 290 kommuner, 21 regioner och Riket med ID och typ.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const municipalities = await api.municipalities();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              municipalities.map((m) => ({
                id: m.id,
                title: m.title,
                type: municipalityTypeLabel(m),
              }))
            ),
          },
        ],
      };
    }
  );

  server.registerResource(
    'kpi-catalog',
    'kolada://kpi-catalog',
    {
      title: 'Nyckeltalskatalog',
      description:
        'Alla nyckeltal med ID, titel, verksamhetsområde och typ (K = kommun, L = region, A = båda). Stor resurs – använd hellre verktyget search_kpis.',
      mimeType: 'application/json',
    },
    async (uri) => {
      const kpis = await api.kpis();
      return {
        contents: [
          {
            uri: uri.href,
            mimeType: 'application/json',
            text: JSON.stringify(
              kpis.map((k) => ({
                id: k.id,
                title: k.title,
                operating_area: k.operating_area,
                municipality_type: k.municipality_type,
              }))
            ),
          },
        ],
      };
    }
  );

  server.registerResource(
    'api-info',
    'kolada://api-info',
    {
      title: 'Om Kolada',
      description: 'Begrepp, ID-format, rekommenderad arbetsgång och användarvillkor.',
      mimeType: 'text/markdown',
    },
    async (uri) => ({
      contents: [{ uri: uri.href, mimeType: 'text/markdown', text: API_INFO }],
    })
  );
}

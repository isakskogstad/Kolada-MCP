import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';

/**
 * Prompts are reusable, user-invoked workflow templates. Each one tells the model which
 * tools to call, in which order, for a common kind of analysis.
 */

const CLOSING =
  'Läs nyckeltalens definitioner (get_kpi) innan du tolkar värdena, och ange "Källa: Kolada" i svaret.';

const userMessage = (text: string) => ({
  messages: [{ role: 'user' as const, content: { type: 'text' as const, text } }],
});

export function registerPrompts(server: McpServer): void {
  server.registerPrompt(
    'analyze_municipality',
    {
      title: 'Analysera en kommun',
      description: 'Översikt över en kommuns nyckeltal, jämfört med Riket.',
      argsSchema: {
        municipality_name: z.string().describe('Kommunens namn, t.ex. "Uppsala".'),
        focus_areas: z
          .string()
          .optional()
          .describe('Områden att fokusera på, t.ex. "grundskola, äldreomsorg".'),
      },
    },
    ({ municipality_name, focus_areas }) =>
      userMessage(`Analysera ${municipality_name} med data från Kolada.
${focus_areas ? `Fokusera på: ${focus_areas}.` : 'Ge en bred översikt över de viktigaste verksamhetsområdena.'}

Arbetsgång:
1. Hitta kommunens ID med search_municipalities (query = "${municipality_name}").
2. Hitta 4–8 centrala nyckeltal med search_kpis${focus_areas ? ` (sök på: ${focus_areas})` : ' eller list_operating_areas och get_kpis_by_operating_area'}.
3. Jämför kommunen med Riket ("0000") via compare_municipalities för varje nyckeltal.
4. Titta på utvecklingen över tid med get_kpi_trend för de mest intressanta nyckeltalen.

Sammanfatta styrkor, svagheter och tydliga trender. ${CLOSING}`)
  );

  server.registerPrompt(
    'compare_municipalities',
    {
      title: 'Jämför kommuner',
      description: 'Jämför två eller flera kommuner inom ett ämne.',
      argsSchema: {
        municipalities: z
          .string()
          .describe('Kommuner att jämföra, kommaseparerade, t.ex. "Lund, Linköping, Umeå".'),
        kpi_topics: z.string().describe('Ämne att jämföra, t.ex. "gymnasieskola" eller "ekonomi".'),
      },
    },
    ({ municipalities, kpi_topics }) =>
      userMessage(`Jämför kommunerna ${municipalities} inom ${kpi_topics} med data från Kolada.

Arbetsgång:
1. Hitta varje kommuns ID med search_municipalities.
2. Välj 3–6 relevanta nyckeltal med search_kpis (sök på: ${kpi_topics}).
3. Kör compare_municipalities för varje nyckeltal. Ta med Riket ("0000") som referens.

Redovisa resultatet i en tabell per nyckeltal och kommentera de största skillnaderna. Tänk på att kommunernas förutsättningar (storlek, demografi) skiljer sig. ${CLOSING}`)
  );

  server.registerPrompt(
    'trend_analysis',
    {
      title: 'Trendanalys',
      description: 'Analysera hur ett område har utvecklats över tid i en kommun.',
      argsSchema: {
        municipality: z.string().describe('Kommunens namn.'),
        topic: z.string().describe('Ämne, t.ex. "hemtjänst" eller "skolresultat".'),
        years: z.string().optional().describe('Antal år bakåt (standard: 10).'),
      },
    },
    ({ municipality, topic, years }) => {
      const span = Number.parseInt(years ?? '', 10) || 10;
      const startYear = new Date().getFullYear() - span;
      return userMessage(`Analysera utvecklingen inom ${topic} i ${municipality} de senaste ${span} åren med data från Kolada.

Arbetsgång:
1. Hitta kommunens ID med search_municipalities (query = "${municipality}").
2. Välj 2–4 nyckeltal med search_kpis (sök på: ${topic}).
3. Kör get_kpi_trend för varje nyckeltal med start_year = ${startYear}.
4. Kör samma trend för Riket ("0000") för att se om kommunen följer eller avviker från landet.

Beskriv riktning, brytpunkter och hur kommunen står sig mot Riket. Spekulera inte om orsaker utan stöd i data. ${CLOSING}`);
    }
  );

  server.registerPrompt(
    'find_schools',
    {
      title: 'Hitta och jämför skolor',
      description: 'Hitta skolor i en kommun och jämför deras resultat.',
      argsSchema: {
        municipality: z.string().describe('Kommunens namn.'),
        school_type: z
          .enum(['förskola', 'grundskola', 'gymnasieskola'])
          .optional()
          .describe('Skolform (standard: grundskola).'),
        school_name: z.string().optional().describe('Del av skolans namn.'),
      },
    },
    ({ municipality, school_type, school_name }) => {
      const type = school_type ?? 'grundskola';
      const ouType = { förskola: 'V11', grundskola: 'V15', gymnasieskola: 'V17' }[type];
      return userMessage(`Hitta ${type === 'förskola' ? 'förskolor' : type === 'grundskola' ? 'grundskolor' : 'gymnasieskolor'} i ${municipality}${school_name ? ` med namn som innehåller "${school_name}"` : ''} och jämför dem med data från Kolada.

Arbetsgång:
1. Hitta kommunens ID med search_municipalities (query = "${municipality}").
2. Sök enheter med search_organizational_units (municipality = kommunens ID, ou_type = "${ouType}"${school_name ? `, query = "${school_name}"` : ''}).
3. Hitta nyckeltal som finns på enhetsnivå med search_kpis (has_ou_data = true, sök t.ex. på "${type}").
4. Hämta värden per skola med get_kpi_data (ou_id = enhetens ID) och kommunens värde som referens (municipality_id).

Redovisa skolorna i en tabell. Små enheter kan sakna värden av sekretesskäl. ${CLOSING}`);
    }
  );

  server.registerPrompt(
    'regional_comparison',
    {
      title: 'Jämför inom en kommungrupp',
      description: 'Jämför kommunerna i en grupp, t.ex. ett län eller "Storstäder".',
      argsSchema: {
        group: z
          .string()
          .describe('Gruppens namn, t.ex. "Storstäder" eller "Skåne läns kommuner".'),
        topic: z.string().optional().describe('Ämne att jämföra, t.ex. "äldreomsorg".'),
      },
    },
    ({ group, topic }) =>
      userMessage(`Jämför kommunerna i gruppen "${group}"${topic ? ` inom ${topic}` : ''} med data från Kolada.

Arbetsgång:
1. Hitta gruppen med get_municipality_groups (query = "${group}").
2. Hämta medlemmarna med get_municipality_group.
3. Välj 2–4 nyckeltal med search_kpis${topic ? ` (sök på: ${topic})` : ''}.
4. Kör compare_municipalities med medlemmarnas ID (max 25 åt gången). Gruppens eget ID kan tas med för att få gruppens medelvärde.

Lyft fram mönster, toppnoteringar och avvikare inom gruppen. ${CLOSING}`)
  );

  server.registerPrompt(
    'kpi_discovery',
    {
      title: 'Utforska nyckeltal',
      description: 'Ta reda på vilka nyckeltal som finns inom ett ämne.',
      argsSchema: {
        query: z.string().optional().describe('Sökord, t.ex. "sjukfrånvaro".'),
        operating_area: z.string().optional().describe('Verksamhetsområde, t.ex. "Gymnasieskola".'),
      },
    },
    ({ query, operating_area }) =>
      userMessage(`Utforska vilka nyckeltal Kolada har${query ? ` om "${query}"` : ''}${operating_area ? ` inom verksamhetsområdet "${operating_area}"` : ''}.

Arbetsgång:
1. ${operating_area ? `Lista områdets nyckeltal med get_kpis_by_operating_area (operating_area = "${operating_area}").` : 'Få överblick med list_operating_areas.'}
2. ${query ? `Sök med search_kpis (query = "${query}").` : 'Sök vidare med search_kpis och svenska sökord.'}
3. Titta efter färdiga samlingar med get_kpi_groups.
4. Läs definitionen av de mest relevanta nyckeltalen med get_kpi.

Sammanfatta de mest användbara nyckeltalen: ID, vad de mäter, om de är könsuppdelade och om de finns per enhet (has_ou_data).`)
  );
}

import { z } from 'zod';
import { KoladaError } from '../utils/errors.js';
import { defineTool, type ToolContext } from './define.js';
import {
  fold,
  groupIdSchema,
  limitSchema,
  municipalityIdSchema,
  municipalityTypeLabel,
  municipalityTypeSchema,
  offsetSchema,
  paginate,
} from './shared.js';

export function municipalityTools({ api }: ToolContext) {
  return [
    defineTool({
      name: 'search_municipalities',
      title: 'Sök kommuner och regioner',
      description:
        'Sök bland Sveriges 290 kommuner och 21 regioner för att hitta deras ID. Kommun-ID är den fyrsiffriga kommunkoden (Stockholm = "0180"), regioner har ID "0001"–"0025" och Riket (hela landet) har "0000". Utan sökord listas alla.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Del av namnet, t.ex. "Malmö" eller "Västra Götaland".'),
        municipality_type: municipalityTypeSchema.default('all'),
      },
      handler: async ({ query, municipality_type }) => {
        let municipalities = await api.municipalities();
        if (municipality_type !== 'all') {
          municipalities = municipalities.filter((m) => m.type === municipality_type);
        }
        if (query) {
          const needle = fold(query);
          municipalities = municipalities.filter(
            (m) => fold(m.title).includes(needle) || m.id === query.trim()
          );
          // Exact and prefix matches first: "Hallsberg" before "Hallstahammar" for "halls".
          const rank = (title: string) =>
            fold(title) === needle ? 0 : fold(title).startsWith(needle) ? 1 : 2;
          municipalities = [...municipalities].sort((a, b) => rank(a.title) - rank(b.title));
        }
        return {
          count: municipalities.length,
          municipalities: municipalities.map((m) => ({
            id: m.id,
            title: m.title,
            type: municipalityTypeLabel(m),
          })),
        };
      },
    }),

    defineTool({
      name: 'get_municipality',
      title: 'Hämta kommun eller region',
      description: 'Hämta namn och typ för en kommun eller region via dess ID.',
      inputSchema: {
        municipality_id: municipalityIdSchema.describe('Kommun- eller region-ID, t.ex. "0180".'),
      },
      handler: async ({ municipality_id }) => {
        const municipality = (await api.municipalityIndex()).get(municipality_id);
        if (!municipality) {
          throw new KoladaError(
            'NOT_FOUND',
            `Ingen kommun eller region har ID "${municipality_id}".`,
            'Använd search_municipalities för att hitta rätt ID.'
          );
        }
        return {
          id: municipality.id,
          title: municipality.title,
          type: municipalityTypeLabel(municipality),
        };
      },
    }),

    defineTool({
      name: 'get_municipality_groups',
      title: 'Lista kommungrupper',
      description:
        'Sök bland Koladas kommungrupper, t.ex. "Storstäder", "Liknande kommuner grundskola, Lund" eller länsgrupper. Kolada har över 3 000 grupper – ange ett sökord. Ett grupp-ID kan användas som municipality_id i dataverktygen för att få gruppens medelvärde.',
      inputSchema: {
        query: z.string().optional().describe('Del av gruppens namn, t.ex. "storstäder".'),
        limit: limitSchema(50, 200),
        offset: offsetSchema,
      },
      handler: async ({ query, limit, offset }) => {
        let groups = await api.municipalityGroups();
        if (query) {
          const needle = fold(query);
          groups = groups.filter((g) => fold(g.title).includes(needle));
        }
        const { page, ...paging } = paginate(groups, limit, offset);
        return {
          ...paging,
          groups: page.map((g) => ({ id: g.id, title: g.title, member_count: g.members.length })),
        };
      },
    }),

    defineTool({
      name: 'get_municipality_group',
      title: 'Hämta kommungrupp',
      description:
        'Hämta en kommungrupp med alla medlemmar (ID och namn). Använd medlemmarnas ID i compare_municipalities för att jämföra dem.',
      inputSchema: { group_id: groupIdSchema.describe('Grupp-ID från get_municipality_groups.') },
      handler: async ({ group_id }) => {
        const group = (await api.municipalityGroups()).find((g) => g.id === group_id);
        if (!group) {
          throw new KoladaError(
            'NOT_FOUND',
            `Kommungruppen "${group_id}" finns inte.`,
            'Använd get_municipality_groups för att hitta giltiga grupp-ID:n.'
          );
        }
        return {
          id: group.id,
          title: group.title,
          member_count: group.members.length,
          members: group.members.map((m) => ({ id: m.member_id, title: m.member_title })),
        };
      },
    }),
  ];
}

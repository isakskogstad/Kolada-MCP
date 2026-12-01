import { z } from 'zod';
import type { Kpi } from '../kolada/types.js';
import { KoladaError } from '../utils/errors.js';
import { defineTool, type ToolContext } from './define.js';
import { fold, groupIdSchema, kpiIdSchema, limitSchema, offsetSchema, paginate } from './shared.js';

const TYPE_LABELS = { K: 'Kommun', L: 'Region', A: 'Kommun och region' } as const;

function describeKpi(kpi: Kpi) {
  return {
    id: kpi.id,
    title: kpi.title,
    description: kpi.description,
    operating_area: kpi.operating_area,
    perspective: kpi.perspective,
    municipality_type: kpi.municipality_type,
    municipality_type_label: TYPE_LABELS[kpi.municipality_type] ?? kpi.municipality_type,
    is_divided_by_gender: kpi.is_divided_by_gender,
    has_ou_data: kpi.has_ou_data,
    publ_period: kpi.publ_period,
    publication_date: kpi.publication_date,
    prel_publication_date: kpi.prel_publication_date,
  };
}

function summarizeKpi(kpi: Kpi) {
  return {
    id: kpi.id,
    title: kpi.title,
    description: kpi.description,
    operating_area: kpi.operating_area,
    municipality_type: kpi.municipality_type,
    is_divided_by_gender: kpi.is_divided_by_gender,
    has_ou_data: kpi.has_ou_data,
  };
}

/**
 * Rank KPIs against a free-text query. Every word must occur in the id, title or
 * description; title hits weigh more. Falls back to "any word" if nothing matches all.
 */
export function rankKpis(kpis: Kpi[], query: string): { matches: Kpi[]; partial: boolean } {
  const phrase = query.trim().toLowerCase();
  const words = phrase.split(/\s+/).filter(Boolean);
  if (words.length === 0) return { matches: kpis, partial: false };

  const scored = kpis.map((kpi) => {
    const id = kpi.id.toLowerCase();
    const title = kpi.title.toLowerCase();
    const description = (kpi.description ?? '').toLowerCase();
    let matched = 0;
    let score = 0;
    for (const word of words) {
      if (id === word) {
        matched++;
        score += 20;
      } else if (title.includes(word)) {
        matched++;
        score += 3;
      } else if (description.includes(word)) {
        matched++;
        score += 1;
      }
    }
    if (words.length > 1 && title.includes(phrase)) score += 5;
    return { kpi, matched, score };
  });

  const byScore = (a: (typeof scored)[number], b: (typeof scored)[number]) =>
    b.score - a.score ||
    a.kpi.title.length - b.kpi.title.length ||
    a.kpi.id.localeCompare(b.kpi.id);

  const full = scored.filter((s) => s.matched === words.length).sort(byScore);
  if (full.length > 0) return { matches: full.map((s) => s.kpi), partial: false };

  const some = scored
    .filter((s) => s.matched > 0)
    .sort((a, b) => b.matched - a.matched || byScore(a, b));
  return { matches: some.map((s) => s.kpi), partial: some.length > 0 };
}

function filterByArea(kpis: Kpi[], area: string): Kpi[] {
  const needle = fold(area);
  return kpis.filter((k) => k.operating_area && fold(k.operating_area).includes(needle));
}

export function kpiTools({ api }: ToolContext) {
  return [
    defineTool({
      name: 'search_kpis',
      title: 'Sök nyckeltal',
      description:
        'Sök bland Koladas cirka 5 900 nyckeltal (KPI:er) med fritext. Använd svenska sökord, t.ex. "meritvärde årskurs 9" eller "kostnad hemtjänst". Alla ord måste finnas i titel eller beskrivning; träffar i titeln rankas högst. Kan filtreras på verksamhetsområde, kommuntyp och om data finns på enhetsnivå. Börja här för att hitta rätt KPI-ID.',
      inputSchema: {
        query: z
          .string()
          .optional()
          .describe('Sökord på svenska. Utelämna för att bara använda filtren.'),
        operating_area: z
          .string()
          .optional()
          .describe(
            'Del av verksamhetsområdets namn, t.ex. "Grundskola". Se list_operating_areas.'
          ),
        municipality_type: z
          .enum(['K', 'L'])
          .optional()
          .describe('K = nyckeltal för kommuner, L = nyckeltal för regioner.'),
        has_ou_data: z
          .boolean()
          .optional()
          .describe('true = bara nyckeltal som även finns per enhet (skola, boende osv.).'),
        limit: limitSchema(20, 100),
        offset: offsetSchema,
      },
      handler: async ({ query, operating_area, municipality_type, has_ou_data, limit, offset }) => {
        let kpis = await api.kpis();
        if (operating_area) kpis = filterByArea(kpis, operating_area);
        if (municipality_type) {
          kpis = kpis.filter(
            (k) => k.municipality_type === municipality_type || k.municipality_type === 'A'
          );
        }
        if (has_ou_data !== undefined) kpis = kpis.filter((k) => k.has_ou_data === has_ou_data);

        const { matches, partial } = rankKpis(kpis, query ?? '');
        const { page, ...paging } = paginate(matches, limit, offset);
        return {
          ...paging,
          ...(partial
            ? { note: 'Inget nyckeltal innehöll alla sökord – visar de som matchar flest.' }
            : {}),
          ...(matches.length === 0
            ? { suggestion: 'Prova färre eller mer allmänna sökord, eller list_operating_areas.' }
            : {}),
          kpis: page.map(summarizeKpi),
        };
      },
    }),

    defineTool({
      name: 'get_kpi',
      title: 'Hämta nyckeltal',
      description:
        'Hämta metadata för ett nyckeltal: titel, definition, verksamhetsområde, om det är könsuppdelat, om det finns per enhet och när det publiceras. Läs beskrivningen innan du tolkar värden – där framgår enhet och beräkning.',
      inputSchema: { kpi_id: kpiIdSchema.describe('KPI-ID, t.ex. "N15033".') },
      handler: async ({ kpi_id }) => describeKpi(await api.requireKpi(kpi_id)),
    }),

    defineTool({
      name: 'get_kpis',
      title: 'Hämta flera nyckeltal',
      description: 'Hämta metadata för flera nyckeltal på en gång (max 50 KPI-ID:n).',
      inputSchema: {
        kpi_ids: z.array(kpiIdSchema).min(1).max(50).describe('Lista med KPI-ID:n.'),
      },
      handler: async ({ kpi_ids }) => {
        const index = await api.kpiIndex();
        const unique = [...new Set(kpi_ids)];
        const found = unique.flatMap((id) => index.get(id) ?? []);
        return {
          requested: unique.length,
          found: found.length,
          not_found: unique.filter((id) => !index.has(id)),
          kpis: found.map(describeKpi),
        };
      },
    }),

    defineTool({
      name: 'get_kpi_groups',
      title: 'Lista nyckeltalsgrupper',
      description:
        'Lista Koladas färdiga nyckeltalsgrupper (tematiska samlingar, t.ex. "Förskola Övergripande"). Bra för att hitta en uppsättning relaterade nyckeltal inom ett ämne.',
      inputSchema: {
        query: z.string().optional().describe('Filtrera på del av gruppens namn.'),
        limit: limitSchema(50, 200),
        offset: offsetSchema,
      },
      handler: async ({ query, limit, offset }) => {
        let groups = await api.kpiGroups();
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
      name: 'get_kpi_group',
      title: 'Hämta nyckeltalsgrupp',
      description: 'Hämta en nyckeltalsgrupp med alla ingående nyckeltal (ID och titel).',
      inputSchema: { group_id: groupIdSchema.describe('Grupp-ID från get_kpi_groups.') },
      handler: async ({ group_id }) => {
        const group = (await api.kpiGroups()).find((g) => g.id === group_id);
        if (!group) {
          throw new KoladaError(
            'NOT_FOUND',
            `Nyckeltalsgruppen "${group_id}" finns inte.`,
            'Använd get_kpi_groups för att hitta giltiga grupp-ID:n.'
          );
        }
        return {
          id: group.id,
          title: group.title,
          member_count: group.members.length,
          kpis: group.members.map((m) => ({ id: m.member_id, title: m.member_title })),
        };
      },
    }),

    defineTool({
      name: 'list_operating_areas',
      title: 'Lista verksamhetsområden',
      description:
        'Lista alla verksamhetsområden i Kolada (t.ex. "Grundskola åk 0-9 inkl förskoleklass", "Hälso- och sjukvård") med antal nyckeltal per område. Ger en överblick över vilken data som finns.',
      inputSchema: {},
      handler: async () => {
        const kpis = await api.kpis();
        const counts = new Map<string, number>();
        for (const kpi of kpis) {
          const area = kpi.operating_area ?? 'Övrigt';
          counts.set(area, (counts.get(area) ?? 0) + 1);
        }
        return {
          total_kpis: kpis.length,
          operating_areas: [...counts]
            .sort((a, b) => b[1] - a[1])
            .map(([name, kpi_count]) => ({ name, kpi_count })),
        };
      },
    }),

    defineTool({
      name: 'get_kpis_by_operating_area',
      title: 'Nyckeltal per verksamhetsområde',
      description:
        'Lista nyckeltalen inom ett verksamhetsområde. Ange hela eller delar av områdets namn (se list_operating_areas).',
      inputSchema: {
        operating_area: z.string().min(2).describe('Verksamhetsområde, t.ex. "Gymnasieskola".'),
        limit: limitSchema(50, 200),
        offset: offsetSchema,
      },
      handler: async ({ operating_area, limit, offset }) => {
        const matches = filterByArea(await api.kpis(), operating_area);
        if (matches.length === 0) {
          throw new KoladaError(
            'NOT_FOUND',
            `Inget verksamhetsområde matchar "${operating_area}".`,
            'Använd list_operating_areas för att se de områden som finns.'
          );
        }
        const { page, ...paging } = paginate(matches, limit, offset);
        return {
          operating_areas: [...new Set(matches.map((k) => k.operating_area))],
          ...paging,
          kpis: page.map(summarizeKpi),
        };
      },
    }),
  ];
}

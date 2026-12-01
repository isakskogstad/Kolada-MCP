import { z } from 'zod';
import type { OrganizationalUnit } from '../kolada/types.js';
import { KoladaError } from '../utils/errors.js';
import { defineTool, type ToolContext } from './define.js';
import {
  fold,
  limitSchema,
  municipalityIdSchema,
  offsetSchema,
  ouIdSchema,
  paginate,
} from './shared.js';

/**
 * The first three characters of a unit id tell what kind of unit it is. Kolada does not
 * publish this list through the API; the labels below are derived from the units themselves.
 * Prefixes missing here are still returned by get_ou_types, with example names.
 */
export const OU_TYPE_LABELS: Record<string, string> = {
  V11: 'Förskola',
  V15: 'Grundskola',
  V17: 'Gymnasieskola',
  V21: 'Hemtjänst',
  V23: 'Särskilt boende för äldre',
  V25: 'Gruppbostad LSS',
  V26: 'Daglig verksamhet LSS',
  V28: 'Daglig verksamhet LSS',
  V29: 'Gruppbostad LSS',
  V30: 'Servicebostad LSS',
  V31: 'Boendestöd',
  V34: 'Sysselsättning (socialpsykiatri)',
  V36: 'Personlig assistans',
  V45: 'Stadsdel',
  V60: 'Sjukhus (fastigheter)',
  V70: 'Sjukhus och kliniker',
};

const ouType = (unit: OrganizationalUnit) => unit.id.slice(0, 3);

export function ouTools({ api }: ToolContext) {
  return [
    defineTool({
      name: 'search_organizational_units',
      title: 'Sök enheter',
      description:
        'Sök enheter (skolor, förskolor, äldreboenden, hemtjänstenheter m.m.) för att hitta deras ID. Filtrera på namn, kommun och enhetstyp (t.ex. "V15" = grundskola, se get_ou_types). Ange helst en kommun – det ger snabbast svar. Enhets-ID används som ou_id i get_kpi_data.',
      inputSchema: {
        query: z.string().optional().describe('Del av enhetens namn, t.ex. "Vasaskolan".'),
        municipality: municipalityIdSchema
          .optional()
          .describe('Kommun-ID (fyra siffror) att söka inom.'),
        ou_type: z
          .string()
          .trim()
          .toUpperCase()
          .regex(/^V\d{2}$/, 'Enhetstyp är V följt av två siffror, t.ex. "V15".')
          .optional()
          .describe(
            'Enhetstyp, t.ex. "V11" (förskola), "V15" (grundskola), "V17" (gymnasieskola).'
          ),
        limit: limitSchema(20, 100),
        offset: offsetSchema,
      },
      handler: async ({ query, municipality, ou_type, limit, offset }) => {
        let units = municipality
          ? await api.organizationalUnitsIn(municipality)
          : await api.organizationalUnits();
        if (ou_type) units = units.filter((u) => ouType(u) === ou_type);
        if (query) {
          const needle = fold(query);
          units = units.filter((u) => fold(u.title).includes(needle));
        }

        const municipalities = await api.municipalityIndex();
        const { page, ...paging } = paginate(units, limit, offset);
        return {
          ...paging,
          organizational_units: page.map((u) => ({
            id: u.id,
            title: u.title,
            ou_type: ouType(u),
            ou_type_label: OU_TYPE_LABELS[ouType(u)] ?? null,
            municipality_id: u.municipality,
            municipality: municipalities.get(u.municipality)?.title ?? null,
          })),
        };
      },
    }),

    defineTool({
      name: 'get_organizational_unit',
      title: 'Hämta enhet',
      description: 'Hämta namn, typ och kommun för en enhet via dess ID.',
      inputSchema: { ou_id: ouIdSchema.describe('Enhets-ID, t.ex. "V15E018000101".') },
      handler: async ({ ou_id }) => {
        const unit = await api.organizationalUnit(ou_id);
        if (!unit) {
          throw new KoladaError(
            'NOT_FOUND',
            `Ingen enhet har ID "${ou_id}".`,
            'Använd search_organizational_units för att hitta rätt ID.'
          );
        }
        return {
          id: unit.id,
          title: unit.title,
          ou_type: ouType(unit),
          ou_type_label: OU_TYPE_LABELS[ouType(unit)] ?? null,
          municipality_id: unit.municipality,
          municipality: (await api.municipalityName(unit.municipality)) ?? null,
        };
      },
    }),

    defineTool({
      name: 'get_ou_types',
      title: 'Lista enhetstyper',
      description:
        'Lista de enhetstyper som finns i Kolada (prefixet i enhets-ID:t, t.ex. V11 = förskola, V15 = grundskola) med antal enheter och exempel på namn. Första anropet hämtar alla cirka 35 000 enheter och kan ta några sekunder.',
      inputSchema: {},
      handler: async () => {
        const byType = new Map<string, { count: number; examples: string[] }>();
        for (const unit of await api.organizationalUnits()) {
          const entry = byType.get(ouType(unit)) ?? { count: 0, examples: [] };
          entry.count++;
          if (entry.examples.length < 3) entry.examples.push(unit.title);
          byType.set(ouType(unit), entry);
        }
        return {
          note: 'Benämningarna är vägledande – Kolada publicerar ingen officiell typlista i API:et.',
          ou_types: [...byType]
            .sort((a, b) => b[1].count - a[1].count)
            .map(([prefix, { count, examples }]) => ({
              ou_type: prefix,
              label: OU_TYPE_LABELS[prefix] ?? null,
              unit_count: count,
              examples,
            })),
        };
      },
    }),
  ];
}

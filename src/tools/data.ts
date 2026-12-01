import { z } from 'zod';
import type { DataRow, Gender, Kpi } from '../kolada/types.js';
import { KoladaError } from '../utils/errors.js';
import { round } from '../utils/stats.js';
import { defineTool, type ToolContext } from './define.js';
import {
  SOURCE,
  fold,
  genderFilterSchema,
  kpiIdSchema,
  limitSchema,
  municipalityIdSchema,
  municipalityTypeLabel,
  offsetSchema,
  ouIdSchema,
  paginate,
  valueFor,
  valuesByGender,
  yearSchema,
  yearsSchema,
} from './shared.js';

const DEFAULT_COMPARISON_YEARS = 5;

const kpiRef = (kpi: Kpi) => ({ id: kpi.id, title: kpi.title });

/** Turn API rows into `[{ year, values: { T, M, K } }]`, oldest first, dropping empty rows. */
function toSeries(rows: DataRow[], gender: Gender | 'all') {
  return [...rows]
    .sort((a, b) => a.period - b.period)
    .flatMap((row) => {
      const values = valuesByGender(row, gender);
      return values ? [{ year: row.period, values }] : [];
    });
}

/** Explain the most likely reason a query came back empty. */
function emptyHint(kpi: Kpi, options: { gender: Gender | 'all'; years?: number[]; unit: boolean }) {
  if (options.unit && !kpi.has_ou_data) {
    return 'Nyckeltalet finns inte på enhetsnivå (has_ou_data = false). Hämta det per kommun i stället.';
  }
  if ((options.gender === 'M' || options.gender === 'K') && !kpi.is_divided_by_gender) {
    return 'Nyckeltalet är inte könsuppdelat. Använd gender = "T".';
  }
  if (options.years?.length) {
    return 'Inga värden för de valda åren. Utelämna years för att se vilka år som har data.';
  }
  return 'Inga värden finns publicerade. Kontrollera med get_kpi att nyckeltalet gäller den här typen av kommun/region.';
}

export function dataTools({ api }: ToolContext) {
  return [
    defineTool({
      name: 'get_kpi_data',
      title: 'Hämta nyckeltalsvärden',
      description:
        'Hämta värden för ett nyckeltal i en kommun, region, kommungrupp eller enhet (skola, boende osv.), per år. Ange antingen municipality_id eller ou_id. Riket har municipality_id "0000". Värden returneras per kön: T = totalt, M = män, K = kvinnor. Ange alltid "Källa: Kolada" när du redovisar siffrorna.',
      inputSchema: {
        kpi_id: kpiIdSchema.describe('KPI-ID, t.ex. "N15033". Hitta det med search_kpis.'),
        municipality_id: municipalityIdSchema
          .optional()
          .describe('Kommun-, region- eller kommungrupps-ID. Ange detta ELLER ou_id.'),
        ou_id: ouIdSchema.optional().describe('Enhets-ID. Ange detta ELLER municipality_id.'),
        years: yearsSchema,
        gender: genderFilterSchema.default('all'),
      },
      handler: async ({ kpi_id, municipality_id, ou_id, years, gender }) => {
        if (Boolean(municipality_id) === Boolean(ou_id)) {
          throw new KoladaError(
            'INVALID_INPUT',
            'Ange exakt en av municipality_id och ou_id.',
            'Använd municipality_id för en kommun/region eller ou_id för en enskild enhet.'
          );
        }
        const kpi = await api.requireKpi(kpi_id);

        let entity: { id: string; name: string; type: string };
        let rows: DataRow[];
        if (ou_id) {
          const unit = await api.organizationalUnit(ou_id);
          if (!unit) {
            throw new KoladaError(
              'NOT_FOUND',
              `Ingen enhet har ID "${ou_id}".`,
              'Använd search_organizational_units för att hitta rätt ID.'
            );
          }
          entity = { id: unit.id, name: unit.title, type: 'Enhet' };
          rows = await api.unitData(kpi_id, ou_id, years);
        } else {
          const id = municipality_id as string;
          const name = await api.municipalityName(id);
          if (!name) {
            throw new KoladaError(
              'NOT_FOUND',
              `Ingen kommun, region eller kommungrupp har ID "${id}".`,
              'Använd search_municipalities eller get_municipality_groups för att hitta rätt ID.'
            );
          }
          const municipality = (await api.municipalityIndex()).get(id);
          entity = {
            id,
            name,
            type: municipality ? municipalityTypeLabel(municipality) : 'Kommungrupp',
          };
          rows = await api.municipalityData(kpi_id, [id], years);
        }

        const data = toSeries(rows, gender);
        return {
          kpi: kpiRef(kpi),
          entity,
          gender,
          count: data.length,
          data,
          ...(data.length === 0 ? { note: emptyHint(kpi, { gender, years, unit: !!ou_id }) } : {}),
          source: SOURCE,
        };
      },
    }),

    defineTool({
      name: 'get_municipality_kpis',
      title: 'Nyckeltal för en kommun',
      description:
        'Lista vilka nyckeltal som finns för en kommun eller region. Utan year listas alla nyckeltal som gäller den typen av organisation; med year listas bara nyckeltal som faktiskt har ett publicerat värde det året. Filtrera på verksamhetsområde för att smalna av.',
      inputSchema: {
        municipality_id: municipalityIdSchema.describe('Kommun- eller region-ID, t.ex. "0180".'),
        operating_area: z
          .string()
          .optional()
          .describe('Del av verksamhetsområdets namn, t.ex. "Äldreomsorg".'),
        year: yearSchema.optional().describe('Visa bara nyckeltal med publicerat värde detta år.'),
        limit: limitSchema(20, 100),
        offset: offsetSchema,
      },
      handler: async ({ municipality_id, operating_area, year, limit, offset }) => {
        const municipality = (await api.municipalityIndex()).get(municipality_id);
        if (!municipality) {
          throw new KoladaError(
            'NOT_FOUND',
            `Ingen kommun eller region har ID "${municipality_id}".`,
            'Använd search_municipalities för att hitta rätt ID.'
          );
        }

        // A = the KPI applies to both municipalities and regions.
        let kpis = (await api.kpis()).filter(
          (k) => k.municipality_type === 'A' || k.municipality_type === municipality.type
        );
        if (year !== undefined) {
          const withData = new Set((await api.allDataFor(municipality_id, year)).map((r) => r.kpi));
          kpis = kpis.filter((k) => withData.has(k.id));
        }

        const areaCounts = new Map<string, number>();
        for (const kpi of kpis) {
          const area = kpi.operating_area ?? 'Övrigt';
          areaCounts.set(area, (areaCounts.get(area) ?? 0) + 1);
        }

        if (operating_area) {
          const needle = fold(operating_area);
          kpis = kpis.filter((k) => k.operating_area && fold(k.operating_area).includes(needle));
        }

        const { page, ...paging } = paginate(kpis, limit, offset);
        return {
          municipality: {
            id: municipality.id,
            name: municipality.title,
            type: municipalityTypeLabel(municipality),
          },
          basis:
            year !== undefined
              ? `Nyckeltal med publicerat värde ${year}`
              : 'Nyckeltal som gäller organisationstypen (inte nödvändigtvis med data alla år)',
          ...paging,
          operating_areas: [...areaCounts]
            .sort((a, b) => b[1] - a[1])
            .map(([name, kpi_count]) => ({ name, kpi_count })),
          kpis: page.map((k) => ({
            id: k.id,
            title: k.title,
            operating_area: k.operating_area,
            is_divided_by_gender: k.is_divided_by_gender,
          })),
        };
      },
    }),

    defineTool({
      name: 'compare_municipalities',
      title: 'Jämför kommuner',
      description: `Jämför ett nyckeltal mellan 2–25 kommuner, regioner eller kommungrupper. Utan years visas de ${DEFAULT_COMPARISON_YEARS} senaste åren med data. Lägg gärna till "0000" (Riket) som referens. Svaret innehåller en tidsserie per kommun och en rankning för det senaste året.`,
      inputSchema: {
        kpi_id: kpiIdSchema.describe('KPI-ID att jämföra.'),
        municipality_ids: z
          .array(municipalityIdSchema)
          .min(2)
          .max(25)
          .describe('Kommun-, region- eller kommungrupps-ID:n, t.ex. ["0180", "1480", "1280"].'),
        years: yearsSchema,
        gender: genderFilterSchema.default('T'),
      },
      handler: async ({ kpi_id, municipality_ids, years, gender }) => {
        const kpi = await api.requireKpi(kpi_id);
        const ids = [...new Set(municipality_ids)];
        const names = new Map<string, string>();
        const unknown: string[] = [];
        for (const id of ids) {
          const name = await api.municipalityName(id);
          if (name) names.set(id, name);
          else unknown.push(id);
        }
        if (names.size < 2) {
          throw new KoladaError(
            'NOT_FOUND',
            `Färre än två giltiga ID:n. Okända: ${unknown.join(', ')}.`,
            'Använd search_municipalities för att hitta rätt ID.'
          );
        }

        let rows = await api.municipalityData(kpi_id, [...names.keys()], years);
        rows = rows.filter((row) => valuesByGender(row, gender) !== null);

        let includedYears = [...new Set(rows.map((r) => r.period))].sort((a, b) => a - b);
        if (!years?.length) {
          includedYears = includedYears.slice(-DEFAULT_COMPARISON_YEARS);
          rows = rows.filter((r) => includedYears.includes(r.period));
        }

        const latestYear = includedYears.at(-1);
        const rankingGender: Gender = gender === 'all' ? 'T' : gender;
        const ranking =
          latestYear === undefined
            ? []
            : rows
                .filter((r) => r.period === latestYear && r.municipality)
                .flatMap((r) => {
                  const value = valueFor(r, rankingGender);
                  const id = r.municipality as string;
                  return value === null ? [] : [{ id, name: names.get(id) ?? id, value }];
                })
                .sort((a, b) => b.value - a.value)
                .map((entry, index) => ({ rank: index + 1, ...entry }));

        return {
          kpi: kpiRef(kpi),
          gender,
          years: includedYears,
          municipalities: [...names].map(([id, name]) => ({
            id,
            name,
            data: toSeries(
              rows.filter((r) => r.municipality === id),
              gender
            ),
          })),
          ...(latestYear !== undefined
            ? { latest_year_ranking: { year: latestYear, gender: rankingGender, ranking } }
            : { note: emptyHint(kpi, { gender, years, unit: false }) }),
          ...(unknown.length > 0 ? { unknown_ids: unknown } : {}),
          source: SOURCE,
        };
      },
    }),

    defineTool({
      name: 'get_kpi_trend',
      title: 'Utveckling över tid',
      description:
        'Visa hur ett nyckeltal har utvecklats över tid i en kommun, region eller kommungrupp. Returnerar värde per år med förändring mot föregående mätning samt en sammanfattning (första och sista värde, total förändring, riktning).',
      inputSchema: {
        kpi_id: kpiIdSchema.describe('KPI-ID att analysera.'),
        municipality_id: municipalityIdSchema.describe('Kommun-, region- eller kommungrupps-ID.'),
        start_year: yearSchema.describe('Första året i perioden.'),
        end_year: yearSchema.optional().describe('Sista året (standard: senaste året med data).'),
        gender: genderFilterSchema.default('T'),
      },
      handler: async ({ kpi_id, municipality_id, start_year, end_year, gender }) => {
        if (end_year !== undefined && end_year < start_year) {
          throw new KoladaError('INVALID_INPUT', 'end_year kan inte vara före start_year.');
        }
        const kpi = await api.requireKpi(kpi_id);
        const name = await api.municipalityName(municipality_id);
        if (!name) {
          throw new KoladaError(
            'NOT_FOUND',
            `Ingen kommun, region eller kommungrupp har ID "${municipality_id}".`,
            'Använd search_municipalities för att hitta rätt ID.'
          );
        }

        const rows = (await api.municipalityData(kpi_id, [municipality_id]))
          .filter((r) => r.period >= start_year && (end_year === undefined || r.period <= end_year))
          .sort((a, b) => a.period - b.period);

        const genders: Gender[] = gender === 'all' ? ['T', 'M', 'K'] : [gender];
        const trends = genders.flatMap((g) => {
          const points = rows.flatMap((row) => {
            const value = valueFor(row, g);
            return value === null ? [] : [{ year: row.period, value }];
          });
          if (points.length === 0) return [];

          const series = points.map((point, index) => {
            const previous = points[index - 1];
            if (!previous) return { ...point, change: null, change_percent: null };
            const change = point.value - previous.value;
            return {
              ...point,
              change: round(change, 4),
              // Percent change is undefined when the previous value is zero.
              change_percent:
                previous.value === 0 ? null : round((change / Math.abs(previous.value)) * 100),
            };
          });

          const first = points[0] as { year: number; value: number };
          const last = points.at(-1) as { year: number; value: number };
          const total = last.value - first.value;
          return [
            {
              gender: g,
              summary: {
                first_year: first.year,
                first_value: first.value,
                last_year: last.year,
                last_value: last.value,
                data_points: points.length,
                total_change: round(total, 4),
                total_change_percent:
                  first.value === 0 ? null : round((total / Math.abs(first.value)) * 100),
                direction: total > 0 ? 'ökande' : total < 0 ? 'minskande' : 'oförändrad',
              },
              series,
            },
          ];
        });

        return {
          kpi: kpiRef(kpi),
          municipality: { id: municipality_id, name },
          requested_period: { start_year, end_year: end_year ?? null },
          trends,
          ...(trends.length === 0
            ? {
                note: emptyHint(kpi, {
                  gender,
                  years: [start_year],
                  unit: false,
                }),
              }
            : {}),
          source: SOURCE,
        };
      },
    }),
  ];
}

import { z } from 'zod';
import { RIKET_ID, type KoladaApi } from '../kolada/api.js';
import type { Gender, Kpi } from '../kolada/types.js';
import { KoladaError } from '../utils/errors.js';
import { pearson, round, summarize } from '../utils/stats.js';
import { defineTool, type ToolContext } from './define.js';
import {
  SOURCE,
  genderSchema,
  kpiIdSchema,
  municipalityTypeSchema,
  valueFor,
  yearSchema,
} from './shared.js';

interface Entry {
  id: string;
  name: string;
  value: number;
}

const genderInput = genderSchema.default('T').describe('Kön: T = totalt, M = män, K = kvinnor.');
const typeInput = municipalityTypeSchema.default('K');

/**
 * One value per municipality/region for a KPI and year, plus the national figure.
 * A single API request returns every municipality, region and group; groups are dropped
 * and Riket is kept apart so it never skews rankings or statistics.
 */
async function crossSection(
  api: KoladaApi,
  kpiId: string,
  year: number,
  gender: Gender,
  type: 'K' | 'L' | 'all'
): Promise<{ kpi: Kpi; entries: Entry[]; riket: number | null }> {
  const kpi = await api.requireKpi(kpiId);
  const [rows, municipalities] = await Promise.all([
    api.yearData(kpiId, year),
    api.municipalityIndex(),
  ]);

  const entries: Entry[] = [];
  let riket: number | null = null;
  for (const row of rows) {
    const municipality = row.municipality ? municipalities.get(row.municipality) : undefined;
    if (!municipality) continue; // municipality groups and unknown ids
    const value = valueFor(row, gender);
    if (value === null) continue;
    if (municipality.id === RIKET_ID) riket = value;
    else if (type === 'all' || municipality.type === type) {
      entries.push({ id: municipality.id, name: municipality.title, value });
    }
  }

  if (entries.length === 0) throw await noDataError(api, kpi, year, gender, type);
  return { kpi, entries, riket };
}

/** Build a NO_DATA error that tells the model which years, gender or type would work. */
async function noDataError(
  api: KoladaApi,
  kpi: Kpi,
  year: number,
  gender: Gender,
  type: 'K' | 'L' | 'all'
): Promise<KoladaError> {
  const message = `Inga värden för ${kpi.id} år ${year} (kön ${gender}, typ ${type}).`;
  if (gender !== 'T' && !kpi.is_divided_by_gender) {
    return new KoladaError(
      'NO_DATA',
      message,
      'Nyckeltalet är inte könsuppdelat. Använd gender = "T".'
    );
  }
  if (type !== 'all' && kpi.municipality_type !== 'A' && kpi.municipality_type !== type) {
    const other = kpi.municipality_type;
    return new KoladaError(
      'NO_DATA',
      message,
      `Nyckeltalet gäller ${other === 'K' ? 'kommuner' : 'regioner'}. Använd municipality_type = "${other}".`
    );
  }
  const years = [
    ...new Set((await api.municipalityData(kpi.id, [RIKET_ID])).map((r) => r.period)),
  ].sort((a, b) => a - b);
  return new KoladaError(
    'NO_DATA',
    message,
    years.length > 0
      ? `Riket har data för åren ${years.slice(-10).join(', ')}. Prova ett av dem.`
      : 'Prova ett annat år, eller kontrollera nyckeltalet med get_kpi.'
  );
}

const withRank = (entries: Entry[], firstRank: number, step: 1 | -1) =>
  entries.map((entry, index) => ({ rank: firstRank + index * step, ...entry }));

function interpretCorrelation(r: number): string {
  const strength = Math.abs(r);
  if (strength < 0.2) return 'Inget eller mycket svagt samband';
  const label =
    strength >= 0.8
      ? 'Mycket starkt'
      : strength >= 0.6
        ? 'Starkt'
        : strength >= 0.4
          ? 'Måttligt'
          : 'Svagt';
  return `${label} ${r > 0 ? 'positivt' : 'negativt'} samband`;
}

const OPERATORS = {
  gt: { symbol: '>', test: (value: number, threshold: number) => value > threshold },
  gte: { symbol: '>=', test: (value: number, threshold: number) => value >= threshold },
  lt: { symbol: '<', test: (value: number, threshold: number) => value < threshold },
  lte: { symbol: '<=', test: (value: number, threshold: number) => value <= threshold },
  eq: { symbol: '=', test: (value: number, threshold: number) => value === threshold },
} as const;

export function analysisTools({ api }: ToolContext) {
  return [
    defineTool({
      name: 'analyze_kpi_across_municipalities',
      title: 'Rankning och statistik för alla kommuner',
      description:
        'Analysera ett nyckeltal över alla kommuner (eller regioner) ett visst år: antal, min, max, medel, median, kvartiler och standardavvikelse, värdet för Riket samt de högsta och lägsta kommunerna med rankning. Rank 1 = högst värde – om högt är bra eller dåligt beror på nyckeltalet.',
      inputSchema: {
        kpi_id: kpiIdSchema.describe('KPI-ID att analysera.'),
        year: yearSchema.describe('År att analysera.'),
        gender: genderInput,
        municipality_type: typeInput,
        top_n: z.number().int().min(1).max(50).default(10).describe('Antal med högst värde.'),
        bottom_n: z.number().int().min(1).max(50).default(10).describe('Antal med lägst värde.'),
      },
      handler: async ({ kpi_id, year, gender, municipality_type, top_n, bottom_n }) => {
        const { kpi, entries, riket } = await crossSection(
          api,
          kpi_id,
          year,
          gender,
          municipality_type
        );
        const sorted = [...entries].sort((a, b) => b.value - a.value);
        const lowest = sorted.slice(-bottom_n).reverse();
        return {
          kpi: { id: kpi.id, title: kpi.title },
          year,
          gender,
          municipality_type,
          statistics: summarize(entries.map((e) => e.value)),
          riket,
          highest: withRank(sorted.slice(0, top_n), 1, 1),
          lowest: withRank(lowest, sorted.length, -1),
          note: 'Medel och median är ovägda (varje kommun väger lika) och skiljer sig därför från värdet för Riket.',
          source: SOURCE,
        };
      },
    }),

    defineTool({
      name: 'filter_municipalities_by_kpi',
      title: 'Filtrera kommuner på tröskelvärde',
      description:
        'Hitta alla kommuner (eller regioner) där ett nyckeltal ett visst år ligger över, under eller på ett tröskelvärde – t.ex. alla kommuner med lärartäthet under 12 elever per lärare. Resultatet sorteras med högst värde först.',
      inputSchema: {
        kpi_id: kpiIdSchema.describe('KPI-ID att filtrera på.'),
        year: yearSchema.describe('År att analysera.'),
        operator: z
          .enum(['gt', 'gte', 'lt', 'lte', 'eq'])
          .describe('gt = större än, gte = minst, lt = mindre än, lte = högst, eq = lika med.'),
        threshold: z.number().describe('Tröskelvärde i nyckeltalets egen enhet.'),
        gender: genderInput,
        municipality_type: typeInput,
      },
      handler: async ({ kpi_id, year, operator, threshold, gender, municipality_type }) => {
        const { kpi, entries, riket } = await crossSection(
          api,
          kpi_id,
          year,
          gender,
          municipality_type
        );
        const { symbol, test } = OPERATORS[operator];
        const matching = entries
          .filter((entry) => test(entry.value, threshold))
          .sort((a, b) => b.value - a.value);
        return {
          kpi: { id: kpi.id, title: kpi.title },
          year,
          gender,
          municipality_type,
          filter: `värde ${symbol} ${threshold}`,
          matching_count: matching.length,
          municipalities_with_data: entries.length,
          riket,
          municipalities: matching,
          source: SOURCE,
        };
      },
    }),

    defineTool({
      name: 'compare_kpis',
      title: 'Samband mellan två nyckeltal',
      description:
        'Beräkna Pearson-korrelationen mellan två nyckeltal över alla kommuner (eller regioner) ett visst år, t.ex. mellan lärartäthet och meritvärde. Nära 1 = starkt positivt samband, nära −1 = starkt negativt, nära 0 = inget linjärt samband. Korrelation visar inte orsakssamband.',
      inputSchema: {
        kpi_id_1: kpiIdSchema.describe('Första KPI-ID.'),
        kpi_id_2: kpiIdSchema.describe('Andra KPI-ID.'),
        year: yearSchema.describe('År att analysera.'),
        gender: genderInput,
        municipality_type: typeInput,
      },
      handler: async ({ kpi_id_1, kpi_id_2, year, gender, municipality_type }) => {
        const [first, second] = await Promise.all([
          crossSection(api, kpi_id_1, year, gender, municipality_type),
          crossSection(api, kpi_id_2, year, gender, municipality_type),
        ]);
        const secondValues = new Map(second.entries.map((e) => [e.id, e.value]));
        const pairs = first.entries.flatMap((entry) => {
          const other = secondValues.get(entry.id);
          return other === undefined ? [] : [[entry.value, other] as const];
        });

        const coefficient = pearson(
          pairs.map((p) => p[0]),
          pairs.map((p) => p[1])
        );
        if (pairs.length < 3 || coefficient === null) {
          throw new KoladaError(
            'NO_DATA',
            `För få kommuner har värden för båda nyckeltalen ${year} (${pairs.length} st, minst 3 krävs), eller så saknar ett av dem variation.`,
            'Prova ett annat år eller andra nyckeltal.'
          );
        }

        return {
          kpi_1: { id: first.kpi.id, title: first.kpi.title },
          kpi_2: { id: second.kpi.id, title: second.kpi.title },
          year,
          gender,
          municipality_type,
          correlation: {
            pearson_r: round(coefficient, 4),
            r_squared: round(coefficient ** 2, 4),
            interpretation: interpretCorrelation(coefficient),
            municipalities_compared: pairs.length,
          },
          note: 'Korrelation innebär inte kausalitet. Bakomliggande faktorer som befolkningsstorlek och socioekonomi kan förklara sambandet.',
          source: SOURCE,
        };
      },
    }),
  ];
}

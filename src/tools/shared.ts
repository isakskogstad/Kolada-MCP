import { z } from 'zod';
import type { DataRow, Gender, Municipality } from '../kolada/types.js';
import { RIKET_ID } from '../kolada/api.js';

/** Attribution required by Kolada's terms of use. Included in every data response. */
export const SOURCE = 'Källa: Kolada';

// --- Reusable input schemas ---------------------------------------------------------------
// Ids end up in URL paths, so every id is validated against a strict pattern.

export const kpiIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[NU]\d{5}$/, 'KPI-ID består av N eller U följt av fem siffror, t.ex. "N15033".');

export const municipalityIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^(\d{4}|G\d{1,10})$/,
    'Kommun-ID är fyra siffror (t.ex. "0180"), kommungrupps-ID börjar med G (t.ex. "G114418").'
  );

export const ouIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(
    /^V\d{2}[A-Z0-9]{1,30}$/,
    'Enhets-ID börjar med V och två siffror, t.ex. "V15E018000101".'
  );

export const groupIdSchema = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^G[A-Z0-9]{1,20}$/, 'Grupp-ID börjar med G, t.ex. "G114418".');

export const yearSchema = z.number().int().min(1970).max(2100);

export const yearsSchema = z
  .array(yearSchema)
  .min(1)
  .max(60)
  .optional()
  .describe('År att hämta, t.ex. [2021, 2022, 2023]. Utelämna för alla tillgängliga år.');

export const genderSchema = z.enum(['T', 'M', 'K']);

export const genderFilterSchema = z
  .enum(['T', 'M', 'K', 'all'])
  .describe('Kön: T = totalt, M = män, K = kvinnor, all = alla som finns.');

export const municipalityTypeSchema = z
  .enum(['K', 'L', 'all'])
  .describe('K = kommuner, L = regioner, all = båda.');

export const limitSchema = (defaultValue: number, max: number) =>
  z
    .number()
    .int()
    .min(1)
    .max(max)
    .default(defaultValue)
    .describe(`Max antal träffar (max ${max}).`);

export const offsetSchema = z
  .number()
  .int()
  .min(0)
  .default(0)
  .describe('Hoppa över så här många träffar (för att bläddra vidare).');

// --- Helpers ------------------------------------------------------------------------------

/** Lowercase and strip diacritics, so "malmo" matches "Malmö". */
export function fold(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function paginate<T>(items: T[], limit: number, offset: number) {
  const page = items.slice(offset, offset + limit);
  return {
    total_matches: items.length,
    returned: page.length,
    offset,
    has_more: offset + page.length < items.length,
    page,
  };
}

export function municipalityTypeLabel(municipality: Municipality): string {
  if (municipality.id === RIKET_ID) return 'Riket';
  return municipality.type === 'K' ? 'Kommun' : 'Region';
}

/**
 * Pick the non-null values of a data row as `{ T: 12.3, M: 11.9, K: 12.8 }`,
 * optionally restricted to one gender. Returns null when nothing remains.
 */
export function valuesByGender(
  row: DataRow,
  gender: Gender | 'all'
): Partial<Record<Gender, number>> | null {
  const result: Partial<Record<Gender, number>> = {};
  for (const entry of row.values) {
    if (entry.value === null || entry.value === undefined) continue;
    if (gender !== 'all' && entry.gender !== gender) continue;
    result[entry.gender] = entry.value;
  }
  return Object.keys(result).length > 0 ? result : null;
}

/** The value for exactly one gender, or null. Never falls back to another gender. */
export function valueFor(row: DataRow, gender: Gender): number | null {
  return row.values.find((v) => v.gender === gender)?.value ?? null;
}

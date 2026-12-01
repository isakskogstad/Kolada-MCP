/**
 * Shapes returned by the Kolada API v3 (https://api.kolada.se/v3/docs).
 * Only the fields this server relies on are typed.
 */

/** Every list endpoint returns this envelope. `next_url` is null on the last page. */
export interface Page<T> {
  values: T[];
  count: number;
  next_url: string | null;
  previous_url: string | null;
}

/** K = kommun (municipality), L = region, A = both. */
export type KpiMunicipalityType = 'K' | 'L' | 'A';

export interface Kpi {
  id: string;
  title: string;
  description: string | null;
  is_divided_by_gender: boolean;
  municipality_type: KpiMunicipalityType;
  auspice: string | null;
  operating_area: string | null;
  perspective: string | null;
  prel_publication_date: string | null;
  publication_date: string | null;
  publ_period: string | null;
  has_ou_data: boolean;
}

/** Note: "Riket" (the national total, id 0000) is returned by the API with type L. */
export interface Municipality {
  id: string;
  title: string;
  type: 'K' | 'L';
}

export interface Group {
  id: string;
  title: string;
  members: Array<{ member_id: string; member_title: string }>;
}

/** Organizational unit: a school, preschool, care home etc. The id prefix (V11, V15 …) is its type. */
export interface OrganizationalUnit {
  id: string;
  title: string;
  municipality: string;
}

/** T = total, M = män (men), K = kvinnor (women). */
export type Gender = 'T' | 'M' | 'K';

export interface DataValue {
  gender: Gender;
  value: number | null;
  count: number | null;
  status: string | null;
}

/** One KPI × year × municipality (or unit), with one value per available gender. */
export interface DataRow {
  kpi: string;
  period: number;
  municipality?: string;
  ou?: string;
  values: DataValue[];
}

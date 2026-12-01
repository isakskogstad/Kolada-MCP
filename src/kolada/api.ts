import type { Config } from '../config.js';
import { TtlCache } from '../utils/cache.js';
import { KoladaError } from '../utils/errors.js';
import { KoladaClient } from './client.js';
import type { DataRow, Group, Kpi, Municipality, OrganizationalUnit } from './types.js';

/** Id of "Riket", the national total. The API lists it among the regions. */
export const RIKET_ID = '0000';

/**
 * Typed, cached access to Kolada.
 *
 * Catalogs (KPIs, municipalities, groups, units) change rarely and are cached for a day;
 * the tools filter and search them locally. Data responses are cached for a few minutes.
 */
export class KoladaApi {
  private readonly cache = new TtlCache();

  constructor(
    private readonly client: KoladaClient,
    private readonly ttl: Pick<Config, 'catalogTtlMs' | 'dataTtlMs'>
  ) {}

  // --- Catalogs -------------------------------------------------------------------------

  /** All ~5,900 KPIs (two pages of 5,000). */
  kpis(): Promise<Kpi[]> {
    return this.catalog('kpis', () => this.client.getAll<Kpi>('/kpi'));
  }

  async kpiIndex(): Promise<Map<string, Kpi>> {
    return this.catalog(
      'kpi-index',
      async () => new Map((await this.kpis()).map((k) => [k.id, k]))
    );
  }

  /** Look up a KPI or throw a NOT_FOUND error the model can act on. */
  async requireKpi(id: string): Promise<Kpi> {
    const kpi = (await this.kpiIndex()).get(id);
    if (kpi) return kpi;
    // The catalog may be up to a day old – ask the API before giving up.
    const fresh = (await this.client.getPage<Kpi>(`/kpi/${id}`)).values[0];
    if (fresh) return fresh;
    throw new KoladaError(
      'NOT_FOUND',
      `Nyckeltalet "${id}" finns inte i Kolada.`,
      'Använd search_kpis för att hitta giltiga KPI-ID:n.'
    );
  }

  /** 290 municipalities, 21 regions and Riket (0000). */
  municipalities(): Promise<Municipality[]> {
    return this.catalog('municipalities', () => this.client.getAll<Municipality>('/municipality'));
  }

  async municipalityIndex(): Promise<Map<string, Municipality>> {
    return this.catalog(
      'municipality-index',
      async () => new Map((await this.municipalities()).map((m) => [m.id, m]))
    );
  }

  kpiGroups(): Promise<Group[]> {
    return this.catalog('kpi-groups', () => this.client.getAll<Group>('/kpi_groups'));
  }

  municipalityGroups(): Promise<Group[]> {
    return this.catalog('municipality-groups', () =>
      this.client.getAll<Group>('/municipality_groups')
    );
  }

  /** All ~35,000 organizational units. Several requests on a cold cache. */
  organizationalUnits(): Promise<OrganizationalUnit[]> {
    return this.catalog('ous', () => this.client.getAll<OrganizationalUnit>('/ou'));
  }

  organizationalUnitsIn(municipalityId: string): Promise<OrganizationalUnit[]> {
    return this.catalog(`ous:${municipalityId}`, () =>
      this.client.getAll<OrganizationalUnit>('/ou', { municipality: municipalityId })
    );
  }

  async organizationalUnit(id: string): Promise<OrganizationalUnit | undefined> {
    return this.catalog(
      `ou:${id}`,
      async () => (await this.client.getPage<OrganizationalUnit>(`/ou/${id}`)).values[0]
    );
  }

  /**
   * Resolve the display name of a municipality, region or municipality group.
   * Returns undefined for unknown ids.
   */
  async municipalityName(id: string): Promise<string | undefined> {
    if (id.startsWith('G')) {
      return (await this.municipalityGroups()).find((g) => g.id === id)?.title;
    }
    return (await this.municipalityIndex()).get(id)?.title;
  }

  // --- Data -----------------------------------------------------------------------------

  /** Values for one KPI in one or more municipalities (or groups). All years unless given. */
  municipalityData(kpiId: string, municipalityIds: string[], years?: number[]): Promise<DataRow[]> {
    return this.data(`/data/kpi/${kpiId}/municipality/${municipalityIds.join(',')}`, years);
  }

  /** Values for one KPI in one organizational unit. All years unless given. */
  unitData(kpiId: string, ouId: string, years?: number[]): Promise<DataRow[]> {
    return this.data(`/oudata/kpi/${kpiId}/ou/${ouId}`, years);
  }

  /** Values for one KPI and year in every municipality, region and group. */
  yearData(kpiId: string, year: number): Promise<DataRow[]> {
    return this.data(`/data/kpi/${kpiId}/year/${year}`);
  }

  /** Every KPI that has a value for the given municipality and year. */
  allDataFor(municipalityId: string, year: number): Promise<DataRow[]> {
    return this.data(`/data/municipality/${municipalityId}/year/${year}`);
  }

  // --- Internals ------------------------------------------------------------------------

  private data(path: string, years?: number[]): Promise<DataRow[]> {
    const fullPath = years?.length ? `${path}/year/${years.join(',')}` : path;
    return this.cache.getOrFetch(`data:${fullPath}`, this.ttl.dataTtlMs, () =>
      this.client.getAll<DataRow>(fullPath)
    );
  }

  private catalog<T>(key: string, fetcher: () => Promise<T>): Promise<T> {
    return this.cache.getOrFetch(key, this.ttl.catalogTtlMs, fetcher);
  }
}

export function createKoladaApi(config: Config): KoladaApi {
  const client = new KoladaClient({
    baseUrl: config.baseUrl,
    timeoutMs: config.timeoutMs,
    maxRetries: config.maxRetries,
    requestsPerSecond: config.requestsPerSecond,
  });
  return new KoladaApi(client, config);
}

import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { KoladaApi } from '../../src/kolada/api.js';
import { KoladaClient } from '../../src/kolada/client.js';
import type {
  DataRow,
  Gender,
  Group,
  Kpi,
  Municipality,
  OrganizationalUnit,
} from '../../src/kolada/types.js';
import { createServer } from '../../src/server.js';

/** A small, hand-written slice of Kolada used by the offline tests. */

const kpi = (id: string, title: string, overrides: Partial<Kpi> = {}): Kpi => ({
  id,
  title,
  description: `Beskrivning av ${title.toLowerCase()}.`,
  is_divided_by_gender: false,
  municipality_type: 'K',
  auspice: null,
  operating_area: 'Grundskola åk 0-9 inkl förskoleklass',
  perspective: 'Kvalitet och resultat',
  prel_publication_date: null,
  publication_date: null,
  publ_period: null,
  has_ou_data: false,
  ...overrides,
});

export const KPIS: Kpi[] = [
  kpi('N15033', 'Elever/lärare (årsarbetare) i kommunal grundskola åk 1-9, antal', {
    has_ou_data: true,
  }),
  kpi('N15419', 'Elever i åk 9 som är behöriga till yrkesprogram, hemkommun, andel (%)', {
    is_divided_by_gender: true,
  }),
  kpi('N15504', 'Elever i åk. 9, meritvärde lägeskommun, genomsnitt (17 ämnen)', {
    description: 'Elevernas sammanlagda meritvärde i årskurs 9.',
  }),
  kpi('N00945', 'Tillfälliga föräldrapenningdagar (VAB) som tas ut av män, andel (%)', {
    municipality_type: 'A',
    operating_area: 'Arbetsmarknad',
  }),
  kpi('N70001', 'Väntande som väntat 60 dagar eller kortare på besök, andel (%)', {
    municipality_type: 'L',
    operating_area: 'Hälso- och sjukvård',
  }),
];

export const MUNICIPALITIES: Municipality[] = [
  { id: '0000', title: 'Riket', type: 'L' },
  { id: '0001', title: 'Region Stockholm', type: 'L' },
  { id: '0180', title: 'Stockholm', type: 'K' },
  { id: '1280', title: 'Malmö', type: 'K' },
  { id: '1480', title: 'Göteborg', type: 'K' },
  { id: '2480', title: 'Umeå', type: 'K' },
];

export const MUNICIPALITY_GROUPS: Group[] = [
  {
    id: 'G100',
    title: 'Storstäder',
    members: [
      { member_id: '0180', member_title: 'Stockholm' },
      { member_id: '1280', member_title: 'Malmö' },
      { member_id: '1480', member_title: 'Göteborg' },
    ],
  },
];

export const KPI_GROUPS: Group[] = [
  {
    id: 'G2KPI1',
    title: 'Grundskola Övergripande',
    members: [
      { member_id: 'N15033', member_title: 'Elever/lärare' },
      { member_id: 'N15419', member_title: 'Behöriga till yrkesprogram' },
    ],
  },
];

export const UNITS: OrganizationalUnit[] = [
  { id: 'V15E018000101', title: 'Vasaskolan', municipality: '0180' },
  { id: 'V15E018000102', title: 'Eriksdalsskolan', municipality: '0180' },
  { id: 'V11E018000201', title: 'Förskolan Solen', municipality: '0180' },
  { id: 'V15E128000101', title: 'Rosengårdsskolan', municipality: '1280' },
];

const row = (
  kpiId: string,
  where: { municipality: string } | { ou: string },
  period: number,
  values: Partial<Record<Gender, number | null>>
): DataRow => ({
  kpi: kpiId,
  period,
  ...where,
  values: Object.entries(values).map(([gender, value]) => ({
    gender: gender as Gender,
    value: value as number | null,
    count: 1,
    status: '',
  })),
});

const m = (municipality: string) => ({ municipality });

export const DATA: DataRow[] = [
  // Pupils per teacher – total only.
  row('N15033', m('0000'), 2022, { T: 12.0 }),
  row('N15033', m('0000'), 2023, { T: 12.2 }),
  row('N15033', m('0180'), 2021, { T: 13.0 }),
  row('N15033', m('0180'), 2022, { T: 12.8 }),
  row('N15033', m('0180'), 2023, { T: 13.0 }),
  row('N15033', m('1280'), 2022, { T: 11.5 }),
  row('N15033', m('1280'), 2023, { T: 11.0 }),
  row('N15033', m('1480'), 2022, { T: 12.1 }),
  row('N15033', m('1480'), 2023, { T: 12.0 }),
  row('N15033', m('2480'), 2023, { T: 14.0 }),
  row('N15033', m('G100'), 2023, { T: 12.0 }),
  row('N15033', { ou: 'V15E018000101' }, 2023, { T: 13.5 }),
  // Eligibility – divided by gender. Deliberately lists K before T to catch code that
  // assumes the first value is the total.
  row('N15419', m('0000'), 2023, { K: 86.0, T: 85.0, M: 84.0 }),
  row('N15419', m('0180'), 2023, { K: 80.0, T: 79.0, M: 78.0 }),
  row('N15419', m('1280'), 2023, { K: 76.0, T: 75.0, M: 74.0 }),
  row('N15419', m('1480'), 2023, { K: 84.0, T: 83.0, M: 82.0 }),
  row('N15419', m('2480'), 2023, { K: 92.0, T: 91.0, M: 90.0 }),
  // A row whose only value is missing.
  row('N15504', m('0180'), 2023, { T: null }),
];

/** Split "a,b,c" path segments into a list. */
const list = (segment: string | undefined) => (segment ?? '').split(',');

function route(url: URL): unknown[] | undefined {
  const path = url.pathname.replace(/^\/v3/, '');
  const title = url.searchParams.get('title')?.toLowerCase();
  let match: RegExpMatchArray | null;

  if (path === '/kpi') return KPIS;
  if ((match = path.match(/^\/kpi\/(.+)$/)))
    return KPIS.filter((k) => list(match?.[1]).includes(k.id));
  if (path === '/municipality') return MUNICIPALITIES;
  if (path === '/kpi_groups') return KPI_GROUPS;
  if (path === '/municipality_groups') return MUNICIPALITY_GROUPS;
  if (path === '/ou') {
    const municipality = url.searchParams.get('municipality');
    return UNITS.filter(
      (u) =>
        (!municipality || u.municipality === municipality) &&
        (!title || u.title.toLowerCase().includes(title))
    );
  }
  if ((match = path.match(/^\/ou\/(.+)$/))) return UNITS.filter((u) => u.id === match?.[1]);

  const years = (segment: string | undefined) => (segment ? list(segment).map(Number) : null);
  if ((match = path.match(/^\/data\/kpi\/([^/]+)\/municipality\/([^/]+)(?:\/year\/(.+))?$/))) {
    const [, kpiId, ids, yearList] = match;
    return DATA.filter(
      (r) =>
        r.kpi === kpiId &&
        r.municipality !== undefined &&
        list(ids).includes(r.municipality) &&
        (years(yearList)?.includes(r.period) ?? true)
    );
  }
  if ((match = path.match(/^\/data\/kpi\/([^/]+)\/year\/(\d+)$/))) {
    return DATA.filter(
      (r) => r.kpi === match?.[1] && r.municipality && r.period === Number(match?.[2])
    );
  }
  if ((match = path.match(/^\/data\/municipality\/([^/]+)\/year\/(\d+)$/))) {
    return DATA.filter((r) => r.municipality === match?.[1] && r.period === Number(match?.[2]));
  }
  if ((match = path.match(/^\/oudata\/kpi\/([^/]+)\/ou\/([^/]+)(?:\/year\/(.+))?$/))) {
    const [, kpiId, ouId, yearList] = match;
    return DATA.filter(
      (r) => r.kpi === kpiId && r.ou === ouId && (years(yearList)?.includes(r.period) ?? true)
    );
  }
  return undefined;
}

/** A fetch implementation that answers like api.kolada.se, and records every request. */
export function createFakeFetch() {
  const requests: string[] = [];
  const fakeFetch: typeof fetch = async (input) => {
    const url = new URL(input instanceof Request ? input.url : String(input));
    requests.push(url.pathname + url.search);
    const values = route(url);
    if (!values) return Response.json({ detail: 'Not Found' }, { status: 404 });
    return Response.json({ values, count: values.length, next_url: null, previous_url: null });
  };
  return { fetch: fakeFetch, requests };
}

export function createFakeApi() {
  const fake = createFakeFetch();
  const client = new KoladaClient({
    baseUrl: 'https://kolada.test/v3',
    timeoutMs: 1000,
    maxRetries: 0,
    requestsPerSecond: 1000,
    fetch: fake.fetch,
  });
  const api = new KoladaApi(client, { catalogTtlMs: 60_000, dataTtlMs: 60_000 });
  return { api, requests: fake.requests };
}

/** An MCP client connected in-memory to a server that talks to the fake Kolada. */
export async function connectTestClient() {
  const { api, requests } = createFakeApi();
  const server = createServer({ api });
  const client = new Client({ name: 'test-client', version: '1.0.0' });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);

  /** Call a tool and return its parsed JSON payload. */
  async function call<T = Record<string, unknown>>(name: string, args: object = {}) {
    const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
    const content = result.content as Array<{ type: string; text: string }>;
    const text = content[0]?.text ?? '';
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      data = { message: text };
    }
    return { isError: result.isError === true, data: data as T };
  }

  return { client, call, requests, close: () => client.close() };
}

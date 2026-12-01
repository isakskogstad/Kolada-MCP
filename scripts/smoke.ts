/**
 * Smoke test: starts the built server as a subprocess, connects a real MCP client over
 * stdio and calls every tool, prompt and resource against the live Kolada API.
 *
 *   npm run build && npm run smoke
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

type Payload = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const client = new Client({ name: 'kolada-smoke', version: '1.0.0' });
await client.connect(
  new StdioClientTransport({
    command: 'node',
    args: ['dist/index.js'],
    env: { ...(process.env as Record<string, string>), LOG_LEVEL: 'error' },
  })
);

let failures = 0;

async function check(
  name: string,
  args: object,
  verify: (data: Payload) => string | false,
  expectError = false
): Promise<void> {
  const startedAt = Date.now();
  let outcome: string;
  try {
    const result = await client.callTool({ name, arguments: args as Record<string, unknown> });
    const text = (result.content as Array<{ text: string }>)[0]?.text ?? '';
    const isError = result.isError === true;
    const data = (() => {
      try {
        return JSON.parse(text) as Payload;
      } catch {
        return { message: text };
      }
    })();
    if (isError !== expectError) {
      outcome = `FAIL  unexpected ${isError ? 'error' : 'success'}: ${text.slice(0, 200)}`;
    } else {
      const summary = verify(data);
      outcome = summary === false ? `FAIL  ${text.slice(0, 200)}` : `ok    ${summary}`;
    }
  } catch (error) {
    outcome = `FAIL  ${error instanceof Error ? error.message : String(error)}`;
  }
  if (outcome.startsWith('FAIL')) failures++;
  const label = `${name}${expectError ? ' (error case)' : ''}`;
  console.error(`${label.padEnd(46)} ${String(Date.now() - startedAt).padStart(5)} ms  ${outcome}`);
}

const { tools } = await client.listTools();
console.error(
  `Connected to ${client.getServerVersion()?.name} ${client.getServerVersion()?.version}`
);
console.error(`${tools.length} tools\n`);

// --- KPI tools ---
await check(
  'search_kpis',
  { query: 'meritvärde åk 9', limit: 3 },
  (d) =>
    d.total_matches > 0 && d.kpis.length > 0 && `${d.total_matches} träffar, först: ${d.kpis[0].id}`
);
await check('get_kpi', { kpi_id: 'N15033' }, (d) => d.id === 'N15033' && d.title);
await check(
  'get_kpis',
  { kpi_ids: ['N15033', 'N15419', 'N99999'] },
  (d) => d.found === 2 && d.not_found[0] === 'N99999' && `2 hittade, 1 saknas`
);
await check(
  'list_operating_areas',
  {},
  (d) => d.total_kpis > 5000 && `${d.total_kpis} nyckeltal i ${d.operating_areas.length} områden`
);
await check(
  'get_kpis_by_operating_area',
  { operating_area: 'Gymnasieskola', limit: 2 },
  (d) => d.total_matches > 50 && `${d.total_matches} nyckeltal`
);
let kpiGroupId = '';
await check('get_kpi_groups', { query: 'förskola', limit: 3 }, (d) => {
  kpiGroupId = d.groups[0]?.id ?? '';
  return d.total_matches > 0 && `${d.total_matches} grupper, först: ${d.groups[0].title}`;
});
await check(
  'get_kpi_group',
  { group_id: kpiGroupId },
  (d) => d.kpis.length > 0 && `${d.title}: ${d.member_count} nyckeltal`
);

// --- Municipality tools ---
await check(
  'search_municipalities',
  { query: 'malmo' },
  (d) => d.municipalities[0]?.id === '1280' && `Malmö = 1280`
);
await check(
  'get_municipality',
  { municipality_id: '0180' },
  (d) => d.title === 'Stockholm' && d.type
);
let groupId = '';
await check('get_municipality_groups', { query: 'storstäder', limit: 3 }, (d) => {
  groupId = d.groups[0]?.id ?? '';
  return d.total_matches > 0 && `${d.groups[0].title} (${groupId})`;
});
await check(
  'get_municipality_group',
  { group_id: groupId },
  (d) => d.members.length > 0 && d.members.map((m: Payload) => m.title).join(', ')
);

// --- Organizational units ---
let unitId = '';
await check(
  'search_organizational_units',
  { municipality: '1280', ou_type: 'V15', limit: 3 },
  (d) => {
    unitId = d.organizational_units[0]?.id ?? '';
    return (
      d.total_matches > 20 &&
      `${d.total_matches} grundskolor i Malmö, först: ${d.organizational_units[0].title}`
    );
  }
);
await check(
  'get_organizational_unit',
  { ou_id: unitId },
  (d) => d.municipality === 'Malmö' && `${d.title} (${d.ou_type_label})`
);
await check(
  'get_ou_types',
  {},
  (d) => d.ou_types.length > 10 && `${d.ou_types.length} typer, störst: ${d.ou_types[0].label}`
);
await check(
  'search_organizational_units',
  { query: 'vasaskolan' },
  (d) => d.total_matches > 0 && `${d.total_matches} träffar i hela landet`
);

// --- Data tools ---
await check(
  'get_kpi_data',
  { kpi_id: 'N15419', municipality_id: '1280', years: [2022, 2023] },
  (d) =>
    d.count === 2 && 'M' in d.data[0].values && `Malmö 2023: ${JSON.stringify(d.data[1].values)}`
);
await check(
  'get_kpi_data',
  { kpi_id: 'N15033', ou_id: 'V15E018000101' },
  (d) => d.count > 5 && `${d.entity.name}: ${d.count} år`
);
await check(
  'get_kpi_data',
  { kpi_id: 'N15033', municipality_id: groupId, years: [2023] },
  (d) => d.entity.type === 'Kommungrupp' && d.count === 1 && `gruppmedel ${d.data[0].values.T}`
);
await check(
  'get_kpi_data',
  { kpi_id: 'N15033', municipality_id: '0180', gender: 'K' },
  (d) => d.count === 0 && typeof d.note === 'string' && `tomt svar förklaras: "${d.note}"`
);
await check(
  'get_municipality_kpis',
  { municipality_id: '0001', year: 2023, limit: 2 },
  (d) =>
    d.total_matches > 100 && `${d.municipality.name}: ${d.total_matches} nyckeltal med data 2023`
);
await check(
  'compare_municipalities',
  { kpi_id: 'N15419', municipality_ids: ['0180', '1480', '1280', '0000'] },
  (d) =>
    d.years.length === 5 &&
    d.latest_year_ranking.ranking.length === 4 &&
    `${d.latest_year_ranking.year}: ` +
      d.latest_year_ranking.ranking.map((r: Payload) => `${r.name} ${r.value}`).join(', ')
);
await check(
  'get_kpi_trend',
  { kpi_id: 'N15419', municipality_id: '1280', start_year: 2015 },
  (d) =>
    d.trends[0].series.length > 5 &&
    `${d.trends[0].summary.first_year}–${d.trends[0].summary.last_year}: ${d.trends[0].summary.first_value} → ${d.trends[0].summary.last_value} (${d.trends[0].summary.direction})`
);

// --- Analysis tools ---
await check(
  'analyze_kpi_across_municipalities',
  { kpi_id: 'N15419', year: 2023, top_n: 3, bottom_n: 3 },
  (d) =>
    d.statistics.count > 250 &&
    d.statistics.count <= 290 &&
    d.lowest[0].rank === d.statistics.count &&
    `n=${d.statistics.count}, median ${d.statistics.median}, riket ${d.riket}, högst ${d.highest[0].name}, lägst ${d.lowest[0].name}`
);
await check(
  'analyze_kpi_across_municipalities',
  { kpi_id: 'N15419', year: 2023, gender: 'K', top_n: 1, bottom_n: 1 },
  (d) => d.gender === 'K' && `kvinnor: median ${d.statistics.median}, riket ${d.riket}`
);
await check(
  'filter_municipalities_by_kpi',
  { kpi_id: 'N15419', year: 2023, operator: 'lt', threshold: 60 },
  (d) =>
    d.matching_count > 0 &&
    `${d.matching_count} av ${d.municipalities_with_data} kommuner under 60 %`
);
await check(
  'compare_kpis',
  { kpi_id_1: 'N15033', kpi_id_2: 'N15419', year: 2023 },
  (d) =>
    d.correlation.municipalities_compared > 200 &&
    `r = ${d.correlation.pearson_r} (${d.correlation.interpretation}), n = ${d.correlation.municipalities_compared}`
);

// --- Error handling ---
await check('get_kpi', { kpi_id: 'N99999' }, (d) => d.error === 'NOT_FOUND' && d.suggestion, true);
await check(
  'get_kpi',
  { kpi_id: 'not-an-id' },
  (d) => `avvisas av schemat: ${String(d.message).slice(0, 60)}…`,
  true
);
await check(
  'analyze_kpi_across_municipalities',
  { kpi_id: 'N15419', year: 1985 },
  (d) => d.error === 'NO_DATA' && d.suggestion,
  true
);
await check(
  'get_kpi_data',
  { kpi_id: 'N15033', municipality_id: '9999' },
  (d) => d.error === 'NOT_FOUND' && d.message,
  true
);

// --- Prompts and resources ---
const { prompts } = await client.listPrompts();
const prompt = await client.getPrompt({
  name: 'analyze_municipality',
  arguments: { municipality_name: 'Lund' },
});
const { resources } = await client.listResources();
const catalog = await client.readResource({ uri: 'kolada://kpi-catalog' });
const catalogSize = JSON.parse((catalog.contents[0] as { text: string }).text).length;
console.error(
  `\n${prompts.length} prompts (analyze_municipality → ${(prompt.messages[0]?.content as { text: string }).text.length} tecken), ` +
    `${resources.length} resurser (kpi-catalog: ${catalogSize} nyckeltal)`
);
if (prompts.length !== 6 || resources.length !== 3 || catalogSize < 5000) failures++;

await client.close();
console.error(
  failures === 0 ? '\nAlla kontroller godkända.' : `\n${failures} kontroll(er) misslyckades.`
);
process.exit(failures === 0 ? 0 : 1);

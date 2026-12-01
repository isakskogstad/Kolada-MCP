import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { connectTestClient } from './helpers/fake-kolada.js';

/**
 * End-to-end tests: a real MCP client calls the real server over an in-memory transport.
 * Only the HTTP layer towards Kolada is replaced, by the fixtures in helpers/fake-kolada.ts.
 */

let t: Awaited<ReturnType<typeof connectTestClient>>;
beforeAll(async () => {
  t = await connectTestClient();
});
afterAll(() => t.close());

/* eslint-disable @typescript-eslint/no-explicit-any -- tool payloads are untyped JSON */
const call = (name: string, args: object = {}) => t.call<any>(name, args);

describe('server metadata', () => {
  it('exposes all 21 tools with descriptions, schemas and read-only annotations', async () => {
    const { tools } = await t.client.listTools();
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      'analyze_kpi_across_municipalities',
      'compare_kpis',
      'compare_municipalities',
      'filter_municipalities_by_kpi',
      'get_kpi',
      'get_kpi_data',
      'get_kpi_group',
      'get_kpi_groups',
      'get_kpi_trend',
      'get_kpis',
      'get_kpis_by_operating_area',
      'get_municipality',
      'get_municipality_group',
      'get_municipality_groups',
      'get_municipality_kpis',
      'get_organizational_unit',
      'get_ou_types',
      'list_operating_areas',
      'search_kpis',
      'search_municipalities',
      'search_organizational_units',
    ]);
    for (const tool of tools) {
      expect(tool.description?.length, tool.name).toBeGreaterThan(30);
      expect(tool.inputSchema.type, tool.name).toBe('object');
      expect(tool.annotations?.readOnlyHint, tool.name).toBe(true);
    }
  });

  it('exposes resources and prompts', async () => {
    const { resources } = await t.client.listResources();
    expect(resources.map((r) => r.uri).sort()).toEqual([
      'kolada://api-info',
      'kolada://kpi-catalog',
      'kolada://municipalities',
    ]);
    const municipalities = await t.client.readResource({ uri: 'kolada://municipalities' });
    expect(JSON.parse((municipalities.contents[0] as { text: string }).text)).toContainEqual({
      id: '0000',
      title: 'Riket',
      type: 'Riket',
    });

    const { prompts } = await t.client.listPrompts();
    expect(prompts).toHaveLength(6);
    const prompt = await t.client.getPrompt({
      name: 'find_schools',
      arguments: { municipality: 'Lund', school_type: 'gymnasieskola' },
    });
    expect((prompt.messages[0]?.content as { text: string }).text).toContain('ou_type = "V17"');
  });
});

describe('KPI tools', () => {
  it('search_kpis requires every word and ranks title matches first', async () => {
    const { data } = await call('search_kpis', { query: 'meritvärde åk' });
    expect(data.total_matches).toBe(1);
    expect(data.kpis[0].id).toBe('N15504');
  });

  it('search_kpis falls back to partial matches and says so', async () => {
    const { data } = await call('search_kpis', { query: 'meritvärde finnsinte' });
    expect(data.kpis[0].id).toBe('N15504');
    expect(data.note).toContain('alla sökord');
  });

  it('search_kpis filters by type, treating A as both', async () => {
    const { data } = await call('search_kpis', { municipality_type: 'L' });
    expect(data.kpis.map((k: any) => k.id).sort()).toEqual(['N00945', 'N70001']);
  });

  it('search_kpis paginates', async () => {
    const { data } = await call('search_kpis', { limit: 2, offset: 4 });
    expect(data).toMatchObject({ total_matches: 5, returned: 1, offset: 4, has_more: false });
  });

  it('get_kpi normalizes the id and returns metadata', async () => {
    const { data } = await call('get_kpi', { kpi_id: ' n15419 ' });
    expect(data).toMatchObject({ id: 'N15419', is_divided_by_gender: true });
  });

  it('get_kpi reports unknown ids as a recoverable error', async () => {
    const { isError, data } = await call('get_kpi', { kpi_id: 'N99999' });
    expect(isError).toBe(true);
    expect(data).toMatchObject({ error: 'NOT_FOUND' });
    expect(data.suggestion).toContain('search_kpis');
  });

  it('rejects malformed ids before calling Kolada', async () => {
    const before = t.requests.length;
    const { isError } = await call('get_kpi', { kpi_id: '../municipality' });
    expect(isError).toBe(true);
    expect(t.requests.length).toBe(before);
  });

  it('get_kpis returns found KPIs and lists the missing ones', async () => {
    const { data } = await call('get_kpis', { kpi_ids: ['N15033', 'N99999', 'N15033'] });
    expect(data).toMatchObject({ requested: 2, found: 1, not_found: ['N99999'] });
  });

  it('lists KPI groups and their members', async () => {
    const groups = await call('get_kpi_groups', { query: 'grundskola' });
    expect(groups.data.groups).toEqual([
      { id: 'G2KPI1', title: 'Grundskola Övergripande', member_count: 2 },
    ]);
    const group = await call('get_kpi_group', { group_id: 'G2KPI1' });
    expect(group.data.kpis[0]).toEqual({ id: 'N15033', title: 'Elever/lärare' });
  });

  it('lists operating areas and the KPIs within one', async () => {
    const areas = await call('list_operating_areas');
    expect(areas.data.total_kpis).toBe(5);
    expect(areas.data.operating_areas[0]).toEqual({
      name: 'Grundskola åk 0-9 inkl förskoleklass',
      kpi_count: 3,
    });
    const inArea = await call('get_kpis_by_operating_area', { operating_area: 'sjukvård' });
    expect(inArea.data.kpis.map((k: any) => k.id)).toEqual(['N70001']);
    const missing = await call('get_kpis_by_operating_area', { operating_area: 'rymdfart' });
    expect(missing.isError).toBe(true);
  });
});

describe('municipality tools', () => {
  it('search_municipalities ignores diacritics and labels Riket', async () => {
    expect((await call('search_municipalities', { query: 'malmo' })).data.municipalities).toEqual([
      { id: '1280', title: 'Malmö', type: 'Kommun' },
    ]);
    const regions = await call('search_municipalities', { municipality_type: 'L' });
    expect(regions.data.municipalities.map((m: any) => m.type)).toEqual(['Riket', 'Region']);
  });

  it('get_municipality returns one municipality or NOT_FOUND', async () => {
    expect((await call('get_municipality', { municipality_id: '0180' })).data.title).toBe(
      'Stockholm'
    );
    expect((await call('get_municipality', { municipality_id: '9999' })).data.error).toBe(
      'NOT_FOUND'
    );
  });

  it('lists municipality groups and their members', async () => {
    const groups = await call('get_municipality_groups', { query: 'storstad' });
    expect(groups.data.groups[0]).toEqual({ id: 'G100', title: 'Storstäder', member_count: 3 });
    const group = await call('get_municipality_group', { group_id: 'G100' });
    expect(group.data.members).toContainEqual({ id: '1280', title: 'Malmö' });
  });
});

describe('organizational unit tools', () => {
  it('searches units within a municipality by type and name', async () => {
    const { data } = await call('search_organizational_units', {
      municipality: '0180',
      ou_type: 'v15',
      query: 'vasa',
    });
    expect(data.organizational_units).toEqual([
      {
        id: 'V15E018000101',
        title: 'Vasaskolan',
        ou_type: 'V15',
        ou_type_label: 'Grundskola',
        municipality_id: '0180',
        municipality: 'Stockholm',
      },
    ]);
  });

  it('searches all units when no municipality is given', async () => {
    const { data } = await call('search_organizational_units', { query: 'skolan' });
    expect(data.total_matches).toBe(4);
  });

  it('get_organizational_unit and get_ou_types describe unit types', async () => {
    const unit = await call('get_organizational_unit', { ou_id: 'V11E018000201' });
    expect(unit.data).toMatchObject({ ou_type_label: 'Förskola', municipality: 'Stockholm' });
    const types = await call('get_ou_types');
    expect(types.data.ou_types[0]).toMatchObject({ ou_type: 'V15', unit_count: 3 });
  });
});

describe('data tools', () => {
  it('get_kpi_data returns a series per year with the source', async () => {
    const { data } = await call('get_kpi_data', { kpi_id: 'N15033', municipality_id: '0180' });
    expect(data.entity).toEqual({ id: '0180', name: 'Stockholm', type: 'Kommun' });
    expect(data.data).toEqual([
      { year: 2021, values: { T: 13.0 } },
      { year: 2022, values: { T: 12.8 } },
      { year: 2023, values: { T: 13.0 } },
    ]);
    expect(data.source).toBe('Källa: Kolada');
  });

  it('get_kpi_data filters by year and gender', async () => {
    const { data } = await call('get_kpi_data', {
      kpi_id: 'N15419',
      municipality_id: '0180',
      years: [2023],
      gender: 'K',
    });
    expect(data.data).toEqual([{ year: 2023, values: { K: 80.0 } }]);
    expect(t.requests.at(-1)).toContain('/data/kpi/N15419/municipality/0180/year/2023');
  });

  it('get_kpi_data works for units and municipality groups', async () => {
    const unit = await call('get_kpi_data', { kpi_id: 'N15033', ou_id: 'V15E018000101' });
    expect(unit.data.entity.type).toBe('Enhet');
    expect(unit.data.data).toEqual([{ year: 2023, values: { T: 13.5 } }]);
    const group = await call('get_kpi_data', { kpi_id: 'N15033', municipality_id: 'G100' });
    expect(group.data.entity).toEqual({ id: 'G100', name: 'Storstäder', type: 'Kommungrupp' });
  });

  it('get_kpi_data explains empty results instead of failing', async () => {
    const gender = await call('get_kpi_data', {
      kpi_id: 'N15033',
      municipality_id: '0180',
      gender: 'M',
    });
    expect(gender.isError).toBe(false);
    expect(gender.data.note).toContain('inte könsuppdelat');

    const missing = await call('get_kpi_data', { kpi_id: 'N15504', municipality_id: '0180' });
    expect(missing.data).toMatchObject({ count: 0, data: [] });
  });

  it('get_kpi_data requires exactly one of municipality_id and ou_id', async () => {
    expect((await call('get_kpi_data', { kpi_id: 'N15033' })).data.error).toBe('INVALID_INPUT');
    const both = await call('get_kpi_data', {
      kpi_id: 'N15033',
      municipality_id: '0180',
      ou_id: 'V15E018000101',
    });
    expect(both.data.error).toBe('INVALID_INPUT');
  });

  it('get_municipality_kpis includes KPIs of type A and can require data for a year', async () => {
    const all = await call('get_municipality_kpis', { municipality_id: '0180' });
    expect(all.data.kpis.map((k: any) => k.id).sort()).toEqual([
      'N00945',
      'N15033',
      'N15419',
      'N15504',
    ]);
    const region = await call('get_municipality_kpis', { municipality_id: '0001' });
    expect(region.data.kpis.map((k: any) => k.id).sort()).toEqual(['N00945', 'N70001']);

    const withData = await call('get_municipality_kpis', { municipality_id: '0180', year: 2022 });
    expect(withData.data.kpis.map((k: any) => k.id)).toEqual(['N15033']);
  });

  it('compare_municipalities fetches everything in one request and ranks the latest year', async () => {
    const before = t.requests.length;
    const { data } = await call('compare_municipalities', {
      kpi_id: 'N15033',
      municipality_ids: ['0180', '1280', '2480', '9999'],
    });
    expect(t.requests.slice(before).filter((r) => r.startsWith('/v3/data'))).toHaveLength(1);
    expect(data.years).toEqual([2021, 2022, 2023]);
    expect(data.unknown_ids).toEqual(['9999']);
    expect(data.latest_year_ranking.ranking).toEqual([
      { rank: 1, id: '2480', name: 'Umeå', value: 14.0 },
      { rank: 2, id: '0180', name: 'Stockholm', value: 13.0 },
      { rank: 3, id: '1280', name: 'Malmö', value: 11.0 },
    ]);
  });

  it('get_kpi_trend computes changes between measurements', async () => {
    const { data } = await call('get_kpi_trend', {
      kpi_id: 'N15033',
      municipality_id: '1280',
      start_year: 2020,
    });
    expect(data.trends).toHaveLength(1);
    expect(data.trends[0].series).toEqual([
      { year: 2022, value: 11.5, change: null, change_percent: null },
      { year: 2023, value: 11.0, change: -0.5, change_percent: -4.35 },
    ]);
    expect(data.trends[0].summary).toMatchObject({
      first_year: 2022,
      last_year: 2023,
      total_change: -0.5,
      direction: 'minskande',
    });
  });

  it('get_kpi_trend uses the requested gender, not the first value in the row', async () => {
    const { data } = await call('get_kpi_trend', {
      kpi_id: 'N15419',
      municipality_id: '0180',
      start_year: 2023,
      gender: 'all',
    });
    expect(data.trends.map((trend: any) => [trend.gender, trend.series[0].value])).toEqual([
      ['T', 79.0],
      ['M', 78.0],
      ['K', 80.0],
    ]);
  });
});

describe('analysis tools', () => {
  it('analyze_kpi_across_municipalities excludes Riket and groups, and ranks correctly', async () => {
    const { data } = await call('analyze_kpi_across_municipalities', {
      kpi_id: 'N15033',
      year: 2023,
      top_n: 2,
      bottom_n: 2,
    });
    expect(data.statistics).toMatchObject({ count: 4, min: 11, max: 14, mean: 12.5, median: 12.5 });
    expect(data.riket).toBe(12.2);
    expect(data.highest).toEqual([
      { rank: 1, id: '2480', name: 'Umeå', value: 14.0 },
      { rank: 2, id: '0180', name: 'Stockholm', value: 13.0 },
    ]);
    expect(data.lowest).toEqual([
      { rank: 4, id: '1280', name: 'Malmö', value: 11.0 },
      { rank: 3, id: '1480', name: 'Göteborg', value: 12.0 },
    ]);
  });

  it('analysis never substitutes another gender', async () => {
    const women = await call('analyze_kpi_across_municipalities', {
      kpi_id: 'N15419',
      year: 2023,
      gender: 'K',
    });
    expect(women.data.statistics.max).toBe(92.0);
    expect(women.data.riket).toBe(86.0);

    const notDivided = await call('analyze_kpi_across_municipalities', {
      kpi_id: 'N15033',
      year: 2023,
      gender: 'K',
    });
    expect(notDivided.data).toMatchObject({ error: 'NO_DATA' });
    expect(notDivided.data.suggestion).toContain('gender = "T"');
  });

  it('NO_DATA errors suggest years that have data', async () => {
    const { isError, data } = await call('analyze_kpi_across_municipalities', {
      kpi_id: 'N15033',
      year: 2010,
    });
    expect(isError).toBe(true);
    expect(data.suggestion).toContain('2022, 2023');
  });

  it('filter_municipalities_by_kpi applies the operator', async () => {
    const { data } = await call('filter_municipalities_by_kpi', {
      kpi_id: 'N15033',
      year: 2023,
      operator: 'gte',
      threshold: 13,
    });
    expect(data.matching_count).toBe(2);
    expect(data.municipalities_with_data).toBe(4);
    expect(data.municipalities.map((m: any) => m.name)).toEqual(['Umeå', 'Stockholm']);
  });

  it('compare_kpis correlates the municipalities both KPIs cover', async () => {
    const { data } = await call('compare_kpis', {
      kpi_id_1: 'N15033',
      kpi_id_2: 'N15419',
      year: 2023,
    });
    expect(data.correlation.municipalities_compared).toBe(4);
    expect(data.correlation.pearson_r).toBeCloseTo(0.8315, 3);
    expect(data.correlation.interpretation).toBe('Mycket starkt positivt samband');
  });
});

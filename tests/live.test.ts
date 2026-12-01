import { describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config.js';
import { createKoladaApi } from '../src/kolada/api.js';
import { allTools } from '../src/tools/index.js';

/**
 * Contract tests against the real Kolada API. Skipped by default; run with `npm run test:live`.
 * A scheduled workflow runs them weekly to catch changes in Kolada's API.
 */

/* eslint-disable @typescript-eslint/no-explicit-any -- tool payloads are untyped JSON */
const live = process.env.KOLADA_LIVE === '1';
const tools = live ? allTools({ api: createKoladaApi(loadConfig()) }) : [];
const run = (name: string, args: object = {}): Promise<any> => {
  const tool = tools.find((t) => t.name === name);
  if (!tool) throw new Error(`Unknown tool ${name}`);
  return tool.handler(args as never);
};

describe.skipIf(!live)('live Kolada API', { timeout: 120_000 }, () => {
  it('loads the complete KPI catalog across pages', async () => {
    const areas = await run('list_operating_areas');
    expect(areas.total_kpis).toBeGreaterThan(5000);
    expect(areas.operating_areas.length).toBeGreaterThan(10);
  });

  it('finds KPIs and municipalities', async () => {
    const kpis = await run('search_kpis', { query: 'meritvärde åk 9', limit: 5, offset: 0 });
    expect(kpis.kpis.length).toBeGreaterThan(0);
    const municipalities = await run('search_municipalities', {
      query: 'Stockholm',
      municipality_type: 'K',
    });
    expect(municipalities.municipalities[0]).toMatchObject({ id: '0180', title: 'Stockholm' });
  });

  it('returns values per year and gender', async () => {
    const data = await run('get_kpi_data', {
      kpi_id: 'N15419',
      municipality_id: '0180',
      years: [2023],
      gender: 'all',
    });
    expect(Object.keys(data.data[0].values).sort()).toEqual(['K', 'M', 'T']);
  });

  it('ranks all 290 municipalities', async () => {
    const analysis = await run('analyze_kpi_across_municipalities', {
      kpi_id: 'N15033',
      year: 2023,
      gender: 'T',
      municipality_type: 'K',
      top_n: 3,
      bottom_n: 3,
    });
    expect(analysis.statistics.count).toBeGreaterThan(250);
    expect(analysis.statistics.count).toBeLessThanOrEqual(290);
    expect(typeof analysis.riket).toBe('number');
  });

  it('compares municipalities and groups, and follows trends', async () => {
    const groups = await run('get_municipality_groups', {
      query: 'storstäder',
      limit: 5,
      offset: 0,
    });
    expect(groups.groups.length).toBeGreaterThan(0);
    const comparison = await run('compare_municipalities', {
      kpi_id: 'N15033',
      municipality_ids: ['0180', '1480', '0000', groups.groups[0].id],
      gender: 'T',
    });
    expect(comparison.unknown_ids).toBeUndefined();
    expect(comparison.latest_year_ranking.ranking.length).toBeGreaterThanOrEqual(3);
    const trend = await run('get_kpi_trend', {
      kpi_id: 'N15033',
      municipality_id: '0180',
      start_year: 2015,
      gender: 'T',
    });
    expect(trend.trends[0].series.length).toBeGreaterThan(5);
  });

  it('finds units and their data', async () => {
    const units = await run('search_organizational_units', {
      municipality: '0180',
      ou_type: 'V15',
      limit: 5,
      offset: 0,
    });
    expect(units.total_matches).toBeGreaterThan(50);
    const data = await run('get_kpi_data', {
      kpi_id: 'N15033',
      ou_id: 'V15E018000101',
      gender: 'all',
    });
    expect(data.count).toBeGreaterThan(0);
  });

  it('correlates two KPIs and lists KPIs with data', async () => {
    const correlation = await run('compare_kpis', {
      kpi_id_1: 'N15033',
      kpi_id_2: 'N15419',
      year: 2023,
      gender: 'T',
      municipality_type: 'K',
    });
    expect(correlation.correlation.municipalities_compared).toBeGreaterThan(200);
    const withData = await run('get_municipality_kpis', {
      municipality_id: '0180',
      year: 2023,
      limit: 5,
      offset: 0,
    });
    expect(withData.total_matches).toBeGreaterThan(1000);
  });
});

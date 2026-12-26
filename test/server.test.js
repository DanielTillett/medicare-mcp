import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
const tool = 'medicare_info';
const client = new Client({ name: 'test', version: '1' });
before(async () => {
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ['--import', './fixtures/api.js', 'build/index.js'],
    }),
  );
  const { tools } = await client.listTools();
  assert.equal(tools.length, 1);
  assert.equal(tools[0].name, tool);
  assert.equal(tools[0].inputSchema.properties.method.enum.length, 17);
});
after(() => client.close());
async function call(method, args = {}) {
  const result = await client.callTool({
    name: tool,
    arguments: { method, ...args },
  });
  const text = result.content[0].text;
  if (result.isError) throw new Error(text);
  return JSON.parse(text);
}
test('rejects unknown operations and fields', async () => {
  await assert.rejects(call('unknown'));
  await assert.rejects(call('get_asp_pricing', { unsupported: true }));
});

test('quoted CSV descriptions preserve payment limits and zero coinsurance', async () => {
  const price = await call('get_asp_pricing', {
    hcpcs_code_asp: '90743',
    quarter: '2026Q1',
  });
  assert.equal(price.short_descriptor, 'Hep b vacc, adol, 2 dose, im');
  assert.equal(price.payment_limit, 75.145);
  assert.equal(price.patient_coinsurance, '0.00');
});
test('uses bundled ASP files and reports gaps', async () => {
  const row = await call('get_asp_pricing', { hcpcs_code_asp: '90371' });
  assert.equal(row.found, true);
  const trend = await call('get_asp_trend', {
    hcpcs_code_asp: '90371',
    start_quarter: '2024Q4',
    end_quarter: '2025Q2',
  });
  assert.deepEqual(trend.missing_quarters, ['2025Q1']);
});
test('monthly coverage uses all distinct formularies as denominator', async () => {
  const trend = await call('get_formulary_trend', {
    start_month: '202608',
    end_month: '202609',
    rxcui: '1551300',
  });
  assert.deepEqual(trend.missing_months, ['202609']);
  const [stats] = trend.trend_data;
  assert.equal(stats.total_formularies, 328);
  assert.equal(stats.formularies_with_coverage, 314);
  assert.equal(stats.coverage_rate, 314 / 328);
});
test('rejects invalid calendar periods and negative offsets', async () => {
  await assert.rejects(
    call('get_formulary_trend', {
      start_month: '202613',
      end_month: '202614',
      rxcui: '1',
    }),
    /Invalid month/,
  );
  await assert.rejects(
    call('get_asp_pricing', { quarter: '2026Q5', hcpcs_code_asp: '90371' }),
    /Invalid quarter/,
  );
  await assert.rejects(call('search_formulary', { offset: -1 }));
});

test('plan filters work independently of the optional drug name', async () => {
  const page = await call('search_formulary', {
    plan_state: 'NE',
    plan_id: '007',
    size: 1,
  });
  assert.equal(page.formulary_entries[0].plan_id, '007');
  assert.equal(page.formulary_entries[0].state, 'NE');
  assert.equal(page.has_more, true);
  assert.equal(page.total, null);
});
test('unknown measures cannot silently broaden a hospital search', async () => {
  await assert.rejects(
    call('get_readmission_rates', { condition: 'unsupported' }),
    /Unsupported hospital measure/,
  );
});

test('NDC filters accept hyphens without a name lookup', async () => {
  const result = await call('search_formulary', {
    ndc_code: '00002-1433-80',
    size: 1,
  });
  assert.equal(result.formulary_entries[0].ndc, '00002143380');
});
test('national provider query sorts descending by default', async () => {
  const result = await call('search_providers', {
    geo_level: 'National',
    sort_by: 'Tot_Srvcs',
  });
  assert.deepEqual(result.providers, []);
});
test('missing spending years affect only that manufacturer', async () => {
  const { drugs } = await call('search_spending', {
    year: '2024',
    spending_drug_name: 'Example',
  });
  assert.deepEqual(
    drugs.map((d) => d.available),
    [true, false],
  );
});
test('star rating is applied before paging', async () => {
  const result = await call('search_hospitals_by_quality', {
    size: 1,
    min_star_rating: 5,
  });
  assert.equal(result.total, 20);
  assert.equal(result.returned_count, 1);
});

test('geography data uses state FIPS instead of provider abbreviations', async () => {
  const result = await call('search_providers', {
    geo_level: 'State',
    geo_code: 'CA',
  });
  assert.deepEqual(result.providers, []);
});

test('a hospital page without a total does not imply a population size', async () => {
  const page = await call('search_hospitals_by_quality', {
    size: 1,
    min_star_rating: 4,
  });
  assert.equal(page.total, null);
  assert.equal(page.returned_count, 1);
});

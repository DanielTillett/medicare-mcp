process.env.USE_HTTP = 'false';
import axios from 'axios';
axios.defaults.adapter = async (config) => ({
  status: 200,
  config,
  data: fixture(config.url),
});
function fixture(url) {
  const query = new URL(url).searchParams;
  if (
    query.get('filter[Rndrng_Prvdr_Geo_Lvl]') === 'National' &&
    query.get('sort') === '-Tot_Srvcs'
  )
    return [];
  if (query.get('filter[Brnd_Name]') === 'Example')
    return [
      { Brnd_Name: 'Example', Tot_Spndng_2024: '0' },
      { Brnd_Name: 'Example', Tot_Spndng_2023: '10' },
    ];
  if (query.get('conditions[0][value][0]') === '4')
    return [{ hospital_overall_rating: '4' }];
  if (
    query.get('conditions[0][operator]') === '=' &&
    query.get('conditions[0][value]') === '5'
  )
    return {
      results: [{ hospital_overall_rating: '5' }],
      count: 20,
    };
  if (query.get('filter[Rndrng_Prvdr_Geo_Cd]') === '06') return [];
  throw new Error('Unexpected CMS query');
}

const express = require('express');
const axios = require('axios');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Cache setup
let cache = {};
const CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

// API Configuration - Updated with working endpoints
const API = {
  WORLD: 'https://disease.sh/v3/covid-19/all',
  COUNTRIES: 'https://disease.sh/v3/covid-19/countries',
  HISTORICAL: 'https://disease.sh/v3/covid-19/historical/all?lastdays=14',
  VACCINES: 'https://disease.sh/v3/covid-19/vaccine/coverage?lastdays=1&fullData=true',
  INDIA: 'https://disease.sh/v3/covid-19/countries/India',
  // Alternative India data sources
  INDIA_STATES: 'https://api.covid19api.com/country/india/status/confirmed',
  COVID19INDIA_ORG: 'https://data.covid19india.org/v4/min/data.min.json'
};

// Middleware
app.use(express.static(path.join(__dirname, 'public')));
app.use(express.json());

// Helper Functions
const fetchData = async (url, cacheKey) => {
  if (cache[cacheKey] && (Date.now() - cache[cacheKey].timestamp < CACHE_DURATION)) {
    return cache[cacheKey].data;
  }

  try {
    const response = await axios.get(url, { timeout: 10000 });
    const data = response.data;
    cache[cacheKey] = {
      data,
      timestamp: Date.now()
    };
    return data;
  } catch (error) {
    console.error(`API Error (${url}):`, error.message);
    return null;
  }
};

// Routes
app.get('/', async (req, res) => {
  try {
    const html = fs.readFileSync(path.join(__dirname, 'public', 'index.html'), 'utf8');
    res.send(html);
  } catch (error) {
    res.status(500).send('Error loading page');
  }
});

// API Endpoints

// Global summary
app.get('/api/global', async (req, res) => {
  const data = await fetchData(API.WORLD, 'global');
  res.json(data || { error: 'Global data unavailable' });
});

// Global historical data
app.get('/api/global/history', async (req, res) => {
  const data = await fetchData(API.HISTORICAL, 'global-history');
  res.json(data || { error: 'Historical data unavailable' });
});

// Vaccination data
app.get('/api/vaccinations', async (req, res) => {
  try {
    const data = await fetchData(API.VACCINES, 'vaccinations');
    if (data && Array.isArray(data) && data.length > 0) {
      const latest = data[data.length - 1];
      res.json({
        total: latest.total || 0,
        fullyVaccinated: latest.total_fully_vaccinated || 0,
        booster: latest.total_boosters || 0
      });
    } else {
      res.json({ error: 'Vaccination data unavailable' });
    }
  } catch (error) {
    res.json({ error: 'Vaccination data unavailable' });
  }
});

// Country-level data sorted by cases
app.get('/api/countries', async (req, res) => {
  const data = await fetchData(API.COUNTRIES, 'countries');
  const sorted = (data || []).sort((a, b) => b.cases - a.cases);
  res.json(sorted);
});

// India national-level data
app.get('/api/india', async (req, res) => {
  const data = await fetchData(API.INDIA, 'india');
  res.json(data || { error: 'India data unavailable' });
});

// India state-level data using alternative API
app.get('/api/india/states', async (req, res) => {
  try {
    // Try multiple data sources
    let statesData = null;
    
    // First try: covid19india.org's new endpoint
    try {
      const data = await fetchData(API.COVID19INDIA_ORG, 'india-states-new');
      if (data) {
        const states = [];
        for (const [stateCode, stateData] of Object.entries(data)) {
          if (stateCode !== 'TT' && stateData.total) { // TT is Total India
            states.push({
              state: stateData.meta?.name || stateCode,
              cases: stateData.total.confirmed || 0,
              active: (stateData.total.confirmed || 0) - (stateData.total.recovered || 0) - (stateData.total.deceased || 0),
              recovered: stateData.total.recovered || 0,
              deaths: stateData.total.deceased || 0
            });
          }
        }
        statesData = states;
      }
    } catch (error) {
      console.log('COVID19India.org API failed, trying alternative...');
    }
    
    // Fallback: Use disease.sh API for basic state data
    if (!statesData) {
      const indiaData = await fetchData(API.INDIA, 'india');
      if (indiaData) {
        statesData = [{
          state: 'India',
          cases: indiaData.cases || 0,
          active: indiaData.active || 0,
          recovered: indiaData.recovered || 0,
          deaths: indiaData.deaths || 0
        }];
      }
    }
    
    res.json(statesData || { error: 'India state data unavailable' });
  } catch (error) {
    console.error('India states error:', error);
    res.json({ error: 'India state data unavailable' });
  }
});

// District data for a specific state - Simplified due to API limitations
app.get('/api/india/states/:state', async (req, res) => {
  try {
    const { state } = req.params;
    
    // Since the original API is down, return a message or minimal data
    res.json({ 
      message: 'District-level data is currently unavailable due to API changes',
      state: state,
      districts: []
    });
    
  } catch (error) {
    console.error('District data error:', error);
    res.json({ error: 'District data unavailable due to API changes' });
  }
});

// Alternative: Get basic India data from reliable source
app.get('/api/india/basic', async (req, res) => {
  try {
    const data = await fetchData(API.INDIA, 'india-basic');
    if (data) {
      res.json({
        cases: data.cases,
        todayCases: data.todayCases,
        deaths: data.deaths,
        recovered: data.recovered,
        active: data.active,
        critical: data.critical,
        tests: data.tests
      });
    } else {
      res.json({ error: 'India data unavailable' });
    }
  } catch (error) {
    res.json({ error: 'India data unavailable' });
  }
});

// Error Handling
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong!' });
});

// Start Server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('Endpoints:');
  console.log(`- Global data: /api/global`);
  console.log(`- Global history: /api/global/history`);
  console.log(`- Vaccinations: /api/vaccinations`);
  console.log(`- Countries: /api/countries`);
  console.log(`- India data: /api/india`);
  console.log(`- India states: /api/india/states`);
  console.log(`- India basic: /api/india/basic`);
});
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
const PORT = process.env.PORT || 3000;

// covid19india.org sends no Access-Control-Allow-Origin header, so the
// browser can't fetch it directly. Everything else in this app (disease.sh)
// supports CORS and is called straight from the client — this is the only
// route that needs a server-side relay.
const INDIA_STATES_URL = 'https://data.covid19india.org/v4/min/data.min.json';
const CACHE_DURATION = 5 * 60 * 1000;
let statesCache = null;

app.use(express.static(path.join(__dirname, 'public')));

app.get('/api/india-states', async (req, res) => {
  try {
    const now = Date.now();
    if (!statesCache || now - statesCache.time >= CACHE_DURATION) {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      try {
        const response = await fetch(INDIA_STATES_URL, { signal: controller.signal });
        if (!response.ok) throw new Error(`Upstream returned ${response.status}`);
        statesCache = { data: await response.json(), time: now };
      } finally {
        clearTimeout(timeoutId);
      }
    }
    res.json(statesCache.data);
  } catch (err) {
    console.error('india-states error:', err.message);
    res.status(502).json({ error: 'India state/district data unavailable' });
  }
});

app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Something went wrong' });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
  console.log('Endpoint: /api/india-states (proxy for covid19india.org, no CORS otherwise)');
});

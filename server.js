const path = require('path');
const express = require('express');
require('dotenv').config();

const { dbClient, initDatabase, pool, testConnection } = require('./config/db');

const clientRoutes = require('./routes/clients');
const partRoutes = require('./routes/parts');
const quotationRoutes = require('./routes/quotations');

const app = express();
const PORT = Number(process.env.PORT || 3000);
const frontendRoot = path.join(__dirname, '..', 'frontend');

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

function normalizeLogoUrl(rawUrl) {
  const value = String(rawUrl || '').trim();

  if (!value) {
    return '';
  }

  try {
    const parsed = new URL(value);

    if (parsed.hostname.includes('drive.google.com')) {
      const idFromQuery = parsed.searchParams.get('id');
      const idFromPath = parsed.pathname.match(/\/d\/([^/]+)/)?.[1];
      const fileId = idFromQuery || idFromPath;

      if (fileId) {
        return `https://drive.google.com/thumbnail?id=${fileId}&sz=w1000`;
      }
    }

    if (parsed.hostname.includes('lh3.googleusercontent.com')) {
      return parsed.toString();
    }

    if (parsed.hostname.includes('dropbox.com')) {
      parsed.searchParams.set('raw', '1');
      parsed.searchParams.delete('dl');
      return parsed.toString();
    }

    return parsed.toString();
  } catch (_error) {
    return '';
  }
}

app.use('/css', express.static(path.join(frontendRoot, 'css')));
app.use('/js', express.static(path.join(frontendRoot, 'js')));

app.get('/', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'quotation.html'));
});

app.get('/quotation', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'quotation.html'));
});

app.get('/dashboard', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'dashboard.html'));
});

app.get('/view-quotations', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'view-quotations.html'));
});

app.get('/preview/:id', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'preview.html'));
});

app.get('/clients', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'clients.html'));
});

app.get('/parts', (_req, res) => {
  res.sendFile(path.join(frontendRoot, 'pages', 'parts.html'));
});

app.use('/api/clients', clientRoutes);
app.use('/api/parts', partRoutes);
app.use('/api/quotations', quotationRoutes);

app.get('/api/assets/logo', async (req, res) => {
  const logoUrl = normalizeLogoUrl(req.query.url);

  if (!logoUrl) {
    return res.status(400).json({ message: 'A valid logo URL is required.' });
  }

  try {
    const candidates = [logoUrl];

    try {
      const parsed = new URL(logoUrl);
      if (parsed.hostname.includes('drive.google.com')) {
        const fileId = parsed.searchParams.get('id');
        if (fileId) {
          candidates.push(`https://drive.google.com/uc?export=view&id=${fileId}`);
        }
      }
    } catch (_error) {
      // Ignore candidate expansion failures and keep the main URL.
    }

    for (const candidateUrl of candidates) {
      const response = await fetch(candidateUrl, {
        headers: {
          'User-Agent': 'AutoPartsQuotationGenerator/1.0'
        }
      });

      if (!response.ok) {
        continue;
      }

      const contentType = response.headers.get('content-type') || '';
      if (!contentType.startsWith('image/')) {
        continue;
      }

      const imageBuffer = Buffer.from(await response.arrayBuffer());

      res.setHeader('Content-Type', contentType.split(';')[0]);
      res.setHeader('Cache-Control', 'public, max-age=3600');
      return res.send(imageBuffer);
    }

    return res.status(415).json({ message: 'The provided link could not be resolved to a public image.' });
  } catch (error) {
    console.error('Logo proxy error:', error.message);
    res.status(500).json({ message: 'Failed to load the logo image.' });
  }
});

app.get('/api/stats', async (_req, res) => {
  try {
    const [[quoteStats]] = await pool.query(
      `SELECT
        COUNT(*) AS total_quotations,
        COALESCE(SUM(CASE WHEN status IN ('Sent', 'Accepted') THEN grand_total ELSE 0 END), 0) AS revenue_pipeline,
        COALESCE(SUM(CASE WHEN status = 'Accepted' THEN grand_total ELSE 0 END), 0) AS accepted_revenue
      FROM quotations`
    );
    const [[clientStats]] = await pool.query('SELECT COUNT(*) AS total_clients FROM clients');
    const [[partStats]] = await pool.query('SELECT COUNT(*) AS total_parts FROM spare_parts');
    const [recentQuotes] = await pool.query(
      `SELECT q.id, q.quote_number, q.quote_date, q.status, q.grand_total, c.client_name, c.company_name
       FROM quotations q
       INNER JOIN clients c ON c.id = q.client_id
       ORDER BY q.created_at DESC
       LIMIT 5`
    );

    res.json({
      total_quotations: Number(quoteStats.total_quotations || 0),
      total_clients: Number(clientStats.total_clients || 0),
      total_parts: Number(partStats.total_parts || 0),
      revenue_pipeline: Number(quoteStats.revenue_pipeline || 0),
      accepted_revenue: Number(quoteStats.accepted_revenue || 0),
      recent_quotations: recentQuotes
    });
  } catch (error) {
    console.error('Stats error:', error);
    res.status(500).json({ message: 'Failed to fetch dashboard statistics.' });
  }
});

app.use((req, res) => {
  if (req.path.startsWith('/api/')) {
    return res.status(404).json({ message: 'API endpoint not found.' });
  }

  res.redirect('/quotation');
});

async function startServer() {
  try {
    await testConnection();
    await initDatabase();

    console.log(`${dbClient.toUpperCase()} database ready`);

    app.listen(PORT, () => {
      console.log('AutoParts Quotation Generator running!');
      console.log(`Local: http://localhost:${PORT}`);
      if (process.env.COLAB_RELEASE_TAG) {
        console.log('Colab detected: use google.colab.kernel.proxyPort(PORT) to open the app.');
      }
    });
  } catch (error) {
    console.error('Server startup failed:', error.message);
    process.exit(1);
  }
}

startServer();

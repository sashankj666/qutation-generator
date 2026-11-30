const express = require('express');
const { dbClient, pool } = require('../config/db');

const router = express.Router();

function round2(value) {
  return Number(Number(value).toFixed(2));
}

function sanitizeItems(items = []) {
  return items.map((item) => {
    const quantity = Number(item.quantity || 0);
    const rate = Number(item.rate || 0);
    const gstPercentage = Number(item.gst_percentage || 0);
    const discountPercentage = Number(item.discount_percentage || 0);
    const gross = quantity * rate;
    const discountAmount = gross * (discountPercentage / 100);
    const taxable = gross - discountAmount;
    const gstAmount = taxable * (gstPercentage / 100);
    const lineTotal = taxable + gstAmount;

    return {
      spare_part_id: item.spare_part_id || null,
      part_name: item.part_name,
      part_number: item.part_number || null,
      car_model: item.car_model || null,
      quantity,
      rate: round2(rate),
      gst_percentage: round2(gstPercentage),
      discount_percentage: round2(discountPercentage),
      line_subtotal: round2(taxable),
      line_gst_amount: round2(gstAmount),
      line_total: round2(lineTotal)
    };
  });
}

function calculateTotals(items = []) {
  return items.reduce(
    (acc, item) => {
      acc.subtotal += item.line_subtotal;
      acc.gst_total += item.line_gst_amount;
      acc.discount_total += round2(item.quantity * item.rate * (item.discount_percentage / 100));
      acc.grand_total += item.line_total;
      return acc;
    },
    { subtotal: 0, gst_total: 0, discount_total: 0, grand_total: 0 }
  );
}

async function upsertCompanySettings(connection, seller = {}) {
  const companyName = (seller.company_name || '').trim();

  if (!companyName) {
    return;
  }

  const values = [
    1,
    companyName,
    seller.address || null,
    seller.phone || null,
    seller.email || null,
    seller.gstin || null,
    seller.website || null,
    seller.logo_url || null,
    seller.bank_name || null,
    seller.account_number || null,
    seller.ifsc_code || null,
    seller.terms || null
  ];

  const query =
    dbClient === 'sqlite'
      ? `INSERT INTO company_settings (
          id,
          company_name,
          address,
          phone,
          email,
          gstin,
          website,
          logo_url,
          bank_name,
          account_number,
          ifsc_code,
          terms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          company_name = excluded.company_name,
          address = excluded.address,
          phone = excluded.phone,
          email = excluded.email,
          gstin = excluded.gstin,
          website = excluded.website,
          logo_url = excluded.logo_url,
          bank_name = excluded.bank_name,
          account_number = excluded.account_number,
          ifsc_code = excluded.ifsc_code,
          terms = excluded.terms`
      : `INSERT INTO company_settings (
          id,
          company_name,
          address,
          phone,
          email,
          gstin,
          website,
          logo_url,
          bank_name,
          account_number,
          ifsc_code,
          terms
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
          company_name = VALUES(company_name),
          address = VALUES(address),
          phone = VALUES(phone),
          email = VALUES(email),
          gstin = VALUES(gstin),
          website = VALUES(website),
          logo_url = VALUES(logo_url),
          bank_name = VALUES(bank_name),
          account_number = VALUES(account_number),
          ifsc_code = VALUES(ifsc_code),
          terms = VALUES(terms)`;

  await connection.query(query, values);
}

async function resolveClientId(connection, payload) {
  if (payload.client_id) {
    return Number(payload.client_id);
  }

  const client = payload.client || {};
  const clientName = String(client.client_name || '').trim();
  const phone = String(client.phone || '').trim();

  if (!clientName || !phone) {
    throw new Error('Client name and phone are required.');
  }

  const companyName = String(client.company_name || '').trim();
  const email = String(client.email || '').trim();
  const address = String(client.address || '').trim();

  const [rows] = await connection.query(
    `SELECT id
     FROM clients
     WHERE client_name = ?
       AND phone = ?
       AND COALESCE(company_name, '') = ?
     LIMIT 1`,
    [clientName, phone, companyName]
  );

  if (rows.length) {
    const clientId = rows[0].id;
    await connection.query(
      `UPDATE clients
       SET company_name = ?, email = ?, address = ?
       WHERE id = ?`,
      [companyName || null, email || null, address || null, clientId]
    );
    return clientId;
  }

  const [result] = await connection.query(
    `INSERT INTO clients (client_name, company_name, phone, email, address)
     VALUES (?, ?, ?, ?, ?)`,
    [clientName, companyName || null, phone, email || null, address || null]
  );

  return result.insertId;
}

async function generateQuoteNumber(connection) {
  const now = new Date();
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const prefix = `QT-${year}${month}`;

  const [rows] = await connection.query(
    `SELECT quote_number
     FROM quotations
     WHERE quote_number LIKE ?
     ORDER BY id DESC
     LIMIT 1`,
    [`${prefix}%`]
  );

  let nextSequence = 1;

  if (rows.length) {
    const lastQuoteNumber = rows[0].quote_number;
    const lastSequence = Number(lastQuoteNumber.split('-').pop());
    nextSequence = lastSequence + 1;
  }

  return `${prefix}-${String(nextSequence).padStart(4, '0')}`;
}

router.get('/', async (req, res) => {
  const search = (req.query.q || '').trim();
  const status = (req.query.status || '').trim();

  try {
    let query = `
      SELECT
        q.id,
        q.quote_number,
        q.quote_date,
        q.valid_till,
        q.status,
        q.subtotal,
        q.gst_total,
        q.discount_total,
        q.grand_total,
        q.created_at,
        c.client_name,
        c.company_name,
        COUNT(qi.id) AS item_count
      FROM quotations q
      INNER JOIN clients c ON c.id = q.client_id
      LEFT JOIN quotation_items qi ON qi.quotation_id = q.id
      WHERE 1 = 1
    `;
    const params = [];

    if (search) {
      query += `
        AND (
          q.quote_number LIKE ?
          OR c.client_name LIKE ?
          OR c.company_name LIKE ?
        )
      `;
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    if (status) {
      query += ' AND q.status = ?';
      params.push(status);
    }

    query += `
      GROUP BY
        q.id,
        q.quote_number,
        q.quote_date,
        q.valid_till,
        q.status,
        q.subtotal,
        q.gst_total,
        q.discount_total,
        q.grand_total,
        q.created_at,
        c.client_name,
        c.company_name
      ORDER BY q.created_at DESC
    `;

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error('Fetch quotations error:', error);
    res.status(500).json({ message: 'Failed to fetch quotations.' });
  }
});

router.get('/settings/company', async (_req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM company_settings WHERE id = 1 LIMIT 1');
    res.json(rows[0] || null);
  } catch (error) {
    console.error('Fetch company settings error:', error);
    res.status(500).json({ message: 'Failed to fetch company settings.' });
  }
});

router.put('/settings/company', async (req, res) => {
  const {
    company_name,
    address,
    phone,
    email,
    gstin,
    website,
    logo_url,
    bank_name,
    account_number,
    ifsc_code,
    terms
  } = req.body;

  if (!company_name) {
    return res.status(400).json({ message: 'Company name is required.' });
  }

  try {
    await pool.query(
      `UPDATE company_settings
       SET company_name = ?, address = ?, phone = ?, email = ?, gstin = ?, website = ?, logo_url = ?,
           bank_name = ?, account_number = ?, ifsc_code = ?, terms = ?
       WHERE id = 1`,
      [
        company_name,
        address || null,
        phone || null,
        email || null,
        gstin || null,
        website || null,
        logo_url || null,
        bank_name || null,
        account_number || null,
        ifsc_code || null,
        terms || null
      ]
    );

    res.json({ message: 'Company settings updated successfully.' });
  } catch (error) {
    console.error('Update company settings error:', error);
    res.status(500).json({ message: 'Failed to update company settings.' });
  }
});

router.get('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const [quotes] = await pool.query(
      `SELECT
        q.*,
        c.client_name,
        c.company_name,
        c.phone AS client_phone,
        c.email AS client_email,
        c.address AS client_address
      FROM quotations q
      INNER JOIN clients c ON c.id = q.client_id
      WHERE q.id = ?
      LIMIT 1`,
      [id]
    );

    if (!quotes.length) {
      return res.status(404).json({ message: 'Quotation not found.' });
    }

    const [items] = await pool.query(
      `SELECT
        id,
        quotation_id,
        spare_part_id,
        part_name,
        part_number,
        car_model,
        quantity,
        rate,
        gst_percentage,
        discount_percentage,
        line_subtotal,
        line_gst_amount,
        line_total
      FROM quotation_items
      WHERE quotation_id = ?
      ORDER BY id ASC`,
      [id]
    );

    const [companyRows] = await pool.query('SELECT * FROM company_settings WHERE id = 1 LIMIT 1');

    res.json({
      quotation: quotes[0],
      items,
      company: companyRows[0] || null
    });
  } catch (error) {
    console.error('Fetch quotation error:', error);
    res.status(500).json({ message: 'Failed to fetch quotation.' });
  }
});

router.post('/', async (req, res) => {
  const { client_id, client, seller, quote_date, valid_till, notes, status = 'Draft', items = [] } = req.body;

  if ((!client_id && !client) || !quote_date || !valid_till || !Array.isArray(items) || !items.length) {
    return res.status(400).json({ message: 'Seller details, client details, dates, and at least one item are required.' });
  }

  if (!String(seller?.company_name || '').trim()) {
    return res.status(400).json({ message: 'Your business name is required.' });
  }

  for (const item of items) {
    if (!item.part_name || Number(item.quantity || 0) <= 0 || Number(item.rate || 0) < 0) {
      return res.status(400).json({ message: 'Each item must include part name, quantity, and rate.' });
    }
  }

  const connection = await pool.getConnection();

  try {
    await connection.beginTransaction();

    const resolvedClientId = await resolveClientId(connection, { client_id, client });
    const processedItems = sanitizeItems(items);
    const totals = calculateTotals(processedItems);
    const quoteNumber = await generateQuoteNumber(connection);

    await upsertCompanySettings(connection, seller);

    const [quoteResult] = await connection.query(
      `INSERT INTO quotations (
        quote_number,
        client_id,
        quote_date,
        valid_till,
        status,
        notes,
        subtotal,
        gst_total,
        discount_total,
        grand_total,
        created_by
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        quoteNumber,
        resolvedClientId,
        quote_date,
        valid_till,
        status,
        notes || null,
        round2(totals.subtotal),
        round2(totals.gst_total),
        round2(totals.discount_total),
        round2(totals.grand_total),
        null
      ]
    );

    for (const item of processedItems) {
      await connection.query(
        `INSERT INTO quotation_items (
          quotation_id,
          spare_part_id,
          part_name,
          part_number,
          car_model,
          quantity,
          rate,
          gst_percentage,
          discount_percentage,
          line_subtotal,
          line_gst_amount,
          line_total
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          quoteResult.insertId,
          item.spare_part_id,
          item.part_name,
          item.part_number,
          item.car_model,
          item.quantity,
          item.rate,
          item.gst_percentage,
          item.discount_percentage,
          item.line_subtotal,
          item.line_gst_amount,
          item.line_total
        ]
      );
    }

    await connection.commit();

    res.status(201).json({
      message: 'Quotation saved successfully.',
      id: quoteResult.insertId,
      quote_number: quoteNumber
    });
  } catch (error) {
    await connection.rollback();
    console.error('Create quotation error:', error);
    res.status(500).json({ message: 'Failed to save quotation.' });
  } finally {
    connection.release();
  }
});

router.put('/:id/status', async (req, res) => {
  const { id } = req.params;
  const { status } = req.body;
  const allowedStatuses = ['Draft', 'Sent', 'Accepted', 'Rejected'];

  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ message: 'Invalid status supplied.' });
  }

  try {
    const [result] = await pool.query('UPDATE quotations SET status = ? WHERE id = ?', [status, id]);

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Quotation not found.' });
    }

    res.json({ message: 'Quotation status updated successfully.' });
  } catch (error) {
    console.error('Update quotation status error:', error);
    res.status(500).json({ message: 'Failed to update quotation status.' });
  }
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const [result] = await pool.query('DELETE FROM quotations WHERE id = ?', [id]);

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Quotation not found.' });
    }

    res.json({ message: 'Quotation deleted successfully.' });
  } catch (error) {
    console.error('Delete quotation error:', error);
    res.status(500).json({ message: 'Failed to delete quotation.' });
  }
});

module.exports = router;

const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

router.get('/', async (req, res) => {
  const search = (req.query.q || '').trim();

  try {
    let query = `
      SELECT id, client_name, company_name, phone, email, address, created_at, updated_at
      FROM clients
    `;
    const params = [];

    if (search) {
      query += `
        WHERE client_name LIKE ?
        OR company_name LIKE ?
        OR phone LIKE ?
        OR email LIKE ?
      `;
      const like = `%${search}%`;
      params.push(like, like, like, like);
    }

    query += ' ORDER BY created_at DESC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error('Fetch clients error:', error);
    res.status(500).json({ message: 'Failed to fetch clients.' });
  }
});

router.post('/', async (req, res) => {
  const { client_name, company_name, phone, email, address } = req.body;

  if (!client_name || !phone) {
    return res.status(400).json({ message: 'Client name and phone are required.' });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO clients (client_name, company_name, phone, email, address)
       VALUES (?, ?, ?, ?, ?)`,
      [client_name, company_name || null, phone, email || null, address || null]
    );

    res.status(201).json({
      message: 'Client created successfully.',
      id: result.insertId
    });
  } catch (error) {
    console.error('Create client error:', error);
    res.status(500).json({ message: 'Failed to create client.' });
  }
});

router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { client_name, company_name, phone, email, address } = req.body;

  if (!client_name || !phone) {
    return res.status(400).json({ message: 'Client name and phone are required.' });
  }

  try {
    const [result] = await pool.query(
      `UPDATE clients
       SET client_name = ?, company_name = ?, phone = ?, email = ?, address = ?
       WHERE id = ?`,
      [client_name, company_name || null, phone, email || null, address || null, id]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Client not found.' });
    }

    res.json({ message: 'Client updated successfully.' });
  } catch (error) {
    console.error('Update client error:', error);
    res.status(500).json({ message: 'Failed to update client.' });
  }
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const [result] = await pool.query('DELETE FROM clients WHERE id = ?', [id]);

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Client not found.' });
    }

    res.json({ message: 'Client deleted successfully.' });
  } catch (error) {
    console.error('Delete client error:', error);
    res.status(500).json({ message: 'Failed to delete client. It may be linked to quotations.' });
  }
});

module.exports = router;

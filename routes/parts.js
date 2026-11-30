const express = require('express');
const { pool } = require('../config/db');

const router = express.Router();

router.get('/', async (req, res) => {
  const search = (req.query.q || '').trim();

  try {
    let query = `
      SELECT id, part_name, part_number, car_model, description, default_rate, gst_percentage, stock_qty, created_at, updated_at
      FROM spare_parts
    `;
    const params = [];

    if (search) {
      query += `
        WHERE part_name LIKE ?
        OR part_number LIKE ?
        OR car_model LIKE ?
      `;
      const like = `%${search}%`;
      params.push(like, like, like);
    }

    query += ' ORDER BY created_at DESC';

    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (error) {
    console.error('Fetch parts error:', error);
    res.status(500).json({ message: 'Failed to fetch spare parts.' });
  }
});

router.post('/', async (req, res) => {
  const { part_name, part_number, car_model, description, default_rate, gst_percentage, stock_qty } = req.body;

  if (!part_name || !part_number || !car_model) {
    return res.status(400).json({ message: 'Part name, part number, and car model are required.' });
  }

  try {
    const [result] = await pool.query(
      `INSERT INTO spare_parts (part_name, part_number, car_model, description, default_rate, gst_percentage, stock_qty)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        part_name,
        part_number,
        car_model,
        description || null,
        Number(default_rate || 0),
        Number(gst_percentage || 0),
        Number(stock_qty || 0)
      ]
    );

    res.status(201).json({
      message: 'Spare part created successfully.',
      id: result.insertId
    });
  } catch (error) {
    console.error('Create part error:', error);
    if (error.code === 'ER_DUP_ENTRY' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ message: 'Part number already exists.' });
    }
    res.status(500).json({ message: 'Failed to create spare part.' });
  }
});

router.put('/:id', async (req, res) => {
  const { id } = req.params;
  const { part_name, part_number, car_model, description, default_rate, gst_percentage, stock_qty } = req.body;

  if (!part_name || !part_number || !car_model) {
    return res.status(400).json({ message: 'Part name, part number, and car model are required.' });
  }

  try {
    const [result] = await pool.query(
      `UPDATE spare_parts
       SET part_name = ?, part_number = ?, car_model = ?, description = ?, default_rate = ?, gst_percentage = ?, stock_qty = ?
       WHERE id = ?`,
      [
        part_name,
        part_number,
        car_model,
        description || null,
        Number(default_rate || 0),
        Number(gst_percentage || 0),
        Number(stock_qty || 0),
        id
      ]
    );

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Spare part not found.' });
    }

    res.json({ message: 'Spare part updated successfully.' });
  } catch (error) {
    console.error('Update part error:', error);
    if (error.code === 'ER_DUP_ENTRY' || error.code === 'SQLITE_CONSTRAINT_UNIQUE') {
      return res.status(409).json({ message: 'Part number already exists.' });
    }
    res.status(500).json({ message: 'Failed to update spare part.' });
  }
});

router.delete('/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const [result] = await pool.query('DELETE FROM spare_parts WHERE id = ?', [id]);

    if (!result.affectedRows) {
      return res.status(404).json({ message: 'Spare part not found.' });
    }

    res.json({ message: 'Spare part deleted successfully.' });
  } catch (error) {
    console.error('Delete part error:', error);
    res.status(500).json({ message: 'Failed to delete spare part.' });
  }
});

module.exports = router;

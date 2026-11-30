const bcrypt = require('bcryptjs');

const DEFAULT_COMPANY = {
  company_name: 'AutoParts Quotation Generator',
  address: '21 Industrial Estate, Ring Road, Bengaluru, Karnataka 560001',
  phone: '+91 98765 43210',
  email: 'sales@autoparts.example',
  gstin: '29ABCDE1234F1Z5',
  website: 'www.autoparts.example',
  logo_url: '',
  bank_name: 'State Bank of India',
  account_number: '12345678901',
  ifsc_code: 'SBIN0000123',
  terms: [
    '1. Prices are valid only until the validity date shown on the quotation.',
    '2. Goods once sold will be subject to manufacturer warranty terms.',
    '3. Taxes are calculated as applicable on the date of quotation.'
  ].join('\n')
};

const DEFAULT_CLIENTS = [
  {
    client_name: 'Arjun Mehta',
    company_name: 'Speedline Motors',
    phone: '+91 9876543210',
    email: 'arjun@speedline.in',
    address: '14 Residency Road, Bengaluru, Karnataka 560025'
  },
  {
    client_name: 'Kavya Rao',
    company_name: 'Rao Auto Garage',
    phone: '+91 9988776655',
    email: 'kavya@raoauto.in',
    address: '55 MG Road, Mysuru, Karnataka 570001'
  }
];

const DEFAULT_PARTS = [
  {
    part_name: 'Front Brake Pad Set',
    part_number: 'BP-ALTO-001',
    car_model: 'Maruti Alto',
    description: 'OEM compatible ceramic brake pad set',
    default_rate: 1850,
    gst_percentage: 18,
    stock_qty: 25
  },
  {
    part_name: 'Clutch Plate Assembly',
    part_number: 'CP-SWIFT-010',
    car_model: 'Maruti Swift',
    description: 'Heavy duty clutch plate assembly',
    default_rate: 4200,
    gst_percentage: 18,
    stock_qty: 12
  },
  {
    part_name: 'Engine Oil Filter',
    part_number: 'OF-I20-110',
    car_model: 'Hyundai i20',
    description: 'Spin-on engine oil filter',
    default_rate: 450,
    gst_percentage: 18,
    stock_qty: 40
  },
  {
    part_name: 'Headlamp Unit RH',
    part_number: 'HL-CITY-225',
    car_model: 'Honda City',
    description: 'Right side headlamp unit',
    default_rate: 6350,
    gst_percentage: 28,
    stock_qty: 8
  }
];

const MYSQL_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    username VARCHAR(50) NOT NULL UNIQUE,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(100) NOT NULL UNIQUE,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS clients (
    id INT AUTO_INCREMENT PRIMARY KEY,
    client_name VARCHAR(100) NOT NULL,
    company_name VARCHAR(120),
    phone VARCHAR(30) NOT NULL,
    email VARCHAR(100),
    address TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS spare_parts (
    id INT AUTO_INCREMENT PRIMARY KEY,
    part_name VARCHAR(120) NOT NULL,
    part_number VARCHAR(80) NOT NULL UNIQUE,
    car_model VARCHAR(120) NOT NULL,
    description TEXT,
    default_rate DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    gst_percentage DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
    stock_qty INT NOT NULL DEFAULT 0,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS quotations (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quote_number VARCHAR(30) NOT NULL UNIQUE,
    client_id INT NOT NULL,
    quote_date DATE NOT NULL,
    valid_till DATE NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'Draft',
    notes TEXT,
    subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    gst_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    discount_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    grand_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    created_by INT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_quotations_client FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    CONSTRAINT fk_quotations_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS quotation_items (
    id INT AUTO_INCREMENT PRIMARY KEY,
    quotation_id INT NOT NULL,
    spare_part_id INT NULL,
    part_name VARCHAR(120) NOT NULL,
    part_number VARCHAR(80),
    car_model VARCHAR(120),
    quantity INT NOT NULL DEFAULT 1,
    rate DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    gst_percentage DECIMAL(5, 2) NOT NULL DEFAULT 18.00,
    discount_percentage DECIMAL(5, 2) NOT NULL DEFAULT 0.00,
    line_subtotal DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    line_gst_amount DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    line_total DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_items_quotation FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
    CONSTRAINT fk_items_part FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS company_settings (
    id INT PRIMARY KEY,
    company_name VARCHAR(150) NOT NULL,
    address TEXT,
    phone VARCHAR(30),
    email VARCHAR(100),
    gstin VARCHAR(30),
    website VARCHAR(100),
    logo_url VARCHAR(255),
    bank_name VARCHAR(120),
    account_number VARCHAR(50),
    ifsc_code VARCHAR(30),
    terms TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
  )`
];

const SQLITE_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS clients (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    client_name TEXT NOT NULL,
    company_name TEXT,
    phone TEXT NOT NULL,
    email TEXT,
    address TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS spare_parts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    part_name TEXT NOT NULL,
    part_number TEXT NOT NULL UNIQUE,
    car_model TEXT NOT NULL,
    description TEXT,
    default_rate REAL NOT NULL DEFAULT 0,
    gst_percentage REAL NOT NULL DEFAULT 18,
    stock_qty INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
  `CREATE TABLE IF NOT EXISTS quotations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quote_number TEXT NOT NULL UNIQUE,
    client_id INTEGER NOT NULL,
    quote_date TEXT NOT NULL,
    valid_till TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Draft',
    notes TEXT,
    subtotal REAL NOT NULL DEFAULT 0,
    gst_total REAL NOT NULL DEFAULT 0,
    discount_total REAL NOT NULL DEFAULT 0,
    grand_total REAL NOT NULL DEFAULT 0,
    created_by INTEGER,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (client_id) REFERENCES clients(id) ON DELETE CASCADE,
    FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS quotation_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    quotation_id INTEGER NOT NULL,
    spare_part_id INTEGER,
    part_name TEXT NOT NULL,
    part_number TEXT,
    car_model TEXT,
    quantity INTEGER NOT NULL DEFAULT 1,
    rate REAL NOT NULL DEFAULT 0,
    gst_percentage REAL NOT NULL DEFAULT 18,
    discount_percentage REAL NOT NULL DEFAULT 0,
    line_subtotal REAL NOT NULL DEFAULT 0,
    line_gst_amount REAL NOT NULL DEFAULT 0,
    line_total REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (quotation_id) REFERENCES quotations(id) ON DELETE CASCADE,
    FOREIGN KEY (spare_part_id) REFERENCES spare_parts(id) ON DELETE SET NULL
  )`,
  `CREATE TABLE IF NOT EXISTS company_settings (
    id INTEGER PRIMARY KEY,
    company_name TEXT NOT NULL,
    address TEXT,
    phone TEXT,
    email TEXT,
    gstin TEXT,
    website TEXT,
    logo_url TEXT,
    bank_name TEXT,
    account_number TEXT,
    ifsc_code TEXT,
    terms TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`
];

function getTimestampTriggers(tableName) {
  return [
    `DROP TRIGGER IF EXISTS ${tableName}_updated_at`,
    `CREATE TRIGGER ${tableName}_updated_at
      AFTER UPDATE ON ${tableName}
      FOR EACH ROW
      BEGIN
        UPDATE ${tableName}
        SET updated_at = CURRENT_TIMESTAMP
        WHERE id = NEW.id;
      END`
  ];
}

async function ensureSchema(pool, dbClient) {
  const statements = dbClient === 'sqlite' ? SQLITE_SCHEMA : MYSQL_SCHEMA;

  for (const statement of statements) {
    await pool.query(statement);
  }

  if (dbClient === 'sqlite') {
    const tables = ['users', 'clients', 'spare_parts', 'quotations', 'quotation_items', 'company_settings'];
    for (const tableName of tables) {
      for (const statement of getTimestampTriggers(tableName)) {
        await pool.query(statement);
      }
    }
  }
}

async function getRowCount(pool, tableName) {
  const [rows] = await pool.query(`SELECT COUNT(*) AS count FROM ${tableName}`);
  return Number(rows[0]?.count || 0);
}

async function seedDefaultAdmin(pool) {
  if (await getRowCount(pool, 'users')) {
    return;
  }

  const passwordHash = await bcrypt.hash('admin123', 10);

  await pool.query(
    `INSERT INTO users (username, full_name, email, password, role)
     VALUES (?, ?, ?, ?, ?)`,
    ['admin', 'Administrator', 'admin@autoparts.local', passwordHash, 'admin']
  );
}

async function seedCompany(pool) {
  if (await getRowCount(pool, 'company_settings')) {
    return;
  }

  await pool.query(
    `INSERT INTO company_settings (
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
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      1,
      DEFAULT_COMPANY.company_name,
      DEFAULT_COMPANY.address,
      DEFAULT_COMPANY.phone,
      DEFAULT_COMPANY.email,
      DEFAULT_COMPANY.gstin,
      DEFAULT_COMPANY.website,
      DEFAULT_COMPANY.logo_url,
      DEFAULT_COMPANY.bank_name,
      DEFAULT_COMPANY.account_number,
      DEFAULT_COMPANY.ifsc_code,
      DEFAULT_COMPANY.terms
    ]
  );
}

async function seedClients(pool) {
  if (await getRowCount(pool, 'clients')) {
    return;
  }

  for (const client of DEFAULT_CLIENTS) {
    await pool.query(
      `INSERT INTO clients (client_name, company_name, phone, email, address)
       VALUES (?, ?, ?, ?, ?)`,
      [client.client_name, client.company_name, client.phone, client.email, client.address]
    );
  }
}

async function seedParts(pool) {
  if (await getRowCount(pool, 'spare_parts')) {
    return;
  }

  for (const part of DEFAULT_PARTS) {
    await pool.query(
      `INSERT INTO spare_parts (
        part_name,
        part_number,
        car_model,
        description,
        default_rate,
        gst_percentage,
        stock_qty
      ) VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [
        part.part_name,
        part.part_number,
        part.car_model,
        part.description,
        part.default_rate,
        part.gst_percentage,
        part.stock_qty
      ]
    );
  }
}

async function initializeDatabase(pool, dbClient) {
  await ensureSchema(pool, dbClient);
  await seedDefaultAdmin(pool);
  await seedCompany(pool);
  await seedClients(pool);
  await seedParts(pool);
}

module.exports = {
  initializeDatabase
};

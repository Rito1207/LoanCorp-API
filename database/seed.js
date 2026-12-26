// ═══════════════════════════════════════════════════
// LoanCorp API — Жишээ өгөгдөл оруулах
// ═══════════════════════════════════════════════════
require('dotenv').config();
const fs = require('fs');
const path = require('path');
const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: process.env.NODE_ENV === 'production' 
    ? { rejectUnauthorized: false } 
    : false
});

const { customers, loans, payments } = require('./examples');

// Үндсэн функц
// ═══════════════════════════════════════════════════
async function main() {
  try {
    console.log('🚀 Database seed эхэллээ...\n');

    // 1. schema.sql ажиллуулах (хүснэгт үүсгэх)
    const schema = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
    await pool.query(schema);
    console.log('📋 Хүснэгтүүд үүсгэгдлээ\n');

    // 2. Харилцагчид нэмэх
    for (const c of customers) {
      try {
        await pool.query(
          `INSERT INTO customers 
           (customer_id, name, register_number, phone, email, classification, branch_code) 
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [c.customer_id, c.name, c.register_number, c.phone, c.email, c.classification, c.branch_code]
        );
        console.log(`✅ ${c.customer_id} | ${c.name.padEnd(15)} | ${c.phone} | Ангилал: ${c.classification}`);
      } catch (err) {
        console.error(`❌ ${c.customer_id} (${c.name}) ОРОХГҮЙ: ${err.message}`);
      }
    }

    // 3. Зээлүүд нэмэх
    console.log('\n💰 Зээлүүд нэмэх...');
    for (const l of loans) {
      try {
        await pool.query(
          `INSERT INTO loans 
           (loan_number, customer_id, loan_type, amount, remaining_balance, monthly_payment, 
            total_months, paid_months, consecutive_ontime_months, start_date, due_date, 
            next_payment_date, payment_account, payment_bank, status, overdue_days, branch_code)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17)`,
          [l.loan_number, l.customer_id, l.loan_type, l.amount, l.remaining_balance, l.monthly_payment,
           l.total_months, l.paid_months, l.consecutive_ontime_months, l.start_date, l.due_date,
           l.next_payment_date, l.payment_account, l.payment_bank, l.status, l.overdue_days, l.branch_code]
        );
        console.log(`✅ ${l.loan_number} | ${l.payment_bank.padEnd(12)} | ${l.amount.toLocaleString()}₮`);
      } catch (err) {
        console.error(`❌ ${l.loan_number} ОРОХГҮЙ: ${err.message}`);
      }
    }

    // 4. Төлбөрийн түүх нэмэх
    console.log('\n💳 Төлбөрийн түүх нэмэх...');
    for (const p of payments) {
      try {
        await pool.query(
          `INSERT INTO payments 
           (loan_number, payment_date, expected_amount, paid_amount, shortage, is_late, days_late) 
           VALUES ($1, $2, $3, $4, $5, $6, $7)`,
          [p.loan_number, p.payment_date, p.expected_amount, p.paid_amount, p.shortage, p.is_late, p.days_late]
        );
      } catch (err) {
        console.error(`❌ Payment ОРОХГҮЙ: ${err.message}`);
      }
    }
    console.log(`✅ ${payments.length} төлбөр нэмэгдлээ`);

    // 5. Шалгалт
    const result = await pool.query('SELECT customer_id, name, phone FROM customers ORDER BY customer_id');
    console.log('\n🔍 Database-д орсон харилцагчид:');
    result.rows.forEach(r => {
      console.log(`   ${r.customer_id} | ${r.name.padEnd(15)} | ${r.phone}`);
    });
    console.log(`\n📊 Нийт ${result.rows.length} харилцагч\n`);

  } catch (err) {
    console.error('❌ Гол алдаа:', err);
  } finally {
    await pool.end();
  }
}

main();
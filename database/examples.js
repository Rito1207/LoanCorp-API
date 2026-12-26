// Өнөөдрөөс N хоногийн өмнө/хойш огноо
function addDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().split('T')[0];
}

// ═══════════════════════════════════════════════════
// Жишээ харилцагчид
// ═══════════════════════════════════════════════════
const customers = [
  { customer_id: 'C001', name: 'Болд', register_number: 'УБ95011234', phone: '99001122', email: 'bold@email.mn', classification: 'A', branch_code: 'BR01' },
  { customer_id: 'C002', name: 'Сараа', register_number: 'РД88123456', phone: '88334455', email: 'saraa@email.mn', classification: 'C', branch_code: 'BR01' },
  { customer_id: 'C003', name: 'Энхээ Цэцэг', register_number: 'ОЕ92087654', phone: '95667788', email: 'enkhe@email.mn', classification: 'B', branch_code: 'BR02' },
  { customer_id: 'C004', name: 'Тэмүүлэн', register_number: 'УБ90112233', phone: '94556677', email: 'temuulen@email.mn', classification: 'D', branch_code: 'BR03' }
];

// ═══════════════════════════════════════════════════
// Жишээ зээлүүд
// ═══════════════════════════════════════════════════
const loans = [
  { loan_number: 'LC001', customer_id: 'C001', loan_type: 'consumer', amount: 2000000, remaining_balance: 1500000, monthly_payment: 195000, total_months: 12, paid_months: 3, consecutive_ontime_months: 3, start_date: addDays(-90), due_date: addDays(20), next_payment_date: addDays(7), payment_account: '5012345678', payment_bank: 'Хаан банк', status: 'active', overdue_days: 0, branch_code: 'BR01' },
  { loan_number: 'LC007', customer_id: 'C001', loan_type: 'salary', amount: 1000000, remaining_balance: 500000, monthly_payment: 95000, total_months: 12, paid_months: 6, consecutive_ontime_months: 2, start_date: addDays(-180), due_date: addDays(180), next_payment_date: addDays(15), payment_account: '4001234567', payment_bank: 'Голомт банк', status: 'active', overdue_days: 0, branch_code: 'BR01' },
  { loan_number: 'LC002', customer_id: 'C002', loan_type: 'business', amount: 5000000, remaining_balance: 4200000, monthly_payment: 480000, total_months: 12, paid_months: 2, consecutive_ontime_months: 0, start_date: addDays(-60), due_date: addDays(-16), next_payment_date: addDays(-16), payment_account: '5012345678', payment_bank: 'Хаан банк', status: 'overdue', overdue_days: 16, branch_code: 'BR01' },
  { loan_number: 'LC003', customer_id: 'C003', loan_type: 'consumer', amount: 1000000, remaining_balance: 850000, monthly_payment: 105000, total_months: 12, paid_months: 2, consecutive_ontime_months: 2, start_date: addDays(-60), due_date: addDays(3), next_payment_date: addDays(3), payment_account: '4001234567', payment_bank: 'Голомт банк', status: 'active', overdue_days: 0, branch_code: 'BR02' },
  { loan_number: 'LC004', customer_id: 'C004', loan_type: 'consumer', amount: 3000000, remaining_balance: 2700000, monthly_payment: 280000, total_months: 12, paid_months: 1, consecutive_ontime_months: 0, start_date: addDays(-90), due_date: addDays(-35), next_payment_date: addDays(-35), payment_account: '5012345678', payment_bank: 'Хаан банк', status: 'overdue', overdue_days: 35, branch_code: 'BR03' }
];

// ═══════════════════════════════════════════════════
// Жишээ төлбөрийн түүх
// ═══════════════════════════════════════════════════
const payments = [
  { loan_number: 'LC001', payment_date: addDays(-83), expected_amount: 195000, paid_amount: 195000, shortage: 0, is_late: false, days_late: 0 },
  { loan_number: 'LC001', payment_date: addDays(-53), expected_amount: 195000, paid_amount: 195000, shortage: 0, is_late: false, days_late: 0 },
  { loan_number: 'LC001', payment_date: addDays(-23), expected_amount: 195000, paid_amount: 195000, shortage: 0, is_late: false, days_late: 0 },
  { loan_number: 'LC002', payment_date: addDays(-53), expected_amount: 480000, paid_amount: 480000, shortage: 0, is_late: false, days_late: 0 },
  { loan_number: 'LC002', payment_date: addDays(-23), expected_amount: 480000, paid_amount: 300000, shortage: 180000, is_late: false, days_late: 0 }
];

// ═══════════════════════════════════════════════════
module.exports = { customers, loans, payments };

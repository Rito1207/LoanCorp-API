const express = require('express');
const router = express.Router();
const path = require('path');
const fs = require('fs');
const db = require('../database/db');

// ═══════════════════════════════════════════════════
// 📄 ЗЭЭЛИЙН БАРИМТУУД (гэрээ, эргэн төлөлтийн хуваарь)
// documents/<loan_number>/{contract|schedule}.pdf гэсэн
// бүтцээр хадгалагдана. Chatbot эндээс татаж харилцагчид өгнө.
// ═══════════════════════════════════════════════════
const policyStore = require('../services/policyStore');

// ═══════════════════════════════════════════════════════════════
// 💰 АЛДАНГИ — БАЙГУУЛЛАГЫН БҮРТГЭСЭН ДҮРМЭЭС тооцно
// ═══════════════════════════════════════════════════════════════
// ⚠️ Өмнө нь API алданги ОГТ буцаадаггүй байсан тул chatbot өөрийн
//    хатуу бичсэн шатлалаар тооцдог байв — байгууллагын бодит
//    дүрэмтэй зөрөх эрсдэлтэй. Одоо НЭГ эх сурвалж: энд,
//    байгууллагын loan_policies дүрмээс.
//    Дүрэм бүртгэгдээгүй бол configured:false, amount:null —
//    ТААМАГЛАЖ тооцохгүй, chatbot ч таамаглан хэлэхгүй.
async function computePenalty(loan) {
  const overdue = Number(loan.overdue_days) || 0;
  const base = { configured: false, amount: null, overdue_days: overdue };
  if (overdue <= 0) return { ...base, amount: 0 };

  let rules;
  try {
    rules = (await policyStore.getAll()).values || {};
  } catch (err) {
    return base;                       // дүрэм уншигдахгүй — таамаглахгүй
  }

  const dailyRate = rules['penalty.dailyRate'];       // 0.005 = өдөрт 0.5%
  const graceDays = Number(rules['penalty.graceDays']) || 0;
  if (dailyRate == null || !Number.isFinite(Number(dailyRate))) return base;

  const chargeDays = Math.max(0, overdue - graceDays);
  // Алдангийн суурь: хугацаа хэтэрсэн үлдэгдэл
  const amount = Math.round(Number(loan.remaining_balance || 0) *
                            Number(dailyRate) * chargeDays);
  return {
    configured: true,
    amount,
    daily_rate: Number(dailyRate),
    grace_days: graceDays,
    charge_days: chargeDays,
    overdue_days: overdue
  };
}

// Нэг зээлийг баяжуулах (жагсаалт/дэлгэрэнгүй хоёулаа ашиглана)
async function enrichLoan(loan) {
  // ⚠️ COALESCE: monthly_rate NULL үед өмнө нь NaN → totalToClose null
  //    болж алга болдог байв
  const rate = Number(loan.monthly_rate) || 0;
  const remaining = Number(loan.remaining_balance) || 0;
  const currentMonthInterest = Math.round(remaining * rate);
  const penalty = await computePenalty(loan);

  return {
    ...loan,
    currentMonthInterest,
    penalty,
    // ⚠️ Өмнө нь алданги ороогүй тул хэтэрсэн зээлийг хаах дүн
    //    ДУТУУ хэлэгддэг байв — харилцагч дутуу төлөөд зээл нь
    //    хаагдалгүй үлдэх эрсдэл.
    totalToClose: remaining + currentMonthInterest + (penalty.amount || 0),
    totalPaid: Number(loan.amount || 0) - remaining,
    // Сунгалтын дараа сөрөг гарч болдог байсныг хязгаарлана
    remainingMonths: Math.max(0,
      Number(loan.total_months || 0) - Number(loan.paid_months || 0))
  };
}

const DOCS_ROOT = path.join(__dirname, '..', 'documents');
const DOC_TYPES = {
  contract: 'Зээлийн гэрээ',
  schedule: 'Эргэн төлөлтийн хуваарь'
};

// Path traversal-аас хамгаалах: зээлийн дугаар зөвхөн энгийн тэмдэгт
function isSafeLoanNumber(s) {
  return /^[A-Za-z0-9_-]{1,40}$/.test(s);
}

router.get('/customer/:customerId', async (req, res) => {
  try {
    const loans = await db.getLoansByCustomer(req.params.customerId);

    if (!loans || loans.length === 0) {
      // ⚠️ "Зээлгүй харилцагч" ба "ОГТ БАЙХГҮЙ харилцагч" хоёр ӨӨР.
      //    Өмнө нь хоёуланд нь 200 + хоосон жагсаалт буцдаг байсан тул
      //    буруу ID-гаар асуухад chatbot "танд зээл байхгүй" гэж
      //    хэлэх эрсдэлтэй байв. Одоо байхгүй харилцагчид 404.
      const customer = await db.findCustomerById(req.params.customerId)
        .catch(() => null);
      if (!customer) {
        return res.status(404).json({ error: 'Харилцагч олдсонгүй' });
      }
      return res.json({ success: true, loans: [], count: 0 });
    }

    const enriched = await Promise.all(loans.map(enrichLoan));

    res.json({
      success: true,
      count: loans.length,
      loans: enriched
    });
  } catch (err) {
    console.error('Алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// 🆕 Бүх идэвхтэй/хэтэрсэн зээлийн жагсаалт, хуудаслагдсан
// (⚠️ /:loanNumber-ээс ӨМНӨ бичигдсэн байх ёстой, эс тэгвэл
//  "active"/"overdue" гэдгийг loanNumber гэж андуурна)
// GET /api/loans/active?page=1&limit=500
// GET /api/loans/overdue?page=1&limit=500
router.get('/active', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit) || 500));
    const loans = await db.getAllLoansPaged({ overdueOnly: false, limit, offset: (page - 1) * limit });
    res.json({ success: true, page, limit, count: loans.length, hasMore: loans.length === limit, loans });
  } catch (err) {
    console.error('Алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

router.get('/overdue', async (req, res) => {
  try {
    const page = Math.max(1, parseInt(req.query.page) || 1);
    const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit) || 500));
    const loans = await db.getAllLoansPaged({ overdueOnly: true, limit, offset: (page - 1) * limit });
    res.json({ success: true, page, limit, count: loans.length, hasMore: loans.length === limit, loans });
  } catch (err) {
    console.error('Алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// Зээлийн баримтуудын жагсаалт
// GET /api/loans/:loanNumber/documents
router.get('/:loanNumber/documents', async (req, res) => {
  try {
    const { loanNumber } = req.params;
    if (!isSafeLoanNumber(loanNumber)) {
      return res.status(400).json({ error: 'Зээлийн дугаар буруу' });
    }
    const dir = path.join(DOCS_ROOT, loanNumber);
    const documents = [];
    for (const [type, name] of Object.entries(DOC_TYPES)) {
      if (fs.existsSync(path.join(dir, `${type}.pdf`))) {
        documents.push({ type, name, filename: `${loanNumber}_${name}.pdf` });
      }
    }
    res.json({ success: true, loan_number: loanNumber, count: documents.length, documents });
  } catch (err) {
    console.error('Алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// Нэг баримтыг татах (PDF stream)
// GET /api/loans/:loanNumber/documents/:type   (type: contract | schedule)
router.get('/:loanNumber/documents/:type', async (req, res) => {
  try {
    const { loanNumber, type } = req.params;
    if (!isSafeLoanNumber(loanNumber) || !DOC_TYPES[type]) {
      return res.status(400).json({ error: 'Хүсэлт буруу' });
    }
    const filePath = path.join(DOCS_ROOT, loanNumber, `${type}.pdf`);
    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ error: 'Баримт олдсонгүй' });
    }
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition',
      `attachment; filename="${encodeURIComponent(`${loanNumber}_${DOC_TYPES[type]}.pdf`)}"`);
    fs.createReadStream(filePath).pipe(res);
  } catch (err) {
    console.error('Алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

router.get('/:loanNumber', async (req, res) => {
  try {
    const loan = await db.getLoanByNumber(req.params.loanNumber);
    if (!loan) {
      return res.status(404).json({ error: 'Зээл олдсонгүй' });
    }

    const enriched = await enrichLoan(loan);
    const payments = await db.getPaymentHistory(req.params.loanNumber);

    res.json({
      success: true,
      loan: { ...enriched, recentPayments: payments }
    });
  } catch (err) {
    // ⚠️ Энэ catch өмнө нь ЛОГГҮЙ байсан — дэлгэрэнгүйн 500 алдаанууд
    //    хаанаас ч харагдахгүй байв
    console.error('Зээлийн дэлгэрэнгүй алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

module.exports = router;
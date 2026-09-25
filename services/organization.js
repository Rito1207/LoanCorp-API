// ═══════════════════════════════════════════════════════════════
// 🏛️ ORGANIZATION PROFILE — байгууллагын "паспорт"
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Chatbot нь бүх байгууллагад ижил хатуу кодтой байх ёсгүй.
//   Компани бүр өөрийн зээлийн бүтээгдэхүүн, хүү, хязгаар,
//   банкны данс, салбартай.
//
//   Энэ модуль тухайн байгууллагын БОДИТ ӨГӨГДЛӨӨС дараах зүйлийг
//   гаргаж авч, chatbot руу дамжуулна:
//
//     • Ямар зээлийн бүтээгдэхүүн БОДИТООР олгож байна вэ
//     • Тэдгээрийн бодит хүү, доод/дээд дүн, хугацаа
//     • Ямар банкны данс руу төлбөр хүлээж авдаг вэ
//     • Хэдэн харилцагч, хэдэн идэвхтэй зээлтэй вэ
//     • Ямар үйлдлүүд боломжтой вэ (гэрээ татах, сунгах…)
//
//   Chatbot үүнийг аваад ӨӨРИЙГӨӨ ТОХИРУУЛНА. Өөрөөр хэлбэл нэг
//   chatbot-ыг ямар ч зээлийн байгууллагад залгахад тэр байгууллагын
//   тоо баримтаар ярьж эхэлнэ.
//
// ⚠️ ЗАРЧИМ: Бид тоо ЗОХИОХГҮЙ. Бүх утга нь loans хүснэгт дэх
//    БОДИТ гэрээнүүдээс тооцоологдоно. Өгөгдөл байхгүй бол тэр
//    талбарыг буцаахгүй — chatbot өөрийн үндсэн утгаа хэрэглэнэ.
// ═══════════════════════════════════════════════════════════════

const db = require('../database/db');
const { pool } = db;
const policyStore = require('./policyStore');

// Кэш — энэ мэдээлэл байнга өөрчлөгддөггүй тул давтан бодохгүй
let cache = null;
let cachedAt = 0;
const CACHE_TTL_MS = 5 * 60 * 1000;

// Хүний уншихад ойлгомжтой болгож дугуйруулна
// (Бодит гэрээнүүд 97,000₮ гэх мэт байвал "100,000₮" гэж хэлэх нь зөв)
function roundDown(n, step) {
  if (!n) return 0;
  return Math.floor(n / step) * step;
}
function roundUp(n, step) {
  if (!n) return 0;
  return Math.ceil(n / step) * step;
}
function stepFor(n) {
  if (n >= 10000000) return 1000000;
  if (n >= 1000000) return 100000;
  return 10000;
}

// ═══════════════════════════════════════════════════════════════
// 1️⃣ БҮТЭЭГДЭХҮҮНИЙГ БОДИТ ГЭРЭЭНЭЭС ГАРГАХ
// ═══════════════════════════════════════════════════════════════
async function deriveProducts() {
  // Зөвхөн сүүлийн 2 жилийн гэрээг тооцно — хуучирсан нөхцөл
  // өнөөдрийн санал болгох зүйлийг гажуудуулах ёсгүй
  const rows = await pool.query(`
    SELECT
      COALESCE(NULLIF(TRIM(loan_type), ''), 'Зээл') AS loan_type,
      COUNT(*)::int                AS cnt,
      MIN(amount)::bigint          AS min_amount,
      MAX(amount)::bigint          AS max_amount,
      MIN(total_months)::int       AS min_months,
      MAX(total_months)::int       AS max_months,
      AVG(monthly_rate)::float     AS avg_rate,
      MIN(monthly_rate)::float     AS min_rate,
      MAX(monthly_rate)::float     AS max_rate
    FROM loans
    WHERE created_at > NOW() - INTERVAL '2 years'
    GROUP BY 1
    HAVING COUNT(*) >= 1
    ORDER BY COUNT(*) DESC
  `);

  return rows.rows.map(r => {
    const minA = roundDown(Number(r.min_amount), stepFor(Number(r.min_amount)));
    const maxA = roundUp(Number(r.max_amount), stepFor(Number(r.max_amount)));
    return {
      name: r.loan_type,
      contracts: r.cnt,                       // хэдэн гэрээ дээр суурилсан бэ
      amount: { min: minA, max: maxA },
      duration: { min: r.min_months, max: r.max_months },
      monthlyRate: Number((r.avg_rate || 0).toFixed(4)),
      rateRange: { min: Number(r.min_rate), max: Number(r.max_rate) },
      // Хэдэн гэрээ дээр тулгуурласан нь итгэх түвшинг заана
      confidence: r.cnt >= 20 ? 'high' : r.cnt >= 5 ? 'medium' : 'low'
    };
  });
}

// ═══════════════════════════════════════════════════════════════
// 2️⃣ ТӨЛБӨР ХҮЛЭЭН АВАХ ДАНСУУД
// ═══════════════════════════════════════════════════════════════
// ⚠️ ЧУХАЛ АЮУЛГҮЙ БАЙДЛЫН ЗААВАР:
//    `loans.payment_account` нь ЗЭЭЛ ТУС БҮРИЙН дансны дугаар
//    (харилцагч бүрд өөр). Үүнийг "байгууллагын данс" гэж chatbot-д
//    дамжуулбал chatbot бусад хүний данс руу төлбөр хийлгэхээр
//    зөвлөх аюултай. Тиймээс ЗӨВХӨН БАНКНЫ НЭРИЙГ буцаана —
//    дансны дугаарыг хэрэглэгч өөрийн зээлээ баталгаажуулсны дараа
//    зөвхөн ӨӨРИЙНХӨӨ зээлээс харна.
async function deriveBanks() {
  const rows = await pool.query(`
    SELECT payment_bank AS bank, COUNT(*)::int AS cnt
    FROM loans
    WHERE payment_bank IS NOT NULL AND payment_bank <> ''
      AND status = 'active'
    GROUP BY 1
    ORDER BY COUNT(*) DESC
    LIMIT 10
  `);
  // account талбарыг ЗОРИУДААР буцаахгүй
  return rows.rows.map(r => ({ bank: r.bank, loans: r.cnt }));
}

// ═══════════════════════════════════════════════════════════════
// 3️⃣ САЛБАРУУД
// ═══════════════════════════════════════════════════════════════
async function deriveBranches() {
  try {
    const rows = await pool.query(`
      SELECT branch_code AS code, COUNT(*)::int AS customers
      FROM customers
      WHERE branch_code IS NOT NULL AND branch_code <> ''
      GROUP BY 1 ORDER BY 2 DESC LIMIT 20
    `);
    return rows.rows;
  } catch (e) {
    return [];
  }
}

// ═══════════════════════════════════════════════════════════════
// 4️⃣ ХАРИЛЦАГЧИЙН АНГИЛЛЫН ЗАДАРГАА
// ═══════════════════════════════════════════════════════════════
async function deriveClassifications() {
  const rows = await pool.query(`
    SELECT COALESCE(classification, 'A') AS class, COUNT(*)::int AS cnt
    FROM customers GROUP BY 1 ORDER BY 1
  `);
  return rows.rows;
}

// ═══════════════════════════════════════════════════════════════
// 4.5️⃣ 📜 БАЙГУУЛЛАГЫН ДҮРЭМ, БОДЛОГО
// ═══════════════════════════════════════════════════════════════
//
// ⚠️ ЭНЭ БҮЛЭГ ХАМГИЙН ЧУХАЛ:
//    Зээлийн байгууллага бүр өөр дүрэмтэй. Нэг нь хугацаа хэтэрсэн
//    зээлийг 30 хоног хүртэл сунгадаг бол нөгөө нь ОГТ сунгадаггүй.
//
//    Chatbot энэ дүрмийг МЭДЭХГҮЙГЭЭР "сунгах боломжгүй" гэж хэлбэл
//    хэрэглэгчийг буруу мэдээллээр хөөж, боломжтой байсан сунгалтыг
//    алдуулна. Эсрэгээр "боломжтой" гэж хэлээд болохгүй бол
//    хоосон найдвар төрүүлнэ.
//
//    Тиймээс: дүрэм ТОХИРУУЛАГДААГҮЙ бол `configured: false` гэж
//    шударгаар мэдэгдэнэ. Chatbot тэр үед батлан хэлэхийн оронд
//    "гэрээний нөхцөлөөр шалгана" гэж хариулна.
//
// 🔧 Тохируулах арга (.env файлд):
//    EXTENSION_MAX_OVERDUE_DAYS=15     # хэтэрсэн зээлийг хэдэн хоног хүртэл сунгах вэ
//    EXTENSION_MAX_MONTHS=6
//    EXTENSION_MONTHLY_RATE=0.02
//    EXTENSION_SERVICE_FEE=5000
//    EXTENSION_ALLOWED_WHEN_OVERDUE=true|false
//    PENALTY_DAILY_RATE=0.005          # хугацаа хэтэрсэн өдрийн алданги
//    PENALTY_GRACE_DAYS=0              # алданги эхлэхээс өмнөх хоног
const num = (k) => {
  const v = parseInt(process.env[k], 10);
  return Number.isFinite(v) ? v : null;
};
const flt = (k) => {
  const v = parseFloat(process.env[k]);
  return Number.isFinite(v) ? v : null;
};
const bool = (k) => {
  const v = process.env[k];
  if (v === undefined || v === '') return null;
  return v === 'true' || v === '1';
};

// Бодит практикаас нотолгоо цуглуулна: хугацаа хэтэрсэн зээлийг
// хэдэн хоног хүртэл сунгаж байсан бэ? Энэ нь дүрмийг ОРЛОХГҮЙ,
// зөвхөн лавлагаа болно (админд харагдана).
async function observedExtensionPractice() {
  try {
    const r = await pool.query(`
      SELECT
        COUNT(*)::int                       AS approved_extensions,
        MAX(l.overdue_days)::int            AS max_overdue_at_extension
      FROM extension_history e
      JOIN loans l ON l.loan_number = e.loan_number
      WHERE e.status = 'approved'
    `);
    return r.rows[0] || null;
  } catch (e) {
    return null;
  }
}

async function derivePolicies() {
  const maxOverdue = num('EXTENSION_MAX_OVERDUE_DAYS');
  const allowedWhenOverdue = bool('EXTENSION_ALLOWED_WHEN_OVERDUE');
  const penaltyRate = flt('PENALTY_DAILY_RATE');

  const observed = await observedExtensionPractice();

  // 📜 Байгууллагын өөрийн бүртгэсэн БҮХ дүрэм (loan_policies хүснэгт)
  //    Эдгээр нь chatbot-ийн knowledge/policy.js түлхүүртэй яг таарна.
  let orgRules = { values: {}, configured: 0, available: 0, sources: {} };
  try {
    orgRules = await policyStore.getAll();
  } catch (e) {
    console.error('⚠️ Бодлогын сан уншиж чадсангүй:', e.message);
  }

  // ⚠️ ЭНД ӨМНӨ НЬ ЗӨВХӨН .env УНШИГДАЖ БАЙВ. Админ /api/policies-оор
  //    'extension.maxOverdueDays' бүртгэсэн ч энэ хэсэг null хэвээр үлдэж,
  //    chatbot "гэрээгээ шалгуулна уу" гэж хэлсээр байсан. Одоо:
  //    БАЙГУУЛЛАГЫН БҮРТГЭСЭН ХҮСНЭГТ > .env > null гэсэн дараалалтай.
  const v = orgRules.values || {};
  const pick = (ruleKey, envVal) =>
    (v[ruleKey] !== undefined && v[ruleKey] !== null) ? v[ruleKey] : envVal;

  const extAllowed = pick('extension.allowedWhenOverdue', allowedWhenOverdue);
  const extMaxOverdue = pick('extension.maxOverdueDays', maxOverdue);
  const penDaily = pick('penalty.dailyRate', penaltyRate);

  return {
    // 🔑 Chatbot энэ объектыг шууд өөрийн policy сан руу буулгана.
    //    Түлхүүр бүр байгууллагын БОДИТ дүрэм — таамаг биш.
    rules: orgRules.values,
    rulesMeta: {
      configured: orgRules.configured,
      available: orgRules.available,
      sources: orgRules.sources
    },
    extension: {
      // ⚠️ Аль нэг утга тохируулагдсан үед л батлан хэлж болно
      configured: extMaxOverdue != null || extAllowed != null,
      allowedWhenOverdue: extAllowed,           // null = мэдэгдэхгүй
      maxOverdueDays: extMaxOverdue,            // null = мэдэгдэхгүй
      maxMonths: pick('extension.maxMonths', num('EXTENSION_MAX_MONTHS')),
      monthlyRate: pick('interest.monthlyRate', flt('EXTENSION_MONTHLY_RATE')),
      serviceFee: pick('extension.serviceFee', num('EXTENSION_SERVICE_FEE')),
      // Лавлагаа: бодит практикт юу болж байсан бэ
      observed
    },
    penalty: {
      configured: penDaily != null,
      dailyRate: penDaily,                      // null = мэдэгдэхгүй
      graceDays: pick('penalty.graceDays', num('PENALTY_GRACE_DAYS'))
    },
    // ⚠️ Chatbot-д зориулсан тодорхой заавар
    disclosure: {
      note: 'configured=false талбаруудыг харилцагчид БАТЛАН хэлэхгүй. ' +
            'Эдгээрийг .env-д тохируулж баталгаажуулна уу.'
    }
  };
}

// ═══════════════════════════════════════════════════════════════
// 5️⃣ БҮГДИЙГ НЭГТГЭХ
// ═══════════════════════════════════════════════════════════════
async function build() {
  // ⚠️ ӨМНӨ НЬ бүх алдааг залгиад ХООСОН профайл буцаадаг байв.
  //    DB түр унтрахад chatbot "энэ байгууллагад бүтээгдэхүүн байхгүй"
  //    гэж итгэж, 5 минутын турш кэшнээс худал ярьдаг байсан.
  //    Одоо: аль хэсэг нь унасныг degraded-д тэмдэглэнэ; getProfile
  //    degraded профайлыг КЭШЛЭХГҮЙ (дараагийн хүсэлт дахин оролдоно).
  const degraded = [];
  const guard = (name, promise, fallback) =>
    promise.catch(err => {
      console.error('⚠️ Байгууллагын профайл: ' + name + ' уншигдсангүй —', err.message);
      degraded.push(name);
      return fallback;
    });

  const [products, banks, branches, classes, stats, policies] = await Promise.all([
    guard('products', deriveProducts(), []),
    guard('banks', deriveBanks(), []),
    guard('branches', deriveBranches(), []),
    guard('classifications', deriveClassifications(), []),
    guard('stats', db.getStats(), null),
    guard('policies', derivePolicies(), null)
  ]);

  // Хугацаа хэтэрсэн зээлийн эзлэх хувь — chatbot эрсдэлийн
  // мессежээ үүнд тохируулж болно
  let overdueRate = null;
  if (stats && stats.activeLoans > 0) {
    overdueRate = Number((stats.overdueLoans / stats.activeLoans).toFixed(3));
  }

  return {
    organization: {
      name: process.env.ORGANIZATION_NAME || null,
      phone: process.env.ORGANIZATION_PHONE || null,
      address: process.env.ORGANIZATION_ADDRESS || null,
      workingHours: process.env.ORGANIZATION_HOURS || null
    },

    // 📦 Бодит гэрээнээс гаргасан бүтээгдэхүүнүүд
    products,

    // 🏦 Төлбөр хүлээн авдаг данснууд
    banks,

    // 📍 Салбарууд
    branches,

    // 📜 Байгууллагын дүрэм (сунгалт, алданги)
    //    configured:false → chatbot батлан хэлэхгүй
    policies,

    // 📊 Хэмжээ, төлөв
    stats: stats ? {
      customers: stats.totalCustomers,
      loans: stats.totalLoans,
      activeLoans: stats.activeLoans,
      overdueLoans: stats.overdueLoans,
      overdueRate,
      pendingApplications: stats.newApplications
    } : null,

    classifications: classes,

    // ⚙️ Энэ API ямар үйлдэл дэмждэг вэ — chatbot цэсээ үүнд тааруулна
    capabilities: {
      customerSearch: true,
      loanDetails: true,
      documents: true,        // гэрээ, эргэн төлөлтийн хуваарь PDF
      extensions: true,
      closures: true,
      applications: true,
      idempotency: true,      // давхар бүртгэлээс хамгаалагдсан
      paginatedLoanLists: true
    },

    // ⚠️ Хоосон биш — АЛДААТАЙ гэдгийг хэрэглэгч тал мэдэх ёстой.
    //    chatbot degraded=true үед хуучин мэдээллээ хадгална
    //    (шинэ "хоосон" профайлаар өөрийгөө дарж бичихгүй).
    degraded: degraded.length > 0,
    degradedSections: degraded,

    generatedAt: new Date().toISOString(),
    cacheTtlMs: CACHE_TTL_MS
  };
}

async function getProfile(force) {
  const now = Date.now();
  if (!force && cache && now - cachedAt < CACHE_TTL_MS) return cache;
  const built = await build();
  // Эвдэрсэн (дутуу) профайлыг кэшлэхгүй — дараагийн хүсэлт дахин үүсгэнэ.
  // Кэшлэвэл DB-ийн 1 секундын доголдол 5 минутын худал мэдээлэл болно.
  if (!built.degraded) {
    cache = built;
    cachedAt = now;
  }
  return built;
}

function invalidate() { cache = null; cachedAt = 0; }

module.exports = { getProfile, invalidate, build };

// ═══════════════════════════════════════════════════════════════
// 📜 POLICY STORE — байгууллагын дүрэм журмын сан
// ═══════════════════════════════════════════════════════════════
//
// ЗОРИЛГО:
//   Зээлийн байгууллага бүр өөрийн журамтай. Тэдгээрийг ЭНД
//   бүртгэснээр chatbot автоматаар тухайн байгууллагын дүрмээр
//   ярьж эхэлнэ — код засах шаардлагагүй.
//
// ЭХ СУРВАЛЖ (эрэмбээр):
//   1. `loan_policies` хүснэгт  ← байгууллага өөрөө удирдана
//   2. .env хувьсагч            ← хурдан тохируулга
//   3. Байхгүй                  ← chatbot "тодруулна" гэж хариулна
//
// 💡 ХАМГИЙН ЧУХАЛ:
//    Дүрмээ бүртгээгүй бол chatbot тэр талаар ТОО ХЭЛЭХГҮЙ.
//    Энэ нь алдаа биш — байхгүй дүрэм зохиохоос шалгуулах нь дээр.
// ═══════════════════════════════════════════════════════════════

const { pool } = require('../database/db');

let tableReady = false;

// Байгууллага бүртгэж болох дүрмүүд.
// Түлхүүр нь chatbot-ийн knowledge/policy.js доторхтой ЯГ ТААРНА.
const KNOWN_KEYS = [
  // Төлбөр
  { key: 'payment.accounts', type: 'json', label: 'Төлбөрийн данснууд',
    example: '[{"bank":"Хаан банк","account":"5012345678"}]' },
  { key: 'payment.methods', type: 'json', label: 'Төлбөрийн аргууд' },

  // Хүү
  { key: 'interest.monthlyRate', type: 'number', label: 'Сарын хүү (0.025 = 2.5%)' },
  { key: 'interest.loyaltyDiscounts', type: 'json', label: 'Үнэнч харилцагчийн хөнгөлөлт' },

  // Алданги
  { key: 'penalty.graceDays', type: 'number', label: 'Алданги эхлэхээс өмнөх хоног' },
  { key: 'penalty.dailyRate', type: 'number', label: 'Өдрийн алданги (0.005 = 0.5%)' },
  { key: 'penalty.tiers', type: 'json', label: 'Алдангийн шатлал' },

  // Сунгалт
  { key: 'extension.allowedWhenOverdue', type: 'boolean', label: 'Хэтэрсэн зээлийг сунгадаг эсэх' },
  { key: 'extension.maxOverdueDays', type: 'number', label: 'Сунгах боломжит хэтрэлтийн дээд хоног' },
  { key: 'extension.maxMonths', type: 'number', label: 'Сунгах дээд хугацаа (сар)' },
  { key: 'extension.serviceFee', type: 'number', label: 'Сунгалтын хураамж' },

  // Эрт хаалт
  { key: 'earlyPayoff.penaltyFree', type: 'boolean', label: 'Эрт хаахад торгуульгүй эсэх' },

  // Нас, орлого
  { key: 'age.min', type: 'number', label: 'Хамгийн бага нас' },
  { key: 'age.max', type: 'number', label: 'Хамгийн их нас' },
  { key: 'income.minimum', type: 'number', label: 'Хамгийн бага сарын орлого' },
  { key: 'income.dtiRatio', type: 'number', label: 'Төлбөр/орлогын дээд харьцаа' },

  // Барьцаа, батлан даагч
  { key: 'collateral.threshold', type: 'number', label: 'Барьцаа шаардах босго дүн' },
  { key: 'collateral.accepted', type: 'json', label: 'Хүлээн авах барьцаа' },
  { key: 'coBorrower.ageMin', type: 'number', label: 'Батлан даагчийн доод нас' },
  { key: 'coBorrower.ageMax', type: 'number', label: 'Батлан даагчийн дээд нас' },
  { key: 'coBorrower.minIncome', type: 'number', label: 'Батлан даагчийн доод орлого' },

  // Тусгай
  { key: 'student.maxAmount', type: 'number', label: 'Оюутны зээлийн дээд дүн' },
  { key: 'documents.required', type: 'json', label: 'Шаардагдах бичиг баримт' },
  { key: 'products.housingOffered', type: 'boolean', label: 'Орон сууцны зээл олгодог эсэх' },
  { key: 'processing.days', type: 'string', label: 'Шийдвэрлэх хугацаа' },
  { key: 'legal.actionAfterDays', type: 'number', label: 'Хуулийн шатанд шилжүүлэх хэтрэлтийн хоног' },
  { key: 'legal.warningDeadlineDays', type: 'number', label: 'Шийдвэрлэх эцсийн хугацаа (хоног)' },
  { key: 'legal.note', type: 'string', label: 'Хуулийн мэдэгдлийн нэмэлт тайлбар' },
  { key: 'tax.ebarimtOffered', type: 'boolean', label: 'И-баримт (НӨАТ) олгодог эсэх' },
  { key: 'tax.ebarimtNote', type: 'string', label: 'И-баримтын тайлбар (хэрхэн авах)' },
  { key: 'credit.badHistoryWaitMonths', type: 'number', label: 'Муу түүхийн дараа хүлээх сар' }
];

const KEY_INDEX = new Map(KNOWN_KEYS.map(k => [k.key, k]));

async function ensureTable() {
  if (tableReady) return;
  await pool.query(
    'CREATE TABLE IF NOT EXISTS loan_policies (' +
    '  policy_key  VARCHAR(80) PRIMARY KEY,' +
    '  value       TEXT,' +
    '  value_type  VARCHAR(20) DEFAULT \'string\',' +
    '  note        TEXT,' +
    '  updated_at  TIMESTAMP DEFAULT NOW(),' +
    '  updated_by  VARCHAR(80)' +
    ')'
  );
  tableReady = true;
}

// Хадгалсан текстийг зөв төрөл рүү хөрвүүлнэ
function parseValue(raw, type) {
  if (raw === null || raw === undefined || raw === '') return null;
  try {
    if (type === 'number') {
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    }
    if (type === 'boolean') return raw === 'true' || raw === '1';
    if (type === 'json') return JSON.parse(raw);
    return String(raw);
  } catch (e) {
    console.error('⚠️ Бодлогын утга уншиж чадсангүй:', raw, e.message);
    return null;
  }
}

// ── .env-ээс уншиж болох түлхүүрүүд ──────────────────────────
// Хүснэгтэд бичихээс өмнө хурдан туршихад тохиромжтой
const ENV_MAP = {
  'extension.allowedWhenOverdue': 'EXTENSION_ALLOWED_WHEN_OVERDUE',
  'extension.maxOverdueDays': 'EXTENSION_MAX_OVERDUE_DAYS',
  'extension.maxMonths': 'EXTENSION_MAX_MONTHS',
  'extension.serviceFee': 'EXTENSION_SERVICE_FEE',
  'penalty.dailyRate': 'PENALTY_DAILY_RATE',
  'penalty.graceDays': 'PENALTY_GRACE_DAYS',
  'earlyPayoff.penaltyFree': 'EARLY_PAYOFF_PENALTY_FREE',
  'age.min': 'AGE_MIN',
  'age.max': 'AGE_MAX',
  'income.minimum': 'INCOME_MINIMUM',
  'income.dtiRatio': 'INCOME_DTI_RATIO',
  'collateral.threshold': 'COLLATERAL_THRESHOLD',
  'student.maxAmount': 'STUDENT_MAX_AMOUNT',
  'products.housingOffered': 'HOUSING_LOAN_OFFERED',
  'processing.days': 'PROCESSING_DAYS',
  'credit.badHistoryWaitMonths': 'BAD_CREDIT_WAIT_MONTHS',
  'coBorrower.minIncome': 'COBORROWER_MIN_INCOME'
};

function fromEnv() {
  const out = {};
  for (const [key, envKey] of Object.entries(ENV_MAP)) {
    const raw = process.env[envKey];
    if (raw === undefined || raw === '') continue;
    const def = KEY_INDEX.get(key);
    const val = parseValue(raw, def ? def.type : 'string');
    if (val !== null) out[key] = val;
  }
  // Данс: "Хаан банк:5012345678; Голомт банк:1234567890"
  if (process.env.PAYMENT_ACCOUNTS) {
    const list = process.env.PAYMENT_ACCOUNTS.split(';').map(pair => {
      const [bank, account] = pair.split(':').map(x => (x || '').trim());
      return bank && account ? { bank, account } : null;
    }).filter(Boolean);
    if (list.length) out['payment.accounts'] = list;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// ХҮСНЭГТЭЭС УНШИХ (байгууллагын өөрийн бүртгэл)
// ═══════════════════════════════════════════════════════════════
async function fromTable() {
  await ensureTable();
  const r = await pool.query('SELECT policy_key, value, value_type FROM loan_policies');
  const out = {};
  for (const row of r.rows) {
    const def = KEY_INDEX.get(row.policy_key);
    const type = row.value_type || (def ? def.type : 'string');
    const val = parseValue(row.value, type);
    if (val !== null) out[row.policy_key] = val;
  }
  return out;
}

// ═══════════════════════════════════════════════════════════════
// БҮГДИЙГ НЭГТГЭХ — хүснэгт нь .env-ээс давуу
// ═══════════════════════════════════════════════════════════════
async function getAll() {
  let table = {};
  try {
    table = await fromTable();
  } catch (err) {
    console.error('⚠️ loan_policies уншиж чадсангүй:', err.message);
  }
  const env = fromEnv();

  // Хүснэгтийн утга .env-ээс давуу (байгууллага өөрөө бүртгэсэн)
  const merged = { ...env, ...table };

  return {
    values: merged,
    sources: {
      table: Object.keys(table),
      env: Object.keys(env).filter(k => !(k in table))
    },
    configured: Object.keys(merged).length,
    available: KNOWN_KEYS.length
  };
}

// ═══════════════════════════════════════════════════════════════
// БИЧИХ (админ)
// ═══════════════════════════════════════════════════════════════
async function set(key, value, updatedBy, note) {
  await ensureTable();
  const def = KEY_INDEX.get(key);
  if (!def) {
    const err = new Error('Мэдэгдэхгүй бодлогын түлхүүр: ' + key);
    err.code = 'UNKNOWN_KEY';
    throw err;
  }
  // ⚠️ ТӨРЛИЙН ШАЛГАЛТ. Өмнө нь 'number' түлхүүрт "abc" бичихэд
  //    200 OK буцаад, уншихад null болж ЧИМЭЭГҮЙ алга болдог байв —
  //    админ дүрмээ тохирууллаа гэж бодсоор байтал chatbot мэдэхгүй
  //    хэвээр. Одоо буруу утгыг ХАДГАЛАХААС ӨМНӨ татгалзана.
  let stored;
  if (def.type === 'number') {
    const n = Number(value);
    if (!Number.isFinite(n)) {
      const err = new Error("'" + key + "' тоон утга шаардана, ирсэн: " + JSON.stringify(value));
      err.code = 'BAD_VALUE';
      throw err;
    }
    stored = String(n);
  } else if (def.type === 'boolean') {
    if (typeof value === 'boolean' || value === 'true' || value === 'false') {
      stored = String(value);
    } else {
      const err = new Error("'" + key + "' true/false утга шаардана, ирсэн: " + JSON.stringify(value));
      err.code = 'BAD_VALUE';
      throw err;
    }
  } else if (def.type === 'json') {
    try {
      stored = typeof value === 'string'
        ? JSON.stringify(JSON.parse(value))
        : JSON.stringify(value);
      if (stored === undefined) throw new Error('undefined');
    } catch (e) {
      const err = new Error("'" + key + "' хүчинтэй JSON шаардана");
      err.code = 'BAD_VALUE';
      throw err;
    }
  } else {
    stored = String(value);
  }
  await pool.query(
    'INSERT INTO loan_policies (policy_key, value, value_type, note, updated_at, updated_by)' +
    ' VALUES ($1, $2, $3, $4, NOW(), $5)' +
    ' ON CONFLICT (policy_key) DO UPDATE SET value = $2, value_type = $3,' +
    ' note = $4, updated_at = NOW(), updated_by = $5',
    [key, stored, def.type, note || null, updatedBy || 'admin']
  );
  return { key, value, type: def.type };
}

async function remove(key) {
  await ensureTable();
  const r = await pool.query('DELETE FROM loan_policies WHERE policy_key = $1', [key]);
  // ⚠️ Байхгүй түлхүүр устгахад өмнө нь removed:true буцдаг байв —
  //    админ юу ч болоогүйг мэдэхгүй үлддэг. Одоо үнэнийг хэлнэ.
  return { key, removed: r.rowCount > 0, existed: r.rowCount > 0 };
}

// Ямар түлхүүр бүртгэж болох, аль нь бүртгэгдсэн вэ
async function catalog() {
  const all = await getAll();
  return KNOWN_KEYS.map(k => ({
    ...k,
    value: all.values[k.key] !== undefined ? all.values[k.key] : null,
    configured: all.values[k.key] !== undefined,
    source: all.sources.table.includes(k.key) ? 'table'
          : all.sources.env.includes(k.key) ? 'env' : 'none',
    env: ENV_MAP[k.key] || null
  }));
}

module.exports = { getAll, set, remove, catalog, ensureTable, KNOWN_KEYS };

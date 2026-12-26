if (!process.env.PORTABLE_DATA_DIR) require('dotenv').config();
const express = require('express');
const cors = require('cors');
const { authenticate, requireScope } = require('./routes/auth');
const customersRouter = require('./routes/customers');
const loansRouter = require('./routes/loans');
const transactionsRouter = require('./routes/transactions');
const db = require('./database/db');
const idempotency = require('./services/idempotency');
const organization = require('./services/organization');
const policyStore = require('./services/policyStore');

const app = express();
const PORT = process.env.PORT || 4000;

app.use(cors());
app.use(express.json());

// ── Лог хийх middleware ────────────────────────────
app.use((req, res, next) => {
  const time = new Date().toLocaleTimeString('mn-MN');
  console.log(`[${time}] ${req.method} ${req.path}`);
  next();
});

// ── Public routes (token хэрэггүй) ─────────────────
app.get('/', (req, res) => {
  res.json({
    name: 'LoanCorp API',
    version: '2.0.0',
    status: 'running',
    documentation: 'GET /api/docs'
  });
});

// ── Эрүүл мэндийн шалгалт ──────────────────────────
// Chatbot энэ хаягаар "систем амьд уу" гэдгийг ХУРДАН шалгана.
// `/` нь зөвхөн процесс ажиллаж байгааг харуулдаг бол энэ нь
// DB хүртэл амьд эсэхийг шалгана — chatbot хэрэглэгчид "систем
// завгүй байна" гэж үнэн зөв хэлэхэд шаардлагатай.
app.get('/health', async (req, res) => {
  const started = Date.now();
  try {
    await db.pool.query('SELECT 1');
    res.json({
      status: 'ok',
      database: 'connected',
      latency_ms: Date.now() - started,
      time: new Date().toISOString()
    });
  } catch (err) {
    res.status(503).json({
      status: 'degraded',
      database: 'unavailable',
      error: err.message,
      time: new Date().toISOString()
    });
  }
});

app.get('/api/docs', (req, res) => {
  res.json({
    name: 'LoanCorp API Documentation',
    version: '2.0.0',
    authentication: 'Bearer API key (партнер тус бүрд тусдаа key)',
    endpoints: {
      'GET /health': 'Систем + DB амьд эсэх (token хэрэггүй)',
      'GET /api/organization': '🆕 Байгууллагын паспорт — бодит бүтээгдэхүүн, хүү, данс (chatbot өөрийгөө тохируулна)',
      'GET /api/customers/search?q=PHONE_OR_REGISTER': 'Хэрэглэгч хайх',
      'GET /api/customers/list': 'Бүх харилцагч (шүүлттэй)',
      'GET /api/customers/stats': 'Харилцагчдын статистик',
      'GET /api/customers/:customerId': 'Нэг харилцагчийн дэлгэрэнгүй',
      'PATCH /api/customers/:customerId': 'Харилцагчийн мэдээлэл засах',
      'GET /api/loans/customer/:customerId': 'Тухайн хэрэглэгчийн зээлүүд',
      'GET /api/loans/active?page=&limit=': 'Бүх идэвхтэй зээл, хуудаслагдсан',
      'GET /api/loans/overdue?page=&limit=': 'Бүх хугацаа хэтэрсэн зээл, хуудаслагдсан',
      'GET /api/loans/:loanNumber': 'Тодорхой зээлийн мэдээлэл',
      'POST /api/transactions/extension': 'Зээл сунгах (Idempotency-Key дэмжинэ)',
      'POST /api/transactions/closure': 'Зээл хаах (Idempotency-Key дэмжинэ)',
      'POST /api/transactions/application': 'Шинэ зээлийн хүсэлт (Idempotency-Key дэмжинэ)',
      'GET /api/stats': 'Системийн статистик',
      'GET /api/partners': 'Бүх партнерын жагсаалт',
      'GET /api/partners/:id/logs': 'Партнерын хүсэлтийн түүх',
      'PATCH /api/partners/:id/status': 'Партнер идэвхжүүлэх/хаах'
    }
  });
});

// ── Protected routes (API key шаардана) ────────────
app.use('/api/customers', authenticate, customersRouter);
app.use('/api/loans', authenticate, loansRouter);
app.use('/api/transactions', authenticate, transactionsRouter);

// ═══════════════════════════════════════════════════
// 🏛️ БАЙГУУЛЛАГЫН ПАСПОРТ (chatbot өөрийгөө тохируулна)
// ═══════════════════════════════════════════════════
// Chatbot асахдаа энэ хаягаар хандаж, тухайн байгууллагын
// БОДИТ бүтээгдэхүүн, хүү, хязгаар, данс, салбарыг татаж аваад
// өөрийн мэдлэгийн санг шинэчилнэ.
//
// Ингэснээр нэг chatbot-ыг ямар ч зээлийн байгууллагад залгахад
// тэр байгууллагын тоо баримтаар ярьж эхэлнэ — хатуу кодлохгүй.
//
// GET /api/organization         — кэшлэсэн (5 минут)
// GET /api/organization?fresh=1 — шинээр тооцно
app.get('/api/organization', authenticate, async (req, res) => {
  try {
    const profile = await organization.getProfile(req.query.fresh === '1');
    res.json({ success: true, ...profile });
  } catch (err) {
    console.error('❌ Organization profile алдаа:', err);
    res.status(500).json({ error: 'Байгууллагын мэдээлэл гаргахад алдаа гарлаа' });
  }
});

// ═══════════════════════════════════════════════════
// 📜 БАЙГУУЛЛАГЫН ДҮРЭМ ЖУРАМ (chatbot үүгээр ярина)
// ═══════════════════════════════════════════════════
// Байгууллага өөрийн журмаа энд бүртгэнэ. Chatbot тэр дороо
// тухайн журмаар хариулж эхэлнэ — код засах шаардлагагүй.

// Бүртгэж болох бүх дүрэм + одоогийн утга
app.get('/api/policies', authenticate, requireScope('admin'), async (req, res) => {
  try {
    res.json({ success: true, policies: await policyStore.catalog() });
  } catch (err) {
    console.error('❌ Policy catalog алдаа:', err.message);
    res.status(500).json({ error: 'Бодлого уншихад алдаа гарлаа' });
  }
});

// Дүрэм бүртгэх / шинэчлэх
app.put('/api/policies/:key', authenticate, requireScope('admin'), async (req, res) => {
  try {
    const { value, note } = req.body || {};
    if (value === undefined) {
      return res.status(400).json({ error: 'value шаардлагатай' });
    }
    const result = await policyStore.set(req.params.key, value, req.partner?.partner_id, note);
    organization.invalidate();   // chatbot дараагийн sync-д шинэ утгыг авна
    res.json({ success: true, ...result });
  } catch (err) {
    if (err.code === 'UNKNOWN_KEY' || err.code === 'BAD_VALUE') {
      return res.status(400).json({ error: err.message });
    }
    console.error('❌ Policy set алдаа:', err.message);
    res.status(500).json({ error: 'Хадгалахад алдаа гарлаа' });
  }
});

// Дүрэм устгах (→ chatbot дахин "тодруулна" гэж хариулна)
app.delete('/api/policies/:key', authenticate, requireScope('admin'), async (req, res) => {
  try {
    const r = await policyStore.remove(req.params.key);
    organization.invalidate();
    // ⚠️ Байхгүй түлхүүрт removed:true хэлдэг байсныг засав — 404 буцаана
    if (!r.removed) {
      return res.status(404).json({ error: 'Ийм түлхүүр бүртгэлгүй байна', key: req.params.key });
    }
    res.json({ success: true, key: req.params.key, removed: true });
  } catch (err) {
    console.error('❌ Policy remove алдаа:', err.message);
    res.status(500).json({ error: 'Устгахад алдаа гарлаа' });
  }
});

// ── Статистик ──────────────────────────────────────
app.get('/api/stats', authenticate, async (req, res) => {
  try {
    const stats = await db.getStats();
    res.json({ success: true, stats });
  } catch (err) {
    console.error('❌ Stats алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// ═══════════════════════════════════════════════════
// 🤝 ПАРТНЕР УДИРДЛАГЫН ENDPOINT-УУД
// ═══════════════════════════════════════════════════

// Бүх партнерын жагсаалт (admin зориулалттай)
app.get('/api/partners', authenticate, requireScope('admin'), async (req, res) => {
  try {
    const partners = await db.getAllPartners();
    res.json({ success: true, count: partners.length, partners });
  } catch (err) {
    console.error('❌ Partners алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// Тодорхой партнерын хүсэлтийн түүх (audit log)
app.get('/api/partners/:partnerId/logs', authenticate, requireScope('admin'), async (req, res) => {
  try {
    const logs = await db.getPartnerLogs(req.params.partnerId, 50);
    res.json({ success: true, partner_id: req.params.partnerId, logs });
  } catch (err) {
    console.error('❌ Partner logs алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// Партнерыг идэвхгүй/идэвхтэй болгох
app.patch('/api/partners/:partnerId/status', authenticate, requireScope('admin'), async (req, res) => {
  try {
    const { is_active } = req.body;
    if (typeof is_active !== 'boolean') {
      return res.status(400).json({ error: 'is_active (true/false) шаардлагатай' });
    }
    await db.setPartnerActive(req.params.partnerId, is_active);
    res.json({
      success: true,
      partner_id: req.params.partnerId,
      is_active,
      message: is_active ? 'Партнер идэвхжлээ' : 'Партнер хаагдлаа'
    });
  } catch (err) {
    console.error('❌ Partner status алдаа:', err);
    res.status(500).json({ error: 'Серверийн алдаа' });
  }
});

// ── Алдаа барих ────────────────────────────────────
app.use((err, req, res, next) => {
  console.error('❌ Алдаа:', err.message);
  res.status(500).json({ error: 'Серверийн алдаа' });
});

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Route олдсонгүй', path: req.path });
});

// exclusive: true — Windows дээр өөр процесс портыг эзэлсэн байхад
// чимээгүй "амжилттай" bind болдог алдаанаас сэргийлнэ (SO_EXCLUSIVEADDRUSE)
const host = process.env.PORTABLE_DATA_DIR ? '127.0.0.1' : undefined;
const server = require('node:http').createServer(app);
function listen() {
  server.listen({ port: PORT, host, exclusive: true });
}
if (db.pool.ready) {
  db.pool.ready.then(listen).catch(error => {
    console.error('Portable database:', error.message);
    process.exit(1);
  });
} else {
  listen();
}
server.once('listening', async () => {
  console.log('\n╔═══════════════════════════════════════════╗');
  console.log('║      🏦 LoanCorp API Server v2.0          ║');
  console.log('╠═══════════════════════════════════════════╣');
  console.log(`║  📡 Port: ${PORT}`);
  console.log(`║  🤝 Партнер API key систем идэвхтэй`);
  console.log(`║  📋 Docs: http://${host || 'localhost'}:${PORT}/api/docs`);
  console.log(`║  ❤️  Health: http://${host || 'localhost'}:${PORT}/health`);
  console.log('╚═══════════════════════════════════════════╝\n');

  // 🔁 Давхар бүртгэлээс хамгаалах хүснэгтийг бэлдэнэ
  try {
    await idempotency.ensureTable();
    console.log('✅ idempotency_keys хүснэгт бэлэн');
  } catch (err) {
    console.error('⚠️ idempotency_keys хүснэгт үүсгэж чадсангүй:', err.message);
  }

  // Хуучирсан түлхүүрүүдийг цагт нэг удаа цэвэрлэнэ
  idempotency.cleanup();
  const cleanupTimer = setInterval(() => idempotency.cleanup(), 60 * 60 * 1000);
  if (cleanupTimer.unref) cleanupTimer.unref();
  if (process.env.PORTABLE_DATA_DIR) process.send?.('ready');
});

// Порт эзлэгдсэн үед тодорхой алдаа хэвлээд гарна
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(`\n❌ Порт ${PORT} өөр процесс эзэлж байна!`);
    console.error(`   Шалгах:   netstat -ano | findstr :${PORT}`);
    console.error(`   Унтраах:  taskkill /PID <дугаар> /F\n`);
  } else {
    console.error('❌ Сервер асаахад алдаа:', err.message);
  }
  process.exit(1);
});

if (process.env.PORTABLE_DATA_DIR) {
  process.once('disconnect', () => {
    server.close(async () => {
      await db.pool.end();
      process.exit(0);
    });
  });
}

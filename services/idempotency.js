// ═══════════════════════════════════════════════════════════════
// 🔁 IDEMPOTENCY — давхар бүртгэлээс хамгаалах
// ═══════════════════════════════════════════════════════════════
//
// АСУУДАЛ:
//   Chatbot сунгалтын хүсэлт илгээв → сервер DB-д бичив → хариу
//   буцаж явах замдаа сүлжээ тасарлаа. Chatbot "амжилтгүй" гэж
//   ойлгоод ДАХИН илгээнэ → нэг хэрэглэгчид ХОЁР сунгалт бүртгэгдэнэ.
//
//   Энэ нь санхүүгийн систем дэх сонгодог алдаа. Дахин оролдлого
//   (retry) нэмэх тусам эрсдэл нь өснө.
//
// ШИЙДЭЛ:
//   Chatbot хүсэлт бүрдээ давтагдашгүй `Idempotency-Key` толгой
//   илгээнэ. Сервер тэр түлхүүрийг санаж, ижил түлхүүртэй хоёр дахь
//   хүсэлтэд ШИНЭЭР бичихгүй — хадгалсан хариултаа буцаана.
//
//   Ингэснээр chatbot аюулгүйгээр дахин оролдож чадна.
//
// ⚠️ Толгой байхгүй бол хуучин зан үйл хэвээр (нийцтэй байдал).
// ═══════════════════════════════════════════════════════════════

const { pool } = require('../database/db');

const KEY_TTL_HOURS = 24;
let tableReady = false;

async function ensureTable() {
  if (tableReady) return;
  await pool.query(
    'CREATE TABLE IF NOT EXISTS idempotency_keys (' +
    '  key         VARCHAR(120) PRIMARY KEY,' +
    '  endpoint    VARCHAR(60) NOT NULL,' +
    '  status_code INTEGER,' +
    '  response    JSONB,' +
    '  created_at  TIMESTAMP DEFAULT NOW()' +
    ')'
  );
  await pool.query(
    'CREATE INDEX IF NOT EXISTS idx_idem_created ON idempotency_keys(created_at)'
  );
  tableReady = true;
}

// Хуучирсан түлхүүрүүдийг цэвэрлэх (хүснэгт хязгааргүй өсөхөөс сэргийлнэ)
async function cleanup() {
  try {
    await ensureTable();
    const r = await pool.query(
      'DELETE FROM idempotency_keys WHERE created_at < NOW() - INTERVAL \'' +
      KEY_TTL_HOURS + ' hours\''
    );
    if (r.rowCount > 0) {
      console.log('🧹 Хуучирсан idempotency түлхүүр устгав:', r.rowCount);
    }
  } catch (err) {
    console.error('⚠️ Idempotency цэвэрлэгээ алдаа:', err.message);
  }
}

// ═══════════════════════════════════════════════════════════════
// Middleware үүсгэгч
// ═══════════════════════════════════════════════════════════════
// Хэрэглээ:  router.post('/extension', idempotent('extension'), handler)
//
function idempotent(endpoint) {
  return async function (req, res, next) {
    const rawKey = req.headers['idempotency-key'];

    // Түлхүүргүй бол хуучин зан үйлээр үргэлжилнэ
    if (!rawKey || typeof rawKey !== 'string') return next();
    if (rawKey.length > 80) {
      return res.status(400).json({ error: 'Idempotency-Key хэт урт (max 80)' });
    }

    // ⚠️ ПАРТНЕР ТУС БҮРИЙН ОРОН ЗАЙ. Өмнө нь түлхүүр ГЛОБАЛ байсан тул
    //    Б партнер А-гийн түлхүүртэй ижил түлхүүр илгээвэл А-гийн
    //    ХАДГАЛСАН ХАРИУЛТЫГ авдаг байв — өгөгдөл алдагдах цоорхой.
    //    Одоо түлхүүрийг партнерын ID-аар угтварлана.
    const key = String(req.partner?.partner_id || 'anon') + ':' + rawKey;

    try {
      await ensureTable();

      // Түлхүүрийг ЭХЛЭЭД шалгаж бүртгэнэ (atomic).
      // Хэрэв аль хэдийн байвал rowCount = 0 болно.
      const claim = await pool.query(
        'INSERT INTO idempotency_keys (key, endpoint) VALUES ($1, $2)' +
        ' ON CONFLICT (key) DO NOTHING RETURNING key',
        [key, endpoint]
      );

      if (claim.rowCount === 0) {
        // Түлхүүр аль хэдийн ашиглагдсан — хадгалсан хариултыг буцаана
        const prev = await pool.query(
          'SELECT endpoint, status_code, response FROM idempotency_keys WHERE key = $1',
          [key]
        );
        const row = prev.rows[0];

        if (row && row.endpoint !== endpoint) {
          return res.status(409).json({
            error: 'Idempotency-Key өөр endpoint дээр ашиглагдсан байна',
            used_on: row.endpoint
          });
        }
        if (row && row.response) {
          // Давхардсан хүсэлт — ШИНЭЭР бичихгүй, хуучин хариултыг өгнө
          console.log('🔁 Давхардсан хүсэлт (' + endpoint + '), хадгалсан хариулт буцаав');
          res.setHeader('Idempotent-Replay', 'true');
          return res.status(row.status_code || 200).json(row.response);
        }
        // Хариулт хараахан бэлэн болоогүй — өмнөх хүсэлт боловсрогдож байна
        return res.status(409).json({
          error: 'Ижил түлхүүртэй хүсэлт боловсрогдож байна',
          message: 'Хэдэн секундын дараа дахин оролдоно уу',
          retry_after_ms: 2000
        });
      }

      // Шинэ түлхүүр — хариултыг барьж аваад хадгална
      const originalJson = res.json.bind(res);
      res.json = function (body) {
        const statusCode = res.statusCode || 200;
        // Амжилттай хариултыг л санана (алдааг дахин оролдох боломжтой
        // байлгахын тулд түлхүүрийг чөлөөлнө)
        if (statusCode >= 200 && statusCode < 300) {
          pool.query(
            'UPDATE idempotency_keys SET status_code = $1, response = $2 WHERE key = $3',
            [statusCode, JSON.stringify(body), key]
          ).catch(err => console.error('⚠️ Idempotency хадгалах алдаа:', err.message));
        } else {
          pool.query('DELETE FROM idempotency_keys WHERE key = $1', [key])
            .catch(() => {});
        }
        return originalJson(body);
      };

      next();
    } catch (err) {
      // ⚠️ ӨМНӨ НЬ АЛДААГ АЛГАСДАГ (fail-open) БАЙВ. Гэтэл idempotency
      //    хамгийн их хэрэг болдог мөч нь яг DB доголдсон үе — chatbot
      //    тэр үед retry хийдэг. Fail-open үед давхар сунгалт үүсдэг.
      //    Одоо САНХҮҮГИЙН бичилтэд 503 буцаана — chatbot түр азнаад
      //    ИЖИЛ түлхүүрээр дахин оролдоно, давхардал гарахгүй.
      console.error('⚠️ Idempotency шалгаж чадсангүй:', err.message);
      return res.status(503).json({
        error: 'Түр зуурын алдаа',
        message: 'Давхардлын хамгаалалт шалгагдсангүй. Ижил Idempotency-Key-ээр дахин оролдоно уу.',
        retry_after_ms: 2000
      });
    }
  };
}

module.exports = { idempotent, cleanup, ensureTable };

# 🏛️ LoanCorp API — Зээлийн газрын систем симуляц

> Зээлийн байгууллагын дотоод системийг симуляц хийсэн RESTful API сервер

---

## 🎯 Зорилго

Энэхүү API нь **зээлийн газрын дотоод системийн загвар** бөгөөд `chatbotAI` системээс **Bearer token-оор** холбогдож, бодит цагийн зээлийн мэдээллийг авах боломжийг олгоно.

## ✨ Боломжууд

- 🔐 **Bearer token authentication**
- 👥 Харилцагчийн мэдээлэл удирдах
- 💰 Зээлийн данс удирдах
- 🏦 Олон банкны данс таних (Хаан банк, Голомт банк)
- ⏰ Хугацаа хэтрэлт автомат тооцоо
- 📊 Хэрэглэгчийн ангилал (A/B/C/D/E)

## 🛠️ Технологи

- **Backend:** Node.js + Express
- **Database:** PostgreSQL (production) / SQLite (development)
- **Authentication:** Bearer Token
- **Port:** 4000

## 🚀 Суулгах

```bash
npm install
npm start
```

`.env` файл үүсгэж дараах утгуудыг оруулна:

```env
PORT=4000
API_TOKEN=your_secret_token_here
DATABASE_URL=postgresql://user:password@localhost:5432/loancorp
```

## 🔗 API Endpoints

> ⚠️ Доорх жагсаалт нь **бодит route-уудтай тааруулж** шинэчлэгдсэн (2026-08).
> Урьд нь баримт бичиг код дээрх замуудтай тохирдоггүй байсан.

**Нээлттэй (token шаардахгүй):**

| Method | Endpoint | Тайлбар |
|---|---|---|
| `GET` | `/` | Сервер ажиллаж байгаа эсэх |
| `GET` | `/health` | 🆕 Сервер **+ DB** амьд эсэх |
| `GET` | `/api/docs` | Endpoint-уудын жагсаалт |

**Харилцагч, зээл (Bearer token шаардана):**

| Method | Endpoint | Тайлбар |
|---|---|---|
| `GET` | `/api/customers/search?q=` | Утас эсвэл регистрээр хайх |
| `GET` | `/api/customers/list` | Бүх харилцагч (шүүлт, хуудаслалт) |
| `GET` | `/api/customers/stats` | Ангиллын задаргаа |
| `GET` | `/api/customers/:customerId` | Нэг харилцагчийн дэлгэрэнгүй |
| `PATCH` | `/api/customers/:customerId` | Мэдээлэл засах |
| `GET` | `/api/loans/customer/:customerId` | Харилцагчийн зээлүүд |
| `GET` | `/api/loans/active?page=&limit=` | Идэвхтэй зээлүүд (хуудаслагдсан) |
| `GET` | `/api/loans/overdue?page=&limit=` | Хугацаа хэтэрсэн зээлүүд |
| `GET` | `/api/loans/:loanNumber` | Зээлийн дэлгэрэнгүй + төлбөрийн түүх |
| `GET` | `/api/loans/:loanNumber/documents` | Баримтын жагсаалт |
| `GET` | `/api/loans/:loanNumber/documents/:type` | PDF татах (`contract` / `schedule`) |

**Транзакц:**

| Method | Endpoint | Эрх | Тайлбар |
|---|---|---|---|
| `POST` | `/api/transactions/extension` | `write` | Сунгалтын хүсэлт |
| `POST` | `/api/transactions/closure` | `write` | Хаах хүсэлт |
| `POST` | `/api/transactions/application` | `write` | Шинэ зээлийн хүсэлт |
| `GET` | `/api/transactions/pending/all` | `read` | Хүлээгдэж буй бүгд |
| `GET` | `/api/transactions/:type?status=&since=` | `read` | Төрлөөр шүүх |
| `PATCH` | `/api/transactions/:type/:id/approve` | **`approve`** | Нягтлан баталгаажуулах |
| `GET` | `/api/partners` | **`admin`** | Партнерын жагсаалт |

---

## 📜 Байгууллагын дүрэм тохируулах (ЧУХАЛ)

`GET /api/organization` нь chatbot-д тухайн байгууллагын дүрмийг дамжуулна.
**Зээлийн байгууллага бүр өөр журамтай** тул эдгээрийг `.env`-д тохируулна:

```env
# ── Зээл сунгах журам ──
EXTENSION_ALLOWED_WHEN_OVERDUE=true   # хугацаа хэтэрсэн зээлийг сунгадаг уу
EXTENSION_MAX_OVERDUE_DAYS=15         # хэдэн хоног хүртэл сунгах вэ
EXTENSION_MAX_MONTHS=6
EXTENSION_MONTHLY_RATE=0.02
EXTENSION_SERVICE_FEE=5000

# ── Алдангийн журам ──
PENALTY_DAILY_RATE=0.005              # өдрийн алданги
PENALTY_GRACE_DAYS=0                  # алданги эхлэхээс өмнөх хоног
```

### ⚠️ Яагаад энэ чухал вэ?

Тохируулаагүй бол API `configured: false` гэж буцаана. Тэр үед chatbot
**"сунгах боломжгүй" гэж БАТЛАН хэлэхгүй**, оронд нь:

> "Сунгах боломжтой эсэхийг гэрээний тань нөхцөлөөр шалгана."

**Яагаад ингэх ёстой вэ:** нэг байгууллага 30 хоног хүртэл сунгадаг бол
нөгөө нь огт сунгадаггүй. Мэдэхгүй байж "боломжгүй" гэж хэлбэл
**сунгах эрхтэй хүнийг буруу мэдээллээр буцааж**, зээл нь улам хүндэрнэ.

### 🥇 Эрэмбэ (аль нь давуу вэ)

| Эрэмбэ | Эх сурвалж | Тайлбар |
|---|---|---|
| 1 | `loans.extension_eligible` | Тухайн зээлийн бодит төлөв — бүхнээс давуу |
| 2 | `/api/organization` → `policies` | Байгууллагын журам (энэ `.env`) |
| 3 | chatbot-ийн `.env` | Оператор гараар тохируулсан |
| — | Юу ч байхгүй | **`unknown`** → батлан хэлэхгүй, шалгана |

`policies.extension.observed` талбар нь бодит практикийг харуулна
(хэдэн сунгалт баталгаажсан, хамгийн их хэдэн хоног хэтэрсэн үед).
Энэ нь **журмыг орлохгүй**, зөвхөн админд лавлагаа болно.

---

## 🔁 Idempotency — давхар бүртгэлээс хамгаалах

POST хийдэг гурван endpoint нь `Idempotency-Key` толгойг дэмжинэ:

```http
POST /api/transactions/extension
Authorization: Bearer <token>
Idempotency-Key: ext-1756483200-a3f9c1
Content-Type: application/json

{ "loan_number": "LN-2024-0001", "extension_months": 3, "fee": 65000 }
```

**Яагаад хэрэгтэй вэ?**
Chatbot хүсэлт илгээв → сервер DB-д бичив → хариу буцах замдаа сүлжээ тасарлаа.
Chatbot "амжилтгүй" гэж үзээд дахин илгээвэл **нэг хэрэглэгчид хоёр сунгалт**
бүртгэгдэнэ. Санхүүгийн систем дэх сонгодог алдаа.

**Зан үйл:**
- Ижил түлхүүртэй 2 дахь хүсэлт → **шинээр бичихгүй**, хадгалсан хариултаа буцаана
  (`Idempotent-Replay: true` толгойтой)
- Өмнөх хүсэлт хараахан дуусаагүй бол → `409` + `retry_after_ms`
- Ижил түлхүүрийг өөр endpoint дээр ашиглавал → `409`
- Түлхүүр **байхгүй** бол → хуучин зан үйл хэвээр (нийцтэй)
- Түлхүүрүүд 24 цагийн дараа автоматаар цэвэрлэгдэнэ

`chatbotAI/services/loancorpClient.js` энэ толгойг **автоматаар** илгээдэг тул
chatbot талд нэмэлт тохиргоо шаардлагагүй.

## 📞 Хөгжүүлэгч

** Алтангэрэл **

** Холбогдох дугаар : 88045712 **


📧 giko.rito88@gmail.com  
🐙 [GitHub: Rito1207](https://github.com/Rito1207)

---

## 📜 Лиценз

© 2026 All rights reserved. Хувийн төсөл.

## 🔌 Холболт

Энэ API нь [Chatbot-AI](https://github.com/Rito1207/Chatbot-AI) системтэй холбогдоно:

```
Facebook Page / Instagram
        │
        ▼
   chatbotAI  ──Bearer token──►  loanCorpAPI  ──►  Байгууллагын өгөгдлийн сан
```

### 🏢 ОЛОН БАЙГУУЛЛАГА

chatbotAI нэг сервер дээр олон зээлийн байгууллагыг үйлчилдэг. Байгууллага бүр
**өөрийн loanCorpAPI суулгацтай** байна:

```
Альфа Зээл    →  https://alpha-loancorp.mn      (өөрийн DB, өөрийн дүрэм)
Бета Санхүү   →  https://beta-loancorp.mn       (өөрийн DB, өөрийн дүрэм)
```

chatbotAI тухайн байгууллагын хуудсанд ирсэн мессежийг **зөвхөн тэр байгууллагын**
loanCorpAPI руу чиглүүлнэ. Байгууллага бүрд тусдаа circuit breaker байх тул
**нэг компанийн сервер унтарахад бусад нь хэвийн ажиллана**.

Байгууллагын хаягийг chatbotAI-д бүртгэх:

```bash
curl -X PATCH https://chatbot-домэйн/api/tenants/alpha-loan   -H "x-admin-key: $ADMIN_KEY"   -H "Content-Type: application/json"   -d '{"loancorpUrl":"https://alpha-loancorp.mn","loancorpToken":"..."}'
```

Токен өгөгдлийн санд **AES-256-GCM-ээр шифрлэгдэн** хадгалагдана.

> ⚠️ Байгууллагын дүрэм журам (`/api/policies`) нь тухайн байгууллагын
> loanCorpAPI-аас ирнэ. Тиймээс **Альфагийн харилцагчид Альфагийн дүрмээр,
> Бетагийн харилцагчид Бетагийн дүрмээр** хариу очно.
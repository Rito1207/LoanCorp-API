# 🔐 Аюулгүй байдлын шинэчлэл — 2026-07

## Юу өөрчлөгдсөн (LoanCorp API)

1. **`approve` endpoint тусгай эрхтэй боллоо.**
   `PATCH /api/transactions/:type/:id/approve` нь зээлийн бодит
   due_date/статус өөрчилдөг санхүүгийн үйлдэл тул одоо `approve`
   scope шаарддаг. Chatbot-ийн key (`read,write`) pending үүсгэж
   чадна, гэхдээ баталгаажуулж ЧАДАХГҮЙ — key задарсан ч зээл
   сунгаж/хааж чадахгүй гэсэн үг.

2. **Партнер удирдлагын endpoint-ууд `admin` scope шаарддаг боллоо.**
   Өмнө нь ЯМАР Ч партнерын key (жишээ нь PC-MALL) `/api/partners`-аар
   бүх партнерыг харж, бусад партнерыг ХААХ боломжтой байсан.
   Одоо зөвхөн `admin` scope-той key эдгээрийг хийнэ.

3. **Legacy API_TOKEN харьцуулалт timing-safe боллоо.**

4. **PG pool тохиргоо** — `PG_POOL_MAX` env-ээр удирдана (default 10).

## ⚠️ ХИЙХ ЁСТОЙ АЛХАМ (нэг удаа)

Нягтлан approve хийхийн тулд `approve` scope-той key хэрэгтэй боллоо
(хуучин API_TOKEN-оор approve хийж байсан бол одоо ажиллахгүй):

```bash
# Нягтлангийн key (approve эрхтэй):
node register-partner.js accountant "Нягтлан бодогч" nyagtlan@corp.mn 60 read,write,approve

# Админ key (партнер удирдах эрхтэй):
node register-partner.js sysadmin "Систем админ" admin@corp.mn 60 read,write,approve,admin
```

Гарсан key-г нэг л удаа харуулна — аюулгүй хадгалаарай.

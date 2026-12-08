# RCSA

Эрсдэл ба хяналтын өөрийн үнэлгээний систем (Risk and Control Self-Assessment).

## Юу хийдэг вэ

Группийн дотоод аудит жил бүр эрсдэлийн үнэлгээний цикл үүсгээд охин компаниуд руу илгээдэг. Компани
бүрийн эрсдэлийн менежер өөрийн эрсдэлийн бүртгэлийг бөглөөд илгээнэ. Аудитор бүх компанийн явцыг
нэг дор хянаж, нэгтгэлийг харна.

Хоёр үүрэг (role) байна:

- **Группийн аудитор** (`group_auditor`): цикл үүсгэх, компани болон баганаа сонгох, нийтлэх, хаах;
  бүх компанийн бүртгэлийг харах; аргачлал, лавлагааг засах. Эрсдэлийн мөр өөрөө бичихгүй.
- **Эрсдэлийн менежер** (`risk_manager`): зөвхөн өөрийн компанийн бүртгэлийг харна; эрсдэл нэмж,
  магадлал × нөлөөллөөр (1–5) үнэлж, одоогийн хяналт, төлөвлөсөн арга хэмжээг бичээд илгээнэ.

Үндсэн урсгал:

1. Аудитор «Шинэ хуваарь» дарж ноорог цикл үүсгэнэ (дараа оны 9-р сарын 1 – 10-р сарын 31). Мэдээлэл,
   компаниуд, баганыг нэг хуудсанд тохируулаад «Хадгалах», дараа нь «Нийтлэх».
2. Нийтэлсний дараа багана, аргачлалын хувилбар, компанийн жагсаалт түгжигдэнэ; зөвхөн хугацаа,
   тэмдэглэл өөрчлөгдөнө.
3. Менежер бүртгэлээ бөглөж илгээнэ. Илгээхэд шаардлагатай баганууд бөглөгдсөн, TOP эрсдэлийн тоо
   хүрэлцэхүйц эсэхийг шалгана; L-ээс дээш зэрэглэлтэй эрсдэлд арга хэмжээ, хариуцагч, хугацаа заавал.
   Илгээсэн бүртгэл зөвхөн унших горимтой.
4. Аудитор циклийг хаахад бүх бүртгэл зөвхөн унших горимд шилжиж, архивт хадгалагдана.

Эрсдэлийн түвшин = магадлал × нөлөөлөл; зэрэглэлийг server матрицаас тооцоолно. Интерфэйс Монгол
хэлтэй.

## Бүтэц

```
browser → Caddy :8080 ─ /api/* → backend/  (FastAPI + asyncpg, uvicorn :8000) → PostgreSQL :5432
                      └ /*     → frontend/ (Next.js, :3000)
```

- `backend/`: FastAPI + asyncpg. Бүх дүрэм, эрхийн шалгалт энд. Database-тэй зөвхөн backend
  харьцана. Migration нь `backend/migrations/` дахь энгийн SQL файлууд.
- `frontend/`: Next.js 16 (App Router) + React 19 + Tailwind 4.
- Caddy: цорын ганц нэвтрэх цэг. Browser зөвхөн Caddy-тэй ярьдаг тул API нь same-origin
  (`fetch("/api/...")`, cookie auth, CORS шаардлагагүй).

## Суулгах, ажиллуулах

Зөвхөн Docker (Compose 2.22+) хэрэгтэй. Бүх service, тест, хэрэгсэл container дотор ажиллана; host
дээр Python, Node суулгах шаардлагагүй.

```bash
cp .env.example .env                    # JWT_SECRET, SEED_PASSWORD-оо тохируулна (дээд тал нь 72 byte)
docker compose up -d --build            # db, backend, frontend, caddy
```

`JWT_SECRET` үүсгэх: `openssl rand -base64 48`. Backend нь `change-me` placeholder болон 32-оос богино
тэмдэгттэй түлхүүрийг хүлээж авахгүй, асахгүй.

Асахдаа backend шинэ migration-уудыг ажиллуулж, seed өгөгдлийг (давтан ажиллуулахад аюулгүй)
оруулна.

### Шалгах

| Юу                     | Хаана                                                                  |
| ---------------------- | ---------------------------------------------------------------------- |
| Апп                    | http://localhost:8080                                                  |
| Health check           | http://localhost:8080/api/health → `{"ok":true,"db":true}`            |
| API docs (Swagger)     | http://localhost:8080/api/docs                                         |
| Container-ийн төлөв    | `docker compose ps` (бүгд `healthy` байх ёстой)                        |
| Log                    | `docker compose logs -f backend` (эсвэл `frontend`, `caddy`, `db`)     |
| Database               | `docker compose exec db psql -U rcsa`                                  |

Зөвхөн Caddy port нээдэг; database-ийн port host руу гарахгүй.

### Нэвтрэх

Seed хэрэглэгчээр, `.env` дахь `SEED_PASSWORD` нууц үгээр нэвтэрнэ:

- Аудиторууд: `auditor1@max.test` … `auditor5@max.test`
- Эрсдэлийн менежерүүд: `rm.<компанийн код>@max.test` (жишээ нь `rm.max_impex@max.test`)

Нэвтрэх хуудас түр зуурынх: цаашид энэ апп үндсэн Next апп дотор суулгагдаж, session болон JWT-г
(role, компани) тэр апп дамжуулна.

## Командууд

| Команд                                                    | Үүрэг                                                                                    |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| `docker compose up -d --build` / `docker compose down`    | Stack-ийг build хийж асаах / зогсоох (өгөгдөл `rcsa_pgdata` volume-д хадгалагдана)        |
| `docker compose watch`                                    | Хөгжүүлэлт: backend код sync хийгдэж restart болно; frontend, lockfile өөрчлөгдвөл rebuild |
| `docker compose logs -f backend`                          | Service-ийн log дагах                                                                    |
| `docker compose run --rm backend-test`                    | pytest: дүрмийн unit тест + dev DB дээрх API тест (2099 оны өгөгдлөө өөрсдөө устгана)     |
| `docker compose run --rm backend-test ruff check .`       | Lint (мөн `ruff format --check .`)                                                       |
| `docker compose run --rm frontend-test`                   | Caddy-гаар дамжсан Playwright e2e; алдаа `frontend/test-results/`-д хадгалагдана          |
| `docker compose run --rm frontend-test npm run lint`      | ESLint (мөн `npm run typecheck`, `npm run format:check`)                                 |

- `*-test` service-ууд (`test` profile) одоогийн кодоос `--build`-ээр дахин build хийгдэнэ.
  Шаардлагатай service-үүдийг (db, backend, caddy) Compose өөрөө асаана.
- Schema өөрчлөх: дараагийн дугаартай `backend/migrations/NNN_name.sql` нэмнэ; backend restart
  хийхэд автоматаар ажиллана.
- Зөвхөн хөгжүүлэлтийн орчинд бүгдийг шинээр эхлүүлэх: `docker compose down -v`, дараа нь дахин `up`.
  **`-v` нь database-ийн бүх өгөгдлийг устгана.**

## Орчны хувьсагчид (environment)

`docker-compose.yml` нь repo-ийн root дахь `.env`-ийг уншина; database болон service-үүдийн URL-ийг
өөрөө тохируулдаг.

| Хувьсагч        | Хэрэглэгч     | Утга                                                                                  |
| --------------- | ------------- | ------------------------------------------------------------------------------------- |
| `JWT_SECRET`    | backend, e2e  | Session гарын үсгийн түлхүүр, санамсаргүй, 32+ тэмдэгт                                |
| `SEED_PASSWORD` | seed, тест    | Seed хэрэглэгч бүрийн нууц үг (зөвхөн хэрэглэгч анх үүсэхэд тохируулагдана)           |
| `HTTP_PORT`     | caddy         | Аппын host port (анхдагч `8080`)                                                      |
| `PUBLIC_ORIGIN` | backend       | Production: яг нийтийн origin; өөр Origin-оос ирсэн бичих хүсэлт 403 авна             |
| `COOKIE_SECURE` | backend       | HTTPS-тэй production: `1` бол session cookie-г Secure болгоно                         |

Нэвтрэлт амжилтгүй болох хязгаарлалт (нэг email-д 15 минутад 10 оролдлого) process бүрийн санах
ойд хадгалагдана: backend-ийг нэг instance-аар ажиллуулна.

## Анхаарах зүйлс

- `appendix/` нь компаниудын бодит эрсдэлийн өгөгдөл агуулдаг, git-д ордоггүй: хэзээ ч commit,
  нийтлэхгүй.
- Ажил `add-feature-*` / `fix-*` branch дээр хийгдэж, pull request-ээр `main` руу merge хийгдэнэ.
- Тестүүд 2099 онд цикл үүсгээд дараа нь устгадаг.
- Next.js 16 нь `frontend/src/proxy.ts`-ийг (нэр нь өөрчлөгдсөн middleware) зөвхөн session cookie-гүй
  хэрэглэгчийг `/login` руу шилжүүлэхэд ашиглана; хүсэлт бүрийн эрхийг backend шалгадаг.

## Хувь нэмэр оруулагчид

- [scharkuwitz](https://github.com/scharkuwitz)
- [Claude](https://claude.com/claude-code) (Anthropic), Claude Code-оор дамжуулан

## Лиценз

[GNU General Public License v3.0](LICENSE).

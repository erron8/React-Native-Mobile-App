# Folio V2

Folio adalah aplikasi mobile koleksi inspirasi visual, publikasi fotografi, dan simulasi Creator Studio. Proyek ini berkembang dari prototipe UTS Aplikasi Berbasis Platform (V1) menjadi aplikasi React Native + Expo SDK 58 yang terhubung penuh ke REST API Express.js dan database relasional MySQL 8.

## Fitur utama V2

- **Autentikasi & Guest Browsing**: Tamu dapat menjelajahi Home, Search, Pin Detail, viewer layar penuh, dan profil kreator publik tanpa dipaksa login. Saat tamu menekan aksi member (Save, Like, Download, Add, Notifications), aplikasi menyimpan tujuan aksi, mengarahkan ke Login/Register, dan melanjutkan aksi otomatis setelah berhasil masuk.
- **Home Feed & Kategori**: Masonry 2 kolom dengan `@shopify/flash-list`, filter kategori dinamis, cursor pagination, pull-to-refresh, prefetching terikat (maks 2 request paralel untuk thumbnail di depan, otomatis batal saat pindah tab/filter/akun), dan pemulihan posisi scroll.
- **Pin Detail & Fullscreen Photo Viewer**: Preview rasio tetap `5:8` dengan progressive loading (thumbnail ter-cache → medium 1080px WebP), ketuk foto untuk membuka viewer layar penuh (`contain`, uncropped) beresolusi 2048px WebP, Like optimistik dengan rollback, Save ke banyak board dengan Undo, Share native + Copy LAN link (`/p/:id`), Download ke galeri memakai Expo SDK 58 `File`/`Paths`/`Asset` API (jika diizinkan kreator), Hide, Report, serta dua kelompok rekomendasi terpisah (`More to explore` dan `More to discover`).
- **Boards & Koleksi**: CRUD board publik/privat, pencarian board di server dengan cursor pagination penuh, transaksi atomik saat membuat board sambil menyimpan pin pertama, tab `Boards`, `Saved` (terdeduplikasi), dan `Created` di Profile.
- **Publishing & Media Pipeline**: Unggah foto dari galeri dengan konversi on-device otomatis (HEIC/HEIF → JPEG lewat `expo-image-manipulator`), `Idempotency-Key` anti-duplikat, validasi format/ukuran (`<= 10 MiB`, `<= 40 MP`), auto-orientasi EXIF, strip metadata, dan generasi 5 varian WebP (`tiny 32px`, `small 200px`, `thumb 560px`, `medium 1080px`, `display 2048px`) + 1 turunan JPEG download pra-generasi (`Cache-Control: private, no-store`). URL media memakai revisi (`?v=<rev>`) sehingga `immutable` hanya aktif untuk URL ber-revisi tetap sementara alias tanpa revisi selalu revalidasi (`no-cache, must-revalidate` + `ETag`).
- **Notifications**: Inbox aktivitas tervirtualisasi (`FlashList` + cursor pagination) khusus penerima (`like`, `save`, `creator_milestone`) terkelompok `Today` / `Yesterday` / `Earlier`, badge unread di tab bar, mark-as-read, dan mark-all-read tanpa pernah membocorkan nama board privat.
- **Creator Studio (Simulasi Akademik)**: Pendaftaran eksplisit, pelacakan qualified view 3 detik penuh berdasarkan pengukuran area foto terlihat `>= 50%` pada viewport aktif dengan token bertanda tangan HMAC (1 view per viewer/pin/hari zona `Asia/Makassar`), akuntansi transaksi milestone Rp10.000 per 1.000 qualified views per post secara terpisah, daftar post & riwayat reward tervirtualisasi dengan cursor pagination, dan dashboard periode (`7d`/`30d`/`All`). *Tidak ada transaksi uang nyata atau penarikan dana.*

## Arsitektur & struktur direktori

```text
.
├── src/
│   ├── app/                  # Expo Router (5 Bottom Tabs + Stack screens)
│   ├── components/           # PinCard, BoardCard, BoardPickerSheet, FullscreenPhotoModal, StatePanel
│   ├── constants/            # Token desain Folio & helper format IDR
│   ├── context/              # AuthContext (Expo SecureStore + isolasi cache per akun)
│   ├── services/             # REST API client (fetch + AbortSignal + Bearer token)
│   └── utils/                # Konversi gambar on-device, pengukuran viewport, bounded prefetch
├── backend/
│   ├── database/             # Provisioning SQL, 7 migrasi MySQL 8, seed & media backfill (--dry-run)
│   ├── scripts/              # Benchmark performa gambar (benchmarkImages.js)
│   ├── src/                  # Express /api/v1, /media/:id/:variant, /p/:id, services & middleware
│   ├── tests/                # Suite tes integrasi node:test + Supertest (MySQL nyata)
│   └── openapi.yaml          # Kontrak OpenAPI 3.1
└── assets/                   # Aset lokal asli + varian WebP terkompresi untuk Search topics
```

## Prasyarat

- Node.js 22.13+ (diuji pada Node v22.20.0)
- MySQL 8.0+ lokal (standalone MySQL direkomendasikan)
- Expo Go untuk SDK 58 di iPhone fisik dan/atau Android Emulator pada jaringan Wi-Fi yang sama

## Setup lokal

### 1. Siapkan MySQL 8

Buat schema `folio_v2`, `folio_v2_test`, dan `folio_v2_demo` beserta akun terbatas `folio_app` (DML) dan `folio_migrate` (DDL+DML) menggunakan template [backend/database/provision.sql](backend/database/provision.sql) setelah mengganti placeholder password.

### 2. Konfigurasi environment

Salin template environment (jangan pernah commit file `.env` yang berisi kredensial):

```sh
cp backend/.env.example backend/.env
cp .env.example .env.local
```

Isi `DB_PASSWORD`, `DB_MIGRATE_PASSWORD`, `VIEW_SIGNING_SECRET` (acak 32-byte hex), dan ganti `MAC_LAN_IP` dengan IP Wi-Fi Mac Anda (misalnya cek dengan `ipconfig getifaddr en0`) agar iPhone fisik dan Android emulator dapat mengakses API, gambar, dan tautan share `/p/:id` di jaringan lokal yang sama.

### 3. Install, migrasi, seed, dan jalankan backend

```sh
npm ci
npm --prefix backend ci
npm --prefix backend run db:migrate
npm --prefix backend run db:seed
npm --prefix backend run dev
```

Verifikasi kesehatan server dan database:

```sh
curl http://127.0.0.1:3000/api/v1/health
# {"status":"ok","database":"connected"}
```

Untuk migrasi foto lama ke 5 varian WebP + turunan download JPEG (mendukung mode `--dry-run` tanpa mengubah DB/disk):

```sh
node backend/database/migrateMediaVariants.js --dry-run
npm --prefix backend run media:backfill
```

### 4. Jalankan aplikasi Expo

```sh
npx expo start --lan
```

Pindai QR dengan Expo Go untuk SDK 58 di iPhone (Wi-Fi yang sama), atau tekan `a` untuk emulator Android.

### 5. Akun demo & demonstrasi Creator Program (999 → 1.000)

Seed standar menyediakan 3 akun demo dengan password `FolioDemo123!`:

- **Creator A**: `aya@folio.test` (`@aya`)
- **Collector B**: `rio@folio.test` (`@rio`)
- **Curator C**: `sara@folio.test` (`@sara`)

Untuk demo milestone Creator Studio yang terisolasi pada schema `folio_v2_demo` (siapkan `backend/.env.demo` dengan `DB_NAME=folio_v2_demo` dan `ALLOW_CREATOR_DEMO_SEED=true`):

```sh
ENV_FILE=.env.demo npm --prefix backend run db:migrate
ENV_FILE=.env.demo npm --prefix backend run db:seed:creator
ENV_FILE=.env.demo npm --prefix backend run dev
```

Alur demo 2 akun:
1. Login sebagai `aya@folio.test` → buka **Profile → Creator Studio** dan tunjukkan post *Morning Horizon Study* berada di **999 / 1.000 qualified views** (`Rp0` simulated).
2. Login sebagai `rio@folio.test` → buka *Morning Horizon Study* dan tahan layar tetap fokus selama **3 detik penuh**.
3. Kembali ke akun `aya@folio.test` dan refresh **Creator Studio** + **Notifications** → terlihat tepat **1 milestone grant (`Rp10.000` simulated)** dan 1 notifikasi milestone. Mengulangi view dari `rio` pada hari WITA yang sama tidak menambah grant kedua.

### 6. Pengujian otomatis & benchmark gambar

```sh
npm --prefix backend test
node --test src/utils/__tests__/auditUtils.test.mjs
NODE_ENV=test node backend/scripts/benchmarkImages.js
```

## Aset dan referensi

Folio memakai ikon Lucide serta font DM Sans dan DM Serif Display. [Lucide](https://lucide.dev/) · [DM Fonts](https://github.com/googlefonts/dm-fonts)

Foto yang dikreditkan ke fotografer Unsplash menggunakan lisensi standar Unsplash dan dikecualikan dari kelayakan reward Creator Program. [Unsplash License](https://unsplash.com/license)

**Home**

- Grey Hour — [Cat Han](https://unsplash.com/photos/black-and-gray-round-container-on-brown-wooden-table-URi_yR9qtgs)
- Realistic Art — [Elias Vieren](https://unsplash.com/photos/modern-abstract-metal-sculpture-with-curved-intertwined-forms-FQvkNfLQeNU)
- Elegant Vase — [Mary Skrynnikova](https://unsplash.com/photos/a-white-vase-sitting-on-top-of-a-table-uluH5a0sRdw)
- Shapes — [Lea L](https://unsplash.com/photos/geometric-shapes-on-light-surface-q--99IzY8Lw)

**Search**

- Night Photography — [Natalie Chaney](https://unsplash.com/photos/starry-night-over-zion-mountains-zhUzdTgtRP8)
- Studio Objects — [Rabie Madaci](https://unsplash.com/photos/home-decor-lot-skx1Rn6LW9I)
- Everyday Style — [Heather Ford](https://unsplash.com/photos/pair-of-brown-leather-flats-and-white-ceramic-mug-Tw9iB8TGRGI)
- Midnight Drive — [Davyd Markovskyi](https://unsplash.com/photos/person-in-gray-long-sleeve-shirt-driving-car-vbE-_5S7wBw)
- City From Above — [Lerone Pieters](https://unsplash.com/photos/aerial-view-of-a-brightly-lit-city-at-dusk-VHXs4-7AuJI)

**Profile**

- Cover — [Cedric Letsch](https://unsplash.com/photos/los-angeles-skyline-with-palm-trees-UZVlSjrIJ3o)
- Board 1 — [Gilley Aguilar](https://unsplash.com/photos/a-basketball-rests-on-a-blue-court-V4m-ZPTz5hs) · [Marius Kriz](https://unsplash.com/photos/basketball-hoop-on-a-court-at-sunset-JBsK9rJEccA)
- Board 2 — [Matt Aylward](https://unsplash.com/photos/golfer-swinging-club-on-green-course-Nmh-pEBRt2Y) · [Welcome](https://unsplash.com/photos/lawnmower-on-golf-course-green-08Ipbe8GpWw)
- Board 3 — [Kinshuk Bose](https://unsplash.com/photos/selective-focus-photography-of-lying-short-coated-black-and-tan-dog-pkgznCMKDXo) · [Lukáš Vaňátko](https://unsplash.com/photos/a-close-up-of-a-dog-with-its-mouth-open-kvwkpNwwc74)
- Board 4 — [Casey Lee](https://unsplash.com/photos/salmon-fillet-with-salsa-and-red-wine-awj7sRviVXo) · [Victoria Shes](https://unsplash.com/photos/grilled-meat-and-vegetable-on-the-table-UC0HZdUitWY)

### Referensi desain

Inspirasi utama Folio adalah aplikasi mobile Pinterest, terutama tampilan feed pin dan pengelompokan pin ke dalam board. [Pinterest di Google Play](https://play.google.com/store/apps/details?id=com.pinterest)

Referensi UI/UX mobile dari X

- [@WasimShips](https://x.com/WasimShips/status/2120851846214684747)
- [@uiuxbyvicko](https://x.com/uiuxbyvicko/status/2123302753749614908/photo/1)
- [@uiuxjosh](https://x.com/uiuxjosh/status/2122599398714589601)
- [@HenrykMatthew](https://x.com/HenrykMatthew/status/1923095249523539977)

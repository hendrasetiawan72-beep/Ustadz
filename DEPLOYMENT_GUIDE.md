# Panduan Deployment ke Cloudflare (Workers)

Aplikasi ini dideploy sebagai **Cloudflare Worker + Static Assets** (nama Worker: `ustadz`).
Konfigurasi ada di `wrangler.jsonc`. Ada dua jalur, pilih salah satu.

---

## Jalur A — Otomatis setiap `git push` (disarankan)

Sekali setup di dashboard, setelah itu cukup push ke GitHub.

1. Dashboard Cloudflare → **Workers & Pages** → **ustadz** → **Settings** → **Build**.
2. Isi:
   - **Build command**: `npm run build`
   - **Deploy command**: `npx wrangler deploy`
   - **Root directory**: `/`
3. **Settings → Build → Variables and secrets**, tambahkan (opsional, jika memakai Supabase):
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
4. Push ke branch produksi. Build jalan otomatis, hasilnya online di `https://ustadz.<akun>.workers.dev`.

> Penting: variabel `VITE_*` harus ditaruh di **Build variables**, bukan Runtime variables,
> karena nilainya ditanam ke dalam file JS saat `vite build`. Setelah mengubahnya, jalankan ulang build.

---

## Jalur B — Satu perintah dari terminal / Codespace

```bash
npm install
cp .env.example .env.local     # isi VITE_SUPABASE_* (opsional)
npm run cf:login               # sekali saja, buka browser untuk login
npm run deploy                 # build + deploy
```

Di lingkungan tanpa browser (Codespace, CI), ganti `cf:login` dengan token:

```bash
export CLOUDFLARE_API_TOKEN="token-dari-dash.cloudflare.com/profile/api-tokens"
export CLOUDFLARE_ACCOUNT_ID="id-akun"
npm run deploy
```

Template token: **Edit Cloudflare Workers**.

### Perintah lain

| Perintah | Fungsi |
| --- | --- |
| `npm run deploy:dry` | Build + cek konfigurasi tanpa mengunggah |
| `npm run preview:cf` | Jalankan hasil build di emulator Workers lokal |
| `npm run cf:whoami` | Cek akun yang sedang login |
| `npm run cf:logs` | Lihat log langsung dari Worker |

---

## Checklist agar build selalu cepat & stabil

- **Commit file lockfile** (`bun.lock` atau `package-lock.json`). Sebelumnya lockfile di-ignore sehingga
  cache dependensi Cloudflare tidak jalan dan versi paket bisa berubah antar build.
  Buat dengan `bun install` (atau `npm install`), lalu `git add bun.lock && git commit`.
- `wrangler` sudah menjadi devDependency, jadi tidak diunduh ulang setiap deploy.
- Nama Worker di `wrangler.jsonc` (`ustadz`) harus sama dengan nama di dashboard.
- Rute SPA (refresh di halaman mana pun) ditangani `not_found_handling: single-page-application`.
- Header cache & keamanan ada di `public/_headers`.

## Deployment ke Vercel (opsional)

`vercel.json` tetap tersedia: Build `npm run build`, Output `dist`, dan tambahkan env `VITE_SUPABASE_*` bila perlu.

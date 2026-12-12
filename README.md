# Toko online (GitHub + Cloudflare, gratis)

Isi: etalase pelanggan, keranjang, voucher, pesan lewat WhatsApp, admin (produk, stok, transaksi, voucher, pengaturan).
Stok berkurang otomatis saat pesanan masuk. Pesanan yang belum dibayar 24 jam dibatalkan otomatis dan stok kembali.

## Langkah 1. Taruh di GitHub
1. Buat akun di github.com, lalu klik New repository. Nama bebas (misal `toko`), pilih Private, klik Create.
2. Klik "uploading an existing file", seret SEMUA isi folder ini (folder `public`, folder `functions`, dan file lain). Pastikan struktur folder tetap, lalu Commit.

## Langkah 2. Pasang di Cloudflare Pages
1. Buka dash.cloudflare.com, daftar atau masuk. Menu Workers & Pages, Create, tab Pages, Connect to Git.
2. Pilih repo tadi. Isian build:
   - Framework preset: None
   - Build command: kosongkan
   - Build output directory: `public`
3. Klik Save and Deploy.

## Langkah 3. Database (D1)
1. Di Cloudflare: Storage & Databases, D1, Create database. Nama bebas (misal `toko-db`).
2. Buka proyek Pages Anda, Settings, Bindings (atau Functions), Add, D1 database.
   - Variable name: `DB` (huruf besar, harus persis)
   - Pilih database tadi. Simpan untuk Production dan Preview.
3. Tabel dibuat otomatis saat halaman pertama dibuka. Tidak perlu SQL.

## Langkah 4. Kata sandi admin
Settings, Variables and Secrets, Add:
- `ADMIN_PASSWORD` = kata sandi admin pilihan Anda (tipe Secret, minimal 10 karakter, jangan dipakai di tempat lain)
- `SESSION_SECRET` = teks acak panjang (opsional, lebih aman)

Lalu buka Deployments dan klik Retry deployment (atau commit kecil) supaya pengaturan terbaca.

## Langkah 5. Domain sendiri
Proyek Pages, Custom domains, Set up a custom domain, isi domain Anda.
- Kalau DNS domain sudah di Cloudflare: otomatis.
- Kalau belum: pindahkan nameserver domain ke Cloudflare (gratis), atau untuk subdomain (misal toko.domain.com) buat record CNAME ke `namaproyek.pages.dev`.
HTTPS aktif otomatis.

## Langkah 6. Mulai pakai
1. Buka domain Anda lalu pilih "Saya Admin" (atau langsung `domainanda.com/#admin`). Masuk dengan ADMIN_PASSWORD.
2. Tab Pengaturan: isi nama toko, nomor WhatsApp (format 08xxx atau 628xxx), detail pembayaran dan gambar QRIS. Klik Simpan pengaturan.
3. Tab Produk: hapus produk "Contoh", tambah produk Anda. Kolom Stok kosong = tanpa batas (cocok untuk produk digital).
4. Tab Voucher: buat kode diskon. Voucher contoh PROMO10 nonaktif.
5. Antrean Aktif: pesanan dari web masuk otomatis (Menunggu bayar). Tekan Tandai lunas setelah pembayaran diterima, lalu Proses dan Selesai. Batal mengembalikan stok. Halaman menyegarkan diri tiap 20 detik.
6. Riwayat Pesanan: semua transaksi, catat transaksi manual, unduh CSV. Laporan Keuangan: pendapatan, grafik, produk terlaris.
7. Varian produk (ukuran, suhu, durasi, dan lain-lain): di Manajemen Produk, bagian Varian. Satu pilihan per baris, tambahan harga ditulis di belakang, misalnya `Large +4000`.

## Catatan
- Batas gratis Cloudflare: 100.000 permintaan fungsi per hari, D1 5 GB. Cukup untuk toko kecil. Foto produk juga lewat fungsi, jadi pakai foto ukuran kecil (otomatis dikecilkan).
- Pembayaran tetap manual (QRIS, e-wallet, transfer). Pelanggan diarahkan ke WhatsApp admin.
- Percobaan login salah dibatasi (6 kali per 15 menit), pesanan dibatasi 8 per 10 menit per pengunjung.
- Ganti kata sandi: ubah ADMIN_PASSWORD lalu deploy ulang.

## Jika Cloudflare mengarahkan ke Workers (bukan Pages)
Paket ini juga jalan sebagai Worker. Sudah ada `wrangler.jsonc` dan `worker.js`.
1. Buka D1, klik database `toko-db`, salin Database ID.
2. Di GitHub, edit `wrangler.jsonc`, ganti `GANTI_DENGAN_ID_DATABASE` dengan ID itu, commit.
3. Workers & Pages, Create application, From Git repository, pilih repo. Build command kosong, deploy command `npx wrangler deploy`.
4. Setelah deploy, buka proyek, Settings, Variables and Secrets, tambahkan `ADMIN_PASSWORD` (Secret), lalu deploy ulang.
5. Domain: Settings, Domains & Routes, Add, Custom domain.

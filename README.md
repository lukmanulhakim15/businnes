# Amanda Makeup & Attire — Final Project 2027

Web app Next.js untuk mengelola layanan dan keuangan dalam **satu Google Spreadsheet**:
- Sheet `Data Penyewaan Kebaya 2027` — 18 kolom asli, header baris 1.
- Sheet `Data Booking MUA 2027` — 16 kolom asli, judul baris 1, baris 2 kosong, header baris 3.
- Sheet `Pengeluaran makeup dan Attire` — 10 kolom untuk pencatatan pengeluaran usaha (`ID Kas`: `KS001`, dst., termasuk kolom `Judul`).

Struktur dan nama kolom dipertahankan sesuai dua CSV yang diberikan. Data transaksi lama dikosongkan saat fungsi `setupDatabase()` dijalankan.

## Fitur
- Login admin berbasis environment variable dan cookie HTTP-only.
- Dashboard gabungan dua layanan + ringkasan arus kas & saldo bersih usaha otomatis.
- CRUD penyewaan kebaya dan booking MUA.
- Pencatatan pengeluaran usaha (`KS001`, dst.) dengan filter bulan dan pencarian.
- Perhitungan **Uang Masuk**, **Uang Keluar**, dan **Saldo Bersih Usaha** otomatis (pemasukan otomatis dari pembayaran Kebaya/MUA yang sudah diterima dikurangi pengeluaran usaha).
- ID otomatis `SW001`, `BM001`, `KS001` dan seterusnya.
- Perhitungan sisa pembayaran saat menyimpan.
- Pencarian transaksi.
- Sinkronisasi baca/tulis melalui Google Apps Script.
- Layout responsif desktop dan HP.

## A. Siapkan Google Spreadsheet
1. Buat satu Google Spreadsheet baru untuk database tahun 2027.
2. Buka **Extensions → Apps Script** dari spreadsheet tersebut.
3. Salin isi `google-apps-script/Code.gs` ke editor Apps Script.
4. Simpan project.
5. Buka **Project Settings → Script Properties → Add script property**:
   - Property: `API_TOKEN`
   - Value: buat token acak panjang, misalnya minimal 40 karakter. Jangan gunakan contoh publik.
6. Pilih fungsi `setupDatabase` lalu klik **Run** dan berikan izin akses.
   - Fungsi ini membuat/menyiapkan kedua sheet dan mengosongkan isi lama.
   - Pastikan spreadsheet yang dibuka memang spreadsheet database 2027 yang benar.
7. Deploy → **New deployment** → pilih **Web app**:
   - Execute as: **Me**
   - Who has access: **Anyone**
8. Klik Deploy, izinkan akses, lalu salin URL Web App yang berakhiran `/exec`.

> Catatan: deployment “Anyone” diperlukan agar server Next.js dapat memanggil endpoint Apps Script. Akses data tetap diperiksa dengan token rahasia `API_TOKEN`. Jangan membagikan token atau URL konfigurasi kepada publik.

## B. Jalankan website di komputer
1. Install Node.js versi LTS.
2. Ekstrak project.
3. Buka terminal pada folder project.
4. Jalankan:
   ```bash
   npm install
   ```
5. Salin `.env.example` menjadi `.env.local`.
6. Isi nilai:
   - `GAS_URL`: URL deployment Apps Script `/exec`.
   - `GAS_API_TOKEN`: sama persis dengan Script Property `API_TOKEN`.
   - `ADMIN_USERNAME`: username admin.
   - `ADMIN_PASSWORD`: password admin yang kuat.
   - `SESSION_SECRET`: rahasia acak panjang minimal 32 karakter.
7. Jalankan:
   ```bash
   npm run dev
   ```
8. Buka `http://localhost:3000`.

## C. Deploy ke Vercel
1. Upload project ke GitHub tanpa folder `node_modules` dan tanpa `.env.local`.
2. Import repository ke Vercel.
3. Tambahkan seluruh environment variable dari `.env.local` melalui Vercel → Project → Settings → Environment Variables.
4. Deploy / Redeploy.
5. Buka URL Vercel dan login dengan kredensial admin.

## D. Perubahan pada struktur spreadsheet
Jangan mengubah nama sheet, nama header, atau urutan kolom. Sistem menggunakan header persis seperti template CSV. Baris data dimulai setelah baris header. Sheet MUA menggunakan header pada baris 3.

## E. Aktivasi Fitur Pemasukan & Pengeluaran pada Spreadsheet yang Sudah Ada
Jika spreadsheet 2027 Anda **sudah berisi data Kebaya/MUA**:
1. Buka **Extensions → Apps Script** pada spreadsheet Anda.
2. Perbarui isi kode dengan versi terbaru dari `google-apps-script/Code.gs`, lalu **Save**.
3. Pilih fungsi **`setupKeuangan`** (BUKAN `setupDatabase`) lalu klik **Run**.
   - Fungsi ini **aman** dan akan mengisi header & format di sheet `Pengeluaran makeup dan Attire` (atau membuatnya jika belum ada), tanpa menghapus data lama.
4. Klik **Deploy → Manage deployments → Edit (ikon pensil) → Version: New version → Deploy**.
5. Refresh aplikasi web — menu **Pemasukan**, **Pengeluaran**, dan ringkasan **Saldo Bersih Usaha** siap digunakan secara terpisah dan rapi.

## F. Catatan operasional penting
- `setupDatabase()` adalah fungsi persiapan/reset. Jangan jalankan lagi setelah transaksi 2027 mulai dicatat, karena akan mengosongkan data transaksi.
- `setupKeuangan()` aman dijalankan kapan saja pada spreadsheet lama.
- ID dibuat otomatis dengan mencari nomor terbesar yang masih ada di sheet (`SW001`, `BM001`, `KS001`).
- Penghapusan transaksi menghapus baris dan menomori ulang kolom `No`; ID transaksi tidak diubah.
- **Perhitungan Arus Kas & Saldo Bersih otomatis**:
  - Transaksi Kebaya/MUA berstatus **Lunas** otomatis masuk penuh sebagai uang masuk.
  - Transaksi berstatus **DP** / **Belum Lunas** otomatis dihitung sebesar nominal **DP**.
  - Transaksi berstatus **Batal** tidak dihitung otomatis.
  - Sheet `Pengeluaran makeup dan Attire` dipakai khusus untuk mencatat **Pengeluaran Kebaya** dan **Pengeluaran Makeup** dengan form dan tabel terpisah.
  - `Saldo Bersih Usaha = Total Uang Masuk (Kebaya + MUA) − Total Pengeluaran`.
- Dashboard menggabungkan nilai total pesanan. Angka “sisa pembayaran” pada ringkasan adalah total nilai transaksi dikurangi total DP; untuk akurasi pembukuan, isi kolom Harga/Total Harga dan DP secara konsisten.
- Fitur saat ini mencatat data transaksi dan arus kas, belum mencakup upload foto, cetak invoice PDF, pengingat WhatsApp, maupun pengaturan banyak akun.

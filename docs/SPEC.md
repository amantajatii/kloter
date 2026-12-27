# Kloter: spec MVP

Status: disetujui 27 Des 2026. Target: Stellar Hacks: Full Orbit, tutup 30 Des 2026 03:00 WIB (cocokkan dengan countdown DoraHacks).

## 1. Ringkasan

Kloter adalah vault dana umrah per keberangkatan di Stellar. Jamaah menyetor ke vault rombongannya sendiri. Pembayaran vendor dibatasi per pos dan hanya boleh ke alamat yang diumumkan sejak awal. Travel hanya menerima margin yang disepakati setelah mayoritas menyatakan berangkat. Jamaah menarik sisa dana tanpa izin travel.

**Pengguna:** travel umrah berizin yang ingin membuktikan dana jamaah aman, dan jamaah yang membayar jauh hari.

## 2. Masalah dan celah

- Satgas Haji dan Umrah Polri mencatat 3.550 korban gagal berangkat dan kerugian Rp116,7 miliar pada 2026 (RMOL, 7 Juli 2026). Angka ini tidak memisahkan haji dan umrah.
- PP 38/2021 mewajibkan rekening penampungan yang terpisah dari rekening operasional (Pasal 3), dan menyebut tujuh pos penggunaan minimal (Pasal 5).
- PP itu tidak mengatur syarat pencairan, pemisahan dana per keberangkatan, atau cara jamaah menarik kembali dananya. Kloter mengisi tiga celah ini.
- Pemerintah sedang merancang kewajiban escrow baru (Antara, 1 Desember 2026).

## 3. Batasan yang harus ditulis jujur di README

- Prototipe testnet, belum diaudit. **Bukan pengganti rekening penampungan**, karena PP 38/2021 mensyaratkan rekening di bank syariah.
- Token demo adalah aset uji buatan sendiri. Setoran rupiah tidak termasuk.
- Dana yang sudah dibayar ke vendor tidak bisa ditarik kembali.
- Kontrak tidak bisa membuktikan vendor itu asli. Pelindungnya: vendor diumumkan di awal, ada masa sanggah, dan ada batas per pos.
- Nama travel tidak diverifikasi. Ikut hanya jika mengenal lebih dari separuh rombongan, dan periksa vendor sebelum membayar.
- Jika travel membeli setidaknya separuh kursi, jamaah lain tidak bisa menghentikan pembayaran ke vendor kaki tangan selama masih dalam batas pos dan masa tunggu sudah lewat. Travel bisa memperoleh kembali uang kursinya lewat vendor dan bagiannya dari sisa dana.
- Mayoritas yang dibeli tidak bisa mengambil seluruh sisa anggaran, tetapi bisa menghentikan perjalanan atau mengaku sudah berangkat agar margin cair.
- Seseorang bisa memenuhi kursi lalu menarik setorannya saat pendaftaran ditutup jika travel belum mengunci kursi.
- Travel memilih token. Penarikan oleh penerbit (clawback) atau biaya transfer bisa membuat saldo vault kurang. Web menandai semua token selain XLM native sebagai belum terverifikasi.
- Travel bisa memilih waktu keberangkatan sebelum pendaftaran ditutup. Web menandainya khusus untuk latihan.
- Keberangkatan ditentukan oleh suara jamaah. Meski sudah berangkat, jamaah bisa mendapat lebih banyak uang jika mayoritas menyanggah atau jumlah konfirmasi tidak cukup sampai tenggat. Travel bergantung pada kejujuran jamaah untuk menerima margin.
- Konfirmasi keberangkatan oleh mayoritas membatalkan semua tagihan yang belum dibayar. Travel sebaiknya membayar semua tagihan sebelum hari keberangkatan.
- Jamaah yang kehilangan satu-satunya kunci kehilangan akses ke bagiannya.

## 4. Kontrak

Dua kontrak Soroban, Rust SDK 30.

**Factory** men-deploy satu vault untuk tiap keberangkatan dan mencatat daftarnya. Tiap vault punya alamat dan saldo sendiri, sehingga dana antar rombongan terpisah di tingkat ledger.

**Vault** tidak punya admin, tidak bisa di-upgrade, dan konfigurasinya tidak bisa diubah setelah dibuat.

### Konfigurasi

| Field | Isi |
|---|---|
| `name` | Nama rombongan, 1 sampai 64 byte |
| `operator` | Alamat travel |
| `token` | Alamat token |
| `price` | Harga per kursi |
| `min_seats`, `max_seats` | Batas jumlah kursi |
| `budget` | Daftar pos: kategori, alamat vendor, batas per kursi |
| `operator_fee` | Margin per kursi, hanya cair saat Completed |
| `join_deadline` | Batas setor dan konfirmasi |
| `objection_period` | Masa tunggu tiap pembayaran, minimal 30 detik |
| `departs_at` | Waktu paling awal jamaah boleh menyatakan berangkat |
| `settle_deadline` | Batas pernyataan sudah berangkat, maksimal 730 hari sejak vault dibuat |

Kategori mengikuti Pasal 5: transportasi, akomodasi, konsumsi, bimbingan, kesehatan, pelindungan, administrasi. Jumlah semua batas ditambah `operator_fee` harus sama dengan `price`.

Saat vault dibuat, `join_deadline` harus di masa depan. Nilai `join_deadline + objection_period` dan `departs_at` masing-masing harus lebih awal dari `settle_deadline`. Untuk latihan, waktu keberangkatan boleh mendahului penutupan pendaftaran. Web memberi peringatan untuk kondisi ini atau jika masa tunggu kurang dari sehari.

### Status

```text
Open --confirm--> Confirmed --mayoritas menyatakan berangkat--> Completed
  |                   |
  |                   +--mayoritas menyanggah, atau lewat settle_deadline--> Refunding
  +--lewat join_deadline tanpa confirm--> Refunding
```

### Fungsi

| Fungsi | Pemanggil | Aturan |
|---|---|---|
| `deposit(pilgrim, amount)` | Jamaah | Status Open, sebelum `join_deadline`, boleh dicicil, total maksimal `price` |
| `withdraw(pilgrim)` | Jamaah | Penuh selama Open. Setelah itu hanya untuk yang belum lunas, juga penuh |
| `confirm()` | Travel | Sebelum `join_deadline`, jumlah yang lunas minimal `min_seats`. Kursi terkunci |
| `propose_payment(category, amount, evidence_hash)` | Travel | Status Confirmed. Total yang diajukan dan dibayar tidak melebihi batas pos dikali kursi |
| `cancel_payment(payment_id)` | Travel | Hanya pembayaran yang masih menunggu. Jatah pos kembali tersedia |
| `object(pilgrim)` | Jamaah berkursi | Selama Confirmed, satu sanggahan aktif per kursi untuk seluruh rombongan, termasuk saat tidak ada tagihan. Lebih dari separuh kursi mengubah status menjadi Refunding |
| `withdraw_objection(pilgrim)` | Jamaah berkursi | Cabut sanggahan sendiri selama masih Confirmed |
| `execute_payment(payment_id)` | Siapa saja | Setelah masa tunggu dan sebelum tenggat penyelesaian, hanya ke vendor pos tersebut |
| `attest_departure(pilgrim)` | Jamaah berkursi | Sekali per kursi mulai `departs_at` sampai sebelum `settle_deadline`. Jika mayoritas tercapai, status menjadi Completed dan travel menerima `operator_fee × seats` |
| `trigger_refund()` | Siapa saja | Jika tenggat yang berlaku sudah lewat |
| `claim_refund(pilgrim)` | Siapa saja | Saat Completed atau Refunding, sisa dana dibagi rata per kursi. Sekali klaim per kursi, selalu dikirim ke alamat jamaah |
| `summary()` dan fungsi baca lain | Siapa saja | Data untuk halaman publik |

Pada status Completed dan Refunding, semua pembayaran yang menunggu otomatis batal. Membatalkan atau memecah tagihan tidak menghapus sanggahan. Sanggahan tetap bisa diajukan setelah masa tunggu selama status masih Confirmed.

`summary()` mencatat `objections`, `operator_paid`, `refunded`, `share`, dan `claims_left`. Total dana kursi sama dengan jumlah `lines[].paid` ditambah `operator_paid`, `refunded`, dan `pool`. Jumlah yang menunggu masih termasuk dalam `pool`. Dana di luar kursi tercatat sebagai `unseated`. Status sanggahan tiap jamaah ada di `pilgrim(address).objects`.

### Invarian yang wajib diuji

1. Tidak ada jalur yang mengirim token ke alamat selain vendor terdaftar, jamaah penyetor, atau travel saat Completed.
2. Total terbayar tiap pos tidak pernah melebihi batasnya.
3. Saldo vault selalu cukup untuk semua kewajiban yang tercatat.
4. Dana jamaah yang belum lunas tidak pernah dipakai untuk pembayaran vendor.
5. Tidak ada klaim refund atau suara ganda.
6. Operasi di vault A tidak mengubah saldo vault B.

Sisa pembulatan refund masuk ke pengklaim terakhir. Token yang dikirim langsung ke vault tanpa `deposit` tidak dihitung sebagai setoran.

Alamat vendor tidak boleh sama dengan alamat travel atau vault.

## 5. Aplikasi

- **Web (Vite, React, TypeScript):** daftar keberangkatan, halaman publik vault, serta aksi travel dan jamaah lewat Stellar Wallets Kit. Halaman publik bisa dibuka tanpa wallet dan membaca data langsung dari RPC.
- **Isi halaman publik:** dana masuk, terpakai per pos, menunggu sanggah, sisa, daftar vendor, tenggat, dan tautan transaksi.
- **Skrip demo:** `npm run demo` membuat akun testnet baru, men-deploy dua vault, menjalankan alur di bawah, lalu mencetak tautan tiap transaksi.

## 6. Alur demo

1. Travel membuat rombongan A dan B. Jamaah menyetor, lalu A dan B dikonfirmasi.
2. Travel mencoba membayar tiket dua rombongan dari vault A. Kontrak menolak karena melebihi batas pos.
3. Travel mengajukan pembayaran tiket A dan hotel B. Dua dari tiga kursi B menyanggah seluruh pengeluaran. Masing-masing jamaah B menerima kembali 1.000 tUSDC.
4. Setelah masa tunggu, maskapai menerima 1.500 tUSDC dari A.
5. Mayoritas A menyatakan berangkat. Travel menerima margin 300 tUSDC. Ketiga jamaah masing-masing mengambil sisa anggaran 400 tUSDC.

Vault demo memakai tenggat hitungan detik sampai menit. README harus menyebut ini.

## 7. Di luar cakupan

Mainnet, on-ramp rupiah, passkey, KYC, notifikasi, verifikasi izin travel, oracle kurs, dan penyimpanan dokumen (hanya hash yang dicatat).

## 8. Kriteria selesai

- Semua fungsi dan invarian di bagian 4 punya test yang lulus.
- `npm run demo` berhasil di testnet dari clone bersih.
- Halaman publik menampilkan angka yang sama dengan data on-chain.
- README berbahasa Inggris memuat masalah, cara menjalankan, contract ID, tx hash, dan semua batasan di bagian 3.
- Tidak ada secret di repo.

## 9. Urutan kerja

1. Naikkan Stellar CLI ke versi 30, siapkan struktur repo.
2. Kontrak dan test.
3. Skrip demo di testnet.
4. Web.
5. README, uji clone bersih, submit.

Fitur dibekukan 29 Des 18:00 WIB. Jika waktu mepet, aksi wallet di web dipotong lebih dulu. Halaman publik dan skrip demo tetap wajib.

## Sumber

- PP 38/2021: https://peraturan.go.id/id/pp-no-38-tahun-2021
- RMOL: https://rmol.id/read/2026/07/07/713614/kerugian-tembus-rp116-7-miliar-satgas-haji-polri-jerat-32-tersangka-dari-64-laporan
- Antara: https://www.antaranews.com/berita/5889735/cegah-penipuan-kemenhaj-wajibkan-ppiu-miliki-rekening-penampungan
- Karya terdahulu: https://github.com/agaggigit/apac-stellar-lomba (escrow bertahap umum) dan https://github.com/fahrizapcode/bayyinah-app (verifikasi dokumen, tidak memegang dana)
- Pola serupa: Pacta, escrow wisata medis di Stellar: https://stellarlight.xyz/hackathons/stellar-pro-hackathon-istanbul-2026

// Data dasar (diisi admin). Semua nama kapal dan petugas di bawah adalah contoh.
const KAPAL = [
  ['k01', 'MT Arunika', 'Oil Tanker'], ['k02', 'MT Baskara', 'Product Tanker'], ['k03', 'MT Cakrawala', 'Oil Tanker'],
  ['k04', 'MT Dirgantara', 'Product Tanker'], ['k05', 'MT Embun Pagi', 'LPG Carrier'], ['k06', 'MT Fajar Timur', 'Product Tanker'],
  ['k07', 'MT Gemintang', 'Oil Tanker'], ['k08', 'MT Halimun', 'LPG Carrier'], ['k09', 'MT Indurasmi', 'Product Tanker'],
  ['k10', 'MT Jagad Raya', 'Oil Tanker'], ['k11', 'MT Kirana', 'Product Tanker'], ['k12', 'MT Lembayung', 'LPG Carrier'],
  ['k13', 'MT Mentari', 'Oil Tanker'], ['k14', 'MT Nirmala', 'Product Tanker'], ['k15', 'MT Pelangi Senja', 'Product Tanker'],
  ['k16', 'MT Rembulan', 'LPG Carrier'], ['k17', 'MT Samudra Biru', 'Oil Tanker'], ['k18', 'MT Tirta Kencana', 'Product Tanker'],
  ['k19', 'MT Utari', 'Oil Tanker'], ['k20', 'MT Wiratama', 'Product Tanker'],
].map(([id, nama, jenis]) => ({ id, nama, jenis }));

const PETUGAS = [
  'Agus Setiawan', 'Rudi Haryanto', 'Dedi Kurniawan', 'Bambang Wijaya', 'Hendra Saputra', 'Yusuf Maulana', 'Andi Pratama', 'Rizky Ramadhan',
  'Fajar Nugroho', 'Imam Santoso', 'Joko Susilo', 'Kurniadi Putra', 'Lukman Prasetyo', 'Muhammad Iqbal', 'Nanda Firmansyah', 'Oki Prasetyo',
  'Purnomo Adi', 'Rahmat Hidayat', 'Slamet Widodo', 'Taufik Akbar', 'Ujang Supriatna', 'Wahyu Saputro', 'Yogi Permana', 'Zainal Arifin',
  'Arif Budiman', 'Bayu Anggara', 'Candra Gunawan', 'Dimas Aditya', 'Eko Prasetya', 'Ferry Irawan', 'Gilang Pamungkas', 'Hari Susanto',
  'Irfan Maulidi', 'Jefri Saputra', 'Krisna Wibowo', 'Lutfi Anwar', 'Made Suarta', 'Nyoman Arta', 'Robby Siregar', 'Sandi Nainggolan',
].map((nama, i) => ({ id: 'p' + String(i + 1).padStart(2, '0'), nip: 'PTG-' + String(i + 1).padStart(3, '0'), nama, kapal: KAPAL[Math.floor(i / 2)].id }));
// kapal = penugasan awal. Penugasan per bulan diatur supervisor di halaman Penugasan petugas.

const PELABUHAN = [
  'Tanjung Priok, Jakarta', 'Tanjung Perak, Surabaya', 'Balikpapan', 'Dumai', 'Cilacap', 'Plaju, Palembang', 'Tuban', 'Balongan',
  'Kasim, Sorong', 'Wayame, Ambon', 'Bitung', 'Makassar', 'Tanjung Uban', 'Panjang, Lampung', 'Teluk Semangka',
];

const MUATAN = ['Crude Oil', 'Pertalite', 'Pertamax', 'Biosolar', 'Avtur', 'Minyak Tanah', 'LPG', 'Lainnya'];

const KATEGORI = [
  'Orang tidak berwenang', 'Perahu mencurigakan', 'Kerusakan fasilitas keamanan', 'Pencemaran / tumpahan',
  'Pencurian / kehilangan', 'CCTV rusak', 'Pelanggaran HSSE', 'Lainnya',
];

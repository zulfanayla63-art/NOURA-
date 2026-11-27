/* =====================================================
   ADMIN NOURA
   Dashboard pesanan dan manajemen produk
   ===================================================== */

const KEY = 'noura_orders';
const ST = {
  pending: 'Menunggu Pembayaran',
  paid: 'Dibayar',
  processing: 'Diproses',
  shipped: 'Dikirim',
  done: 'Selesai',
  cancelled: 'Dibatalkan'
};

const NEXT = {
  pending: 'paid',
  paid: 'processing',
  processing: 'shipped',
  shipped: 'done'
};

const NEXTL = {
  pending: 'Tandai Sudah Dibayar',
  paid: 'Mulai Proses',
  processing: 'Kirim Pesanan',
  shipped: 'Tandai Selesai'
};

const $ = (s, e = document) => e.querySelector(s);

const rp = n => 'Rp' + Number(n || 0).toLocaleString('id-ID');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;'
}[c]));

const fmt = s => new Date(s).toLocaleString('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit'
});

const badge = s => `<span class="bdg ${s}">${ST[s] || s}</span>`;
let orderCache = [];

const get = () => orderCache;

async function muatPesanan() {
  try {
    const response = await fetch('api/daftar_pesanan.php', {
      cache: 'no-store'
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.message || 'Gagal memuat pesanan.');
    }

    orderCache = (result.data || []).map(o => ({
      ...o,
      id: o.order_code,
      method: String(o.payment_method).toUpperCase(),
      total: Number(o.total),
      shipping: Number(o.shipping),
      discount: Number(o.discount),
      items: (o.items || []).map(i => ({
        ...i,
        price: Number(i.price),
        qty: Number(i.qty)
      }))
    }));

    draw();

  } catch (error) {
    console.error('Gagal memuat pesanan:', error);
    toast(error.message);
  }
}

let filter = 'all';
let term = '';
let tt;

const toast = m => {
  const t = $('#toast');
  if (!t) return;

  t.textContent = m;
  t.classList.add('show');

  clearTimeout(tt);
  tt = setTimeout(() => t.classList.remove('show'), 2200);
};


/* =====================================================
   LOGIN ADMIN
   ===================================================== */

let adminData = null;

function gate() {
  fetch('api/cek_login.php')
    .then(res => res.json())
    .then(data => {
      const loggedIn = data.logged_in === true;

      $('#login').hidden = loggedIn;
      $('#app').hidden = !loggedIn;

      if (loggedIn) {
        adminData = data.admin;
        muatPesanan();
      }
    })
    .catch(() => {
      $('#login').hidden = false;
      $('#app').hidden = true;
      $('#le').textContent = 'Gagal memeriksa sesi login.';
    });
}

$('#lf').onsubmit = async e => {
  e.preventDefault();
  $('#le').textContent = '';

  try {
    const response = await fetch('api/login.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        email: $('#email').value.trim(),
        password: $('#pw').value
      })
    });

    const data = await response.json();

    if (data.ok) {
      $('#pw').value = '';
      adminData = data.admin;
      gate();
    } else {
      $('#le').textContent = data.message || 'Login gagal.';
    }

  } catch {
    $('#le').textContent = 'Tidak dapat terhubung ke server.';
  }
};

$('#out').onclick = async () => {
  try {
    await fetch('api/logout.php');
    adminData = null;

    if ($('#dlg').open) {
      $('#dlg').close();
    }

    gate();

  } catch {
    toast('Gagal menghubungi server.');
  }
};


/* =====================================================
   DASHBOARD PESANAN
   ===================================================== */

function draw() {
  const all = get().sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const cnt = s => all.filter(o => o.status === s).length;

  const paid = o =>
    o.status === 'done' ||
    (
      o.method !== 'COD' &&
      ['paid', 'processing', 'shipped'].includes(o.status)
    );

  $('#stats').innerHTML = [
    ['Total pesanan', all.length],
    ['Menunggu pembayaran', cnt('pending')],
    ['Perlu diproses', cnt('paid') + cnt('processing')],
    [
      'Pendapatan',
      rp(all.filter(paid).reduce((a, o) => a + o.total, 0))
    ]
  ].map(([l, v]) => `
    <div class="card stat">
      <small>${l}</small>
      <b>${v}</b>
    </div>
  `).join('');

  $('#tabs').innerHTML = [
    ['all', 'Semua', all.length],
    ...Object.entries(ST).map(([k, v]) => [k, v, cnt(k)])
  ].map(([k, l, n]) => `
    <button class="chip${k === filter ? ' on' : ''}" data-f="${k}">
      ${l}<span>${n}</span>
    </button>
  `).join('');

  const list = all.filter(o =>
    (filter === 'all' || o.status === filter) &&
    (o.id + o.customer.name).toLowerCase().includes(term)
  );

  $('#rows').innerHTML = list.length
    ? list.map(o => `
      <tr>
        <td>
          <b>${esc(o.id)}</b>
          <small>${fmt(o.createdAt)}</small>
        </td>
        <td>
          ${esc(o.customer.name)}
          <small>${esc(o.customer.city)}</small>
        </td>
        <td>${esc(o.method)}</td>
        <td>${rp(o.total)}</td>
        <td>${badge(o.status)}</td>
        <td>
          <button class="btn sm ghost" data-o="${esc(o.id)}">
            Detail
          </button>
        </td>
      </tr>
    `).join('')
    : '<tr><td colspan="6" class="empty">Belum ada pesanan yang cocok.</td></tr>';
}


/* =====================================================
   DETAIL DAN UBAH STATUS PESANAN
   ===================================================== */

async function setStatus(id, st, extra = {}) {
  const o = get().find(x => x.id === id);

  if (!o) return;

  try {
    const response = await fetch('api/ubah_status_pesanan.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        order_code: o.order_code,
        status: st,
        tracking_number: extra.resi ?? o.tracking_number ?? ''
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.message || 'Gagal mengubah status pesanan.');
    }

    await muatPesanan();

    show(id);

    toast(result.message || 'Status pesanan berhasil diperbarui.');

  } catch (error) {
    toast(error.message);
  }
}

function show(id) {
  const o = get().find(x => x.id === id);
  if (!o) return;

  const c = o.customer;
  const d = $('#dlg');

  let n = String(c.wa).replace(/\D/g, '');
  if (n[0] === '0') n = '62' + n.slice(1);

  const wa = 'https://wa.me/' + n +
    '?text=' +
    encodeURIComponent(
      `Halo ${c.name}, pesanan NOURA ${o.id} saat ini berstatus: ${ST[o.status]}.`
    );

  const next = NEXT[o.status];
  const needResi = o.status === 'processing' || o.status === 'shipped';

  d.innerHTML = `
    <div class="dh">
      <div>
        <h2>${esc(o.id)}</h2>
        <small>${fmt(o.createdAt)}</small>
      </div>
      ${badge(o.status)}
    </div>

    <div class="g2">
      <div>
        <h3>Pelanggan</h3>
        <p>
          ${esc(c.name)}<br>
          ${esc(c.wa)}<br>
          ${esc(c.address)}, ${esc(c.city)} ${esc(c.postal)}
        </p>
      </div>

      <div>
        <h3>Pembayaran</h3>
        <p>${esc(o.method)}</p>
        ${o.resi && !needResi ? `
          <h3 style="margin-top:10px">No. resi</h3>
          <p>${esc(o.resi)}</p>
        ` : ''}
      </div>
    </div>

    <table class="it">
      ${o.items.map(i => `
        <tr>
          <td>
            ${esc(i.name)}
            <small>${esc(i.variant)} × ${i.qty}</small>
          </td>
          <td>${rp(i.price * i.qty)}</td>
        </tr>
      `).join('')}
    </table>

    <div class="sum">
      <span>Ongkos kirim</span>
      <span>${o.shipping ? rp(o.shipping) : 'Gratis'}</span>
    </div>

    ${o.discount ? `
      <div class="sum">
        <span>Diskon</span>
        <span>-${rp(o.discount)}</span>
      </div>
    ` : ''}

    <div class="sum t">
      <span>Total</span>
      <span>${rp(o.total)}</span>
    </div>

    ${needResi ? `
      <div class="resi">
        <label for="resi">Nomor resi pengiriman</label>
        <input id="resi" value="${esc(o.resi)}" placeholder="Masukkan nomor resi">
      </div>
    ` : ''}

    <div class="foot">
      ${next ? `
        <button class="btn" id="nx">${NEXTL[o.status]}</button>
      ` : ''}

      ${['pending', 'paid', 'processing'].includes(o.status)
        ? '<button class="btn danger" id="cx">Batalkan</button>'
        : ''}

      <a class="btn ghost" href="${wa}" target="_blank" rel="noopener">
        Hubungi via WhatsApp
      </a>

      <button class="btn ghost" id="cl">Tutup</button>
    </div>
  `;

  $('#cl').onclick = () => d.close();

  if (next) {
    $('#nx').onclick = () => {
      const resi = needResi ? $('#resi').value.trim() : o.resi;

      if (o.status === 'processing' && !resi) {
        return toast('Isi nomor resi dulu');
      }

      setStatus(o.id, next, { resi });
    };
  }

  if ($('#cx')) {
    $('#cx').onclick = () => {
      if (confirm('Batalkan pesanan ' + o.id + '?')) {
        setStatus(o.id, 'cancelled');
      }
    };
  }

  if (!d.open) d.showModal();
}


/* ===== Event pesanan ===== */

document.addEventListener('click', e => {
  const f = e.target.closest('[data-f]');
  if (f) {
    filter = f.dataset.f;
    draw();
  }

  const o = e.target.closest('[data-o]');
  if (o) show(o.dataset.o);

  if (e.target === $('#dlg')) {
    $('#dlg').close();
  }
});

$('#q').oninput = e => {
  term = e.target.value.trim().toLowerCase();
  draw();
};

addEventListener('storage', e => {
  if (e.key === KEY && adminData) draw();
});


/* =====================================================
   DATA CONTOH PESANAN
   ===================================================== */
  $('#seed').onclick = () => {
  toast('Dashboard sekarang menggunakan data pesanan dari database.');
};


/* =====================================================
   NAVIGASI ADMIN
   ===================================================== */

const menuPesanan = $('#menuPesanan');
const menuProduk = $('#menuProduk');

menuPesanan.onclick = () => {
  $('#halamanPesanan').hidden = false;
  $('#halamanProduk').hidden = true;

  menuPesanan.classList.add('on');
  menuProduk.classList.remove('on');
};

menuProduk.onclick = () => {
  $('#halamanPesanan').hidden = true;
  $('#halamanProduk').hidden = false;

  menuProduk.classList.add('on');
  menuPesanan.classList.remove('on');

  muatProduk();
};


/* =====================================================
   MANAJEMEN PRODUK
   ===================================================== */

let produkAdmin = [];
let modeFormProduk = 'tambah';
let produkEditId = null;


/* ===== Reset form produk ===== */

function resetFormProduk() {
  $('#formTambahProduk').reset();

  $('#daftarVarian').innerHTML = `
    <div class="varian-item">
      <label>Ukuran / Label Varian</label>
      <input class="varian-label" type="text"
        placeholder="Contoh: 250 g" required>

      <label>Harga (Rp)</label>
      <input class="varian-harga" type="number"
        min="0" placeholder="45000" required>

      <label>Stok</label>
      <input class="varian-stok" type="number"
        min="0" placeholder="100" required>
    </div>
  `;

  $('#pesanProduk').textContent = '';

  modeFormProduk = 'tambah';
  produkEditId = null;

  $('#formTambahProduk').querySelector(
    'button[type="submit"]'
  ).textContent = 'Simpan Produk';
}


/* ===== Memuat produk ===== */

async function muatProduk() {
  const tbody = $('#produkRows');

  tbody.innerHTML = `
    <tr>
      <td colspan="6" class="empty">Memuat produk...</td>
    </tr>
  `;

  try {
    const response = await fetch('api/kelola_produk.php');
    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.message || result.error || 'Gagal memuat produk.');
    }

    produkAdmin = result.data || [];

    if (!produkAdmin.length) {
      tbody.innerHTML = `
        <tr>
          <td colspan="6" class="empty">Belum ada produk.</td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = produkAdmin.map(p => {
      const variants = p.variants || [];

      const harga = variants.length
        ? Math.min(...variants.map(v => Number(v.price)))
        : 0;

      const stok = variants.reduce(
        (total, v) => total + Number(v.stock || 0), 0
      );

      const aktif = Number(p.is_active) === 1;

      return `
        <tr>
          <td>
            <b>${esc(p.name)}</b>
            <small>${esc(p.slug)}</small>
          </td>

          <td>${esc(p.category)}</td>
          <td>${rp(harga)}</td>
          <td>${stok}</td>

          <td>
            <span class="bdg ${aktif ? 'paid' : 'cancelled'}">
              ${aktif ? 'Aktif' : 'Nonaktif'}
            </span>
          </td>

          <td>
            <button class="btn sm ghost"
              type="button" data-edit="${p.id}">
              Edit
            </button>

            ${
              aktif
                ? `<button class="btn sm danger"
                    type="button" data-hapus="${p.id}">
                    Hapus
                  </button>`
                : `<button class="btn sm"
                    type="button" data-aktifkan="${p.id}">
                    Aktifkan
                  </button>`
            }
          </td>
        </tr>
      `;
    }).join('');

  } catch (error) {
    tbody.innerHTML = `
      <tr>
        <td colspan="6" class="empty">
          Gagal memuat produk: ${esc(error.message)}
        </td>
      </tr>
    `;
  }
}


/* ===== Memuat kategori ===== */

async function muatKategori() {
  const select = $('#kategoriProduk');

  try {
    const response = await fetch('api/kelola_produk.php');
    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error('Gagal mengambil kategori.');
    }

    select.innerHTML = '<option value="">Pilih kategori</option>';

    (result.categories || []).forEach(category => {
      select.innerHTML += `
        <option value="${category.id}">
          ${esc(category.name)}
        </option>
      `;
    });

  } catch (error) {
    select.innerHTML = '<option value="">Kategori gagal dimuat</option>';
    toast(error.message);
  }
}
/* ===== Tombol tambah produk ===== */

$('#tambahProduk').onclick = async () => {
  resetFormProduk();
  await muatKategori();
  $('#formProduk').hidden = false;
};
/* ===== Tambah varian ===== */

$('#tambahVarian').onclick = () => {
  const varian = document.createElement('div');

  varian.className = 'varian-item';

  varian.innerHTML = `
    <label>Ukuran / Label Varian</label>
    <input class="varian-label" type="text"
      placeholder="Contoh: 500 g" required>

    <label>Harga (Rp)</label>
    <input class="varian-harga" type="number"
      min="0" placeholder="75000" required>

    <label>Stok</label>
    <input class="varian-stok" type="number"
      min="0" placeholder="100" required>

    <button type="button" class="btn danger sm hapus-varian">
      Hapus Varian
    </button>
  `;

  $('#daftarVarian').appendChild(varian);
};
/* ===== Hapus varian tambahan ===== */

$('#daftarVarian').onclick = e => {
  if (e.target.classList.contains('hapus-varian')) {
    e.target.closest('.varian-item').remove();
  }
};
/* ===== Edit produk ===== */

async function bukaEditProduk(id) {
  const p = produkAdmin.find(item => Number(item.id) === Number(id));

  if (!p) {
    toast('Produk tidak ditemukan.');
    return;
  }

  await muatKategori();

  modeFormProduk = 'edit';
  produkEditId = Number(p.id);

  $('#namaProduk').value = p.name || '';
  $('#kategoriProduk').value = p.category_id || '';
  $('#slugDesc').value = p.short_desc || '';
  $('#deskripsiProduk').value = p.description || '';
  $('#komposisiProduk').value = p.ingredients || '';
  $('#kaloriProduk').value = p.calories ?? '';
  $('#proteinProduk').value = p.protein_g ?? '';
  $('#gulaProduk').value = p.sugar_g ?? '';

  $('#bestSellerProduk').checked =
    Number(p.is_bestseller) === 1;

  const daftar = $('#daftarVarian');
  daftar.innerHTML = '';

  const variants = p.variants || [];

  if (!variants.length) {
    daftar.innerHTML = `
      <div class="varian-item">
        <label>Ukuran / Label Varian</label>
        <input class="varian-label" type="text" required>

        <label>Harga (Rp)</label>
        <input class="varian-harga" type="number" min="0" required>

        <label>Stok</label>
        <input class="varian-stok" type="number" min="0" required>
      </div>
    `;
  } else {
    variants.forEach(v => {
      const item = document.createElement('div');
      item.className = 'varian-item';

      item.innerHTML = `
        <label>Ukuran / Label Varian</label>
        <input class="varian-label" type="text"
          value="${esc(v.label)}" required>

        <label>Harga (Rp)</label>
        <input class="varian-harga" type="number"
          min="0" value="${Number(v.price)}" required>

        <label>Stok</label>
        <input class="varian-stok" type="number"
          min="0" value="${Number(v.stock)}" required>

        <button type="button" class="btn danger sm hapus-varian">
          Hapus Varian
        </button>
      `;

      daftar.appendChild(item);
    });
  }

  $('#pesanProduk').textContent = '';

  $('#formTambahProduk').querySelector(
    'button[type="submit"]'
  ).textContent = 'Simpan Perubahan';

  $('#formProduk').hidden = false;

  $('#formProduk').scrollIntoView({
    behavior: 'smooth',
    block: 'start'
  });
}
/* ===== Aktifkan / nonaktifkan produk ===== */

async function ubahStatusProduk(id, statusBaru) {
  const p = produkAdmin.find(item => Number(item.id) === Number(id));

  if (!p) {
    toast('Produk tidak ditemukan.');
    return;
  }

  const yakin = confirm(
    statusBaru === 1
      ? `Aktifkan kembali produk "${p.name}"?`
      : `Nonaktifkan produk "${p.name}"?`
  );

  if (!yakin) return;

  try {
    const response = await fetch('api/hapus_produk.php', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        id: id,
        is_active: statusBaru
      })
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(result.message || 'Gagal mengubah status produk.');
    }

    await muatProduk();
    toast(result.message);

  } catch (error) {
    toast(error.message);
  }
}
/* ===== Event tombol produk ===== */

$('#produkRows').addEventListener('click', async e => {
  const editBtn = e.target.closest('[data-edit]');
  const hapusBtn = e.target.closest('[data-hapus]');
  const aktifBtn = e.target.closest('[data-aktifkan]');

  if (editBtn) {
    await bukaEditProduk(Number(editBtn.dataset.edit));
  }

  if (hapusBtn) {
    await ubahStatusProduk(Number(hapusBtn.dataset.hapus), 0);
  }

  if (aktifBtn) {
    await ubahStatusProduk(Number(aktifBtn.dataset.aktifkan), 1);
  }
});
/* ===== Batal form ===== */
$('#batalProduk').onclick = () => {
  resetFormProduk();
  $('#formProduk').hidden = true;
};
/* ===== Simpan tambah / edit produk ===== */

$('#formTambahProduk').onsubmit = async function(e) {
  e.preventDefault();

  const form = this;
  const tombol = form.querySelector('button[type="submit"]');
  const pesan = $('#pesanProduk');

  pesan.textContent = '';

  const items = [
    ...$('#daftarVarian').querySelectorAll('.varian-item')
  ];

  if (!items.length) {
    pesan.textContent = 'Tambahkan minimal satu varian produk.';
    return;
  }

  const variants = items.map(item => ({
    label: item.querySelector('.varian-label').value.trim(),
    price: Number(item.querySelector('.varian-harga').value),
    stock: Number(item.querySelector('.varian-stok').value)
  }));

  if (variants.some(v =>
    !v.label ||
    !Number.isFinite(v.price) ||
    !Number.isFinite(v.stock) ||
    v.price < 0 ||
    v.stock < 0
  )) {
    pesan.textContent = 'Periksa kembali data varian produk.';
    return;
  }

  const payload = {
    name: $('#namaProduk').value.trim(),
    category_id: Number($('#kategoriProduk').value),
    short_desc: $('#slugDesc').value.trim(),
    description: $('#deskripsiProduk').value.trim(),
    ingredients: $('#komposisiProduk').value.trim(),

    calories: $('#kaloriProduk').value === ''
      ? null : Number($('#kaloriProduk').value),

    protein_g: $('#proteinProduk').value === ''
      ? null : Number($('#proteinProduk').value),

    sugar_g: $('#gulaProduk').value === ''
      ? null : Number($('#gulaProduk').value),

    is_bestseller: $('#bestSellerProduk').checked ? 1 : 0,

    variants
  };

  const sedangEdit = modeFormProduk === 'edit';

  if (sedangEdit) {
    payload.id = produkEditId;
  }

  const endpoint = sedangEdit
    ? 'api/edit_produk.php'
    : 'api/tambah_produk.php';

  tombol.disabled = true;
  tombol.textContent = sedangEdit
    ? 'Menyimpan Perubahan...'
    : 'Menyimpan...';

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(payload)
    });

    const result = await response.json();

    if (!response.ok || !result.ok) {
      throw new Error(
        result.message || result.error || 'Produk gagal disimpan.'
      );
    }

    resetFormProduk();
    $('#formProduk').hidden = true;

    await muatProduk();

    toast(result.message || 'Produk berhasil disimpan.');

  } catch (error) {
    pesan.textContent = error.message;

  } finally {
    tombol.disabled = false;
    tombol.textContent = modeFormProduk === 'edit'
      ? 'Simpan Perubahan'
      : 'Simpan Produk';
  }
};


/* =====================================================
   MULAI APLIKASI
   ===================================================== */

gate();

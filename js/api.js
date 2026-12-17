// ★ แก้บรรทัดนี้บรรทัดเดียว: วาง URL ของ Apps Script (ลงท้ายด้วย /exec)
const API_URL = 'https://script.googleusercontent.com/macros/echo?user_content_key=AYwcFuouNqGh9tSmh03e-5DVz2_7adSk3-q6KL8mWGH8jdHJGrinr7-db1QGztcGU_iHFnL-74HowM-Dko0KQ0i3I3mENtPehti9UvdO8_bF2bcPl1ak6QofD33mjnJdJz7CswbwPY6AC5uhP3MdbuBv97VeVz6kR6MfOodIjrjUOU0BB4et9KRNyUExa6YpElvxJ43W0qrz0bi5IQQuaj3pfdEyEgIqeTE0Gi5hQBWFQefb_2uUvQxIeO2NYFZl4MwiCusCttuxNER4XEEsJQrwL9n_6ArAaA&lib=MlJ7IxUg4-9_HztFMKVhe373qLGnIOH_g';

const IN_ADMIN = location.pathname.includes('/admin/');

async function api(action, data = {}) {
  if (!API_URL.startsWith('https://')) throw new Error('ยังไม่ได้ใส่ URL ในไฟล์ js/api.js');
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...data, action, token: sessionStorage.getItem('token') })
  });
  const json = await res.json();
  if (!json.ok) {
    if (json.code === 'AUTH') logout();
    throw new Error(json.error);
  }
  return json.data;
}

function logout() {
  sessionStorage.clear();
  location.href = IN_ADMIN ? 'login.html' : 'index.html';
}

// เรียกในหน้าที่ต้องเข้าสู่ระบบก่อน พร้อมสร้างเมนูด้านบน
function requireLogin(role) {
  const ok = sessionStorage.getItem('token') && (!role || sessionStorage.getItem('role') === role);
  if (!ok) {
    location.replace(role === 'admin' ? 'login.html' : 'index.html');
    return;
  }
  const links = role === 'admin'
    ? [['members.html', 'สมาชิก'], ['add-book.html', 'เพิ่มหนังสือ'], ['borrowed.html', 'หนังสือที่ถูกยืม']]
    : [['books.html', 'รายการหนังสือ'], ['borrow.html', 'ยืม'], ['return.html', 'คืน'], ['history.html', 'ประวัติ']];
  const nav = document.querySelector('nav');
  links.forEach(([href, label]) => {
    const a = el('a', label);
    a.href = href;
    if (location.pathname.endsWith(href)) a.className = 'active';
    nav.append(a);
  });
  const out = el('button', 'ออกจากระบบ (' + sessionStorage.getItem('name') + ')');
  out.className = 'logout';
  out.onclick = logout;
  nav.append(out);
}

function el(tag, content) {
  const node = document.createElement(tag);
  if (content instanceof Node) node.append(content);
  else if (content !== undefined) node.textContent = content;
  return node;
}

// เติมข้อมูลลงตาราง
function fillTable(items, toCells) {
  const body = document.querySelector('tbody');
  body.replaceChildren();
  if (!items.length) {
    const td = el('td', 'ไม่มีข้อมูล');
    td.colSpan = document.querySelectorAll('thead th').length;
    const tr = el('tr');
    tr.append(td);
    body.append(tr);
  }
  items.forEach(item => {
    const tr = el('tr');
    toCells(item).forEach(c => tr.append(el('td', c)));
    body.append(tr);
  });
}

function fmt(d) { return d ? new Date(d).toLocaleDateString('th-TH', { dateStyle: 'medium' }) : '-'; }

function badge(label, type) {
  const s = el('span', label);
  s.className = 'badge ' + type;
  return s;
}

function show(message, isError) {
  const box = document.getElementById('msg');
  box.textContent = message;
  box.className = isError ? 'error' : 'success';
}

// ทำงานพร้อมแสดงข้อความ error และกันกดปุ่มซ้ำ
async function run(task, button) {
  if (button) button.disabled = true;
  try { await task(); }
  catch (err) { show(err.message, true); }
  finally { if (button) button.disabled = false; }
}

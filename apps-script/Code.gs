// ระบบยืม-คืนหนังสือ (หลังบ้าน) วางไฟล์นี้ทั้งหมดใน Apps Script ของชีต
const LOAN_DAYS = 7;
const HEADERS = {
  Members: ['member_id', 'name', 'email', 'password_hash', 'salt', 'role', 'created_at'],
  Books: ['book_id', 'title', 'author', 'category', 'status'],
  Loans: ['loan_id', 'book_id', 'member_id', 'borrow_date', 'due_date', 'return_date']
};

// กด Run ฟังก์ชันนี้ 1 ครั้ง เพื่อสร้างแท็บและหนังสือตัวอย่าง
function setup() {
  const ss = SpreadsheetApp.getActive();
  Object.keys(HEADERS).forEach(name => {
    const sh = ss.getSheetByName(name) || ss.insertSheet(name);
    if (sh.getLastRow() === 0) sh.appendRow(HEADERS[name]);
  });
  const books = ss.getSheetByName('Books');
  if (books.getLastRow() === 1) {
    [['B001', 'การเขียนโปรแกรมเบื้องต้น', 'สมชาย ใจดี', 'คอมพิวเตอร์'],
     ['B002', 'ฐานข้อมูลเบื้องต้น', 'สมหญิง รักเรียน', 'คอมพิวเตอร์'],
     ['B003', 'คณิตศาสตร์ในชีวิตประจำวัน', 'วิชัย คิดเลข', 'คณิตศาสตร์'],
     ['B004', 'วิทยาศาสตร์รอบตัว', 'มานี ช่างสังเกต', 'วิทยาศาสตร์'],
     ['B005', 'ภาษาอังกฤษพื้นฐาน', 'ปิติ พูดเก่ง', 'ภาษา']
    ].forEach(b => books.appendRow(b.concat('available')));
  }
}

function doGet() {
  return json({ ok: true, data: 'API พร้อมใช้งาน' });
}

function doPost(e) {
  try {
    const req = JSON.parse(e.postData.contents);
    const publicActions = { register: register, login: login };
    const memberActions = { listBooks: listBooks, borrow: borrow, returnBook: returnBook, myLoans: myLoans };
    const adminActions = { listMembers: listMembers, addBook: addBook, listBorrowed: listBorrowed };

    if (publicActions.hasOwnProperty(req.action)) {
      return json({ ok: true, data: publicActions[req.action](req) });
    }
    const raw = CacheService.getScriptCache().get(String(req.token));
    if (!raw) return json({ ok: false, code: 'AUTH', error: 'กรุณาเข้าสู่ระบบใหม่' });
    const user = JSON.parse(raw);
    let fn = null;
    if (memberActions.hasOwnProperty(req.action)) fn = memberActions[req.action];
    else if (user.role === 'admin' && adminActions.hasOwnProperty(req.action)) fn = adminActions[req.action];
    if (!fn) throw new Error('ไม่มีสิทธิ์ใช้งาน');
    return json({ ok: true, data: fn(req, user) });
  } catch (err) {
    return json({ ok: false, error: err.message });
  }
}

/* ---------- ตัวช่วย ---------- */
function json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
function sheet(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
  if (!sh) throw new Error('ไม่พบแท็บ ' + name + ' กรุณารันฟังก์ชัน setup ก่อน');
  return sh;
}
// อ่านทั้งแท็บเป็นรายการ object และจำเลขแถวไว้ใน _row
function readAll(name) {
  const values = sheet(name).getDataRange().getValues();
  return values.slice(1).map((r, i) => {
    const o = { _row: i + 2 };
    HEADERS[name].forEach((h, c) => o[h] = r[c]);
    return o;
  });
}
// ใส่ ' นำหน้า ให้ชีตเก็บเป็นข้อความ ไม่กลายเป็นสูตร
function text(v) { return "'" + v; }
function clean(v, label) {
  const s = String(v === undefined || v === null ? '' : v).trim();
  if (!s) throw new Error('กรุณากรอก' + label);
  if (s.length > 200) throw new Error(label + 'ยาวเกินไป');
  return s;
}
function hash(password, salt) {
  const bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + password, Utilities.Charset.UTF_8);
  return Utilities.base64Encode(bytes);
}
function withLock(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const result = fn();
    SpreadsheetApp.flush();
    return result;
  } finally {
    lock.releaseLock();
  }
}

/* ---------- สมาชิก ---------- */
function register(req) {
  const name = clean(req.name, 'ชื่อ');
  const email = clean(req.email, 'อีเมล').toLowerCase();
  const password = String(req.password || '');
  if (password.length < 6) throw new Error('รหัสผ่านต้องมีอย่างน้อย 6 ตัวอักษร');
  return withLock(() => {
    if (readAll('Members').some(m => String(m.email) === email)) throw new Error('อีเมลนี้สมัครแล้ว');
    const salt = Utilities.getUuid();
    sheet('Members').appendRow([Utilities.getUuid(), text(name), text(email), text(hash(password, salt)), salt, 'member', new Date()]);
    return true;
  });
}

function login(req) {
  const email = String(req.email || '').trim().toLowerCase();
  const m = readAll('Members').find(x => String(x.email) === email);
  if (!m || hash(String(req.password || ''), m.salt) !== m.password_hash) throw new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
  const user = { id: m.member_id, name: String(m.name), role: String(m.role).trim() };
  const token = Utilities.getUuid();
  CacheService.getScriptCache().put(token, JSON.stringify(user), 21600); // 6 ชั่วโมง
  return { token: token, name: user.name, role: user.role };
}

/* ---------- ยืม-คืน ---------- */
function listBooks() {
  return readAll('Books').filter(b => b.book_id !== '').map(b => ({
    id: String(b.book_id), title: String(b.title), author: String(b.author),
    category: String(b.category), status: b.status
  }));
}

function borrow(req, user) {
  return withLock(() => {
    const book = readAll('Books').find(b => String(b.book_id) === String(req.bookId));
    if (!book) throw new Error('ไม่พบหนังสือ');
    if (book.status !== 'available') throw new Error('หนังสือถูกยืมแล้ว');
    const now = new Date();
    const due = new Date(now.getTime() + LOAN_DAYS * 24 * 60 * 60 * 1000);
    sheet('Loans').appendRow([Utilities.getUuid(), text(book.book_id), user.id, now, due, '']);
    sheet('Books').getRange(book._row, 5).setValue('borrowed');
    return { dueDate: due.toISOString() };
  });
}

function returnBook(req, user) {
  return withLock(() => {
    const loan = readAll('Loans').find(l => l.loan_id === req.loanId && l.member_id === user.id && !l.return_date);
    if (!loan) throw new Error('ไม่พบรายการยืม');
    sheet('Loans').getRange(loan._row, 6).setValue(new Date());
    const book = readAll('Books').find(b => String(b.book_id) === String(loan.book_id));
    if (book) sheet('Books').getRange(book._row, 5).setValue('available');
    return true;
  });
}

function loanView(l, books) {
  const b = books.find(x => String(x.book_id) === String(l.book_id));
  return {
    loanId: l.loan_id, bookId: String(l.book_id), title: b ? String(b.title) : '(ไม่พบหนังสือ)',
    borrowDate: l.borrow_date, dueDate: l.due_date, returnDate: l.return_date || null
  };
}

function myLoans(req, user) {
  const books = readAll('Books');
  return readAll('Loans').filter(l => l.member_id === user.id).map(l => loanView(l, books)).reverse();
}

/* ---------- ผู้ดูแลระบบ ---------- */
function listMembers() {
  return readAll('Members').map(m => ({
    name: String(m.name), email: String(m.email), role: m.role, createdAt: m.created_at
  }));
}

function addBook(req) {
  const id = clean(req.bookId, 'รหัสหนังสือ');
  const title = clean(req.title, 'ชื่อหนังสือ');
  const author = clean(req.author, 'ผู้แต่ง');
  const category = clean(req.category, 'หมวดหมู่');
  return withLock(() => {
    if (readAll('Books').some(b => String(b.book_id) === id)) throw new Error('รหัสหนังสือนี้มีแล้ว');
    sheet('Books').appendRow([text(id), text(title), text(author), text(category), 'available']);
    return true;
  });
}

function listBorrowed() {
  const books = readAll('Books');
  const members = readAll('Members');
  return readAll('Loans').filter(l => !l.return_date).map(l => {
    const m = members.find(x => x.member_id === l.member_id);
    return Object.assign(loanView(l, books), { member: m ? String(m.name) : '-' });
  });
}

/* Admin portal (HEM team). */
'use strict';

/* ---------------- access rights ----------------
   S.aMe.rights = { module: ['view', 'add', 'edit', 'delete', 'export'] } for the logged-in admin.
   The server checks every call again; the pages only hide what the admin cannot use. */
function can(mod, act) {
  if (mod === 'account') return true;
  var r = S.aMe && S.aMe.rights && S.aMe.rights[mod];
  return !!(r && r.indexOf(act || 'view') >= 0);
}
/* Vendor code chip (HSV00012). Links to the vendor's page for admins who can open Vendors. */
function vcode(code, id) {
  if (!code) return '';
  return id && (can('vendors') || can('vendor-approval')) ? '<a class="vcode" href="#a-vendors/' + id + '" title="Open vendor">' + esc(code) + '</a>' : '<span class="vcode">' + esc(code) + '</span>';
}
/* "HSV00012 Shop name" with the shop name linked too. */
function vendorCell(name, code, id) {
  if (!name) return '<span class="muted">—</span>';
  var n = id && can('vendors') ? '<a href="#a-vendors/' + id + '">' + esc(name) + '</a>' : esc(name);
  return vcode(code, id) + ' ' + n;
}
function canExport(mod) { return can('reports', 'export') || can(mod, 'export'); }
function firstAdminScreen() {
  for (var i = 0; i < ADMIN_MENU.length; i++)
    for (var j = 0; j < ADMIN_MENU[i][1].length; j++) if (can(ADMIN_MENU[i][1][j][0].slice(2))) return ADMIN_MENU[i][1][j][0];
  return 'a-account';
}
/* Every admin screen: reads my rights and the to-do counts first, then draws the screen
   (or a "no access" note). mod = the screen's module, e.g. 'vendors'. */
function adminView(mod, fn) {
  return function (arg, q) {
    return api('GET', '/api/admin/me').then(function (me) {
      S.aMe = me; S.aCounts = me.todo;
      if (!can(mod)) {
        if (mod === 'dash') { setTimeout(function () { go(firstAdminScreen()); }); return '<div class="boot"><span>Opening…</span></div>'; }
        return workShell('a', 'a-' + mod, 'No access', '', '<div class="card empty">' + I('lock') + '<b>You do not have access to this screen</b><span>Ask a full-access admin to give you access.</span><a class="btn primary" href="#' + firstAdminScreen() + '">Go to my screens</a></div>');
      }
      return fn(arg, q);
    });
  };
}
/* Link that downloads a report as an Excel file. */
function xlsUrl(key, from, to) { return '/api/admin/reports/run/' + key + '/excel' + (from ? '?from=' + from + '&to=' + (to || today()) : ''); }
function xlsBtn(key, mod, label, from, to) {
  return canExport(mod) ? '<a class="btn line" href="' + xlsUrl(key, from, to) + '">' + I('download') + ' ' + (label || 'Excel') + '</a>' : '';
}
function ordersTable(rows, link) {
  if (!rows.length) return '<div class="card empty">' + I('box') + '<b>No orders here</b></div>';
  return '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Order</th><th>Student</th><th>Items</th><th>PIN</th><th class="r">Amount</th><th>Vendor</th><th>Status</th></tr></thead><tbody>' +
    rows.map(function (r, srI) {
      var href = link === false ? '' : (link || (can('tracking') ? 'a-tracking' : ''));
      return '<tr class="' + (S.aPick === r.id ? 'hl' : '') + '"><td class="sr num">' + (srI + 1) + '</td><td>' + (href ? '<a href="#' + href + '/' + r.id + '"><b>' + esc(r.orderNo) + '</b></a>' : '<b>' + esc(r.orderNo) + '</b>') + '<div class="tiny muted">' + when(r.placedAt) + '</div></td>' +
        '<td><b>' + esc(r.studentName) + '</b><div class="tiny muted">' + esc([r.studentClass, r.school].filter(Boolean).join(' · ')) + '</div></td><td class="small">' + esc(r.items) + '</td><td>' + esc(r.pincode) + '</td>' +
        '<td class="r num">' + rs(r.amount) + '</td><td class="small">' + vendorCell(r.vendorName, r.vendorCode, r.vendorId) + '</td><td>' + statusPill(r.status) + '</td></tr>';
    }).join('') + '</tbody></table></div>';
}
function kfmt(v) { return v >= 1000 ? (v / 1000) + 'k' : v; }
/* json_agg columns can arrive as text; turn them into lists. */
function arr(x) { if (!x) return []; if (typeof x === 'string') { try { return JSON.parse(x) || []; } catch (e) { return []; } } return x; }
function fixLists(rows, key) { rows.forEach(function (r) { r[key] = arr(r[key]); }); return rows; }

/* ---------------- dashboard ---------------- */
VIEWS['a-dash'] = adminView('dash', function () {
  return api('GET', '/api/admin/dashboard').then(function (d) {
    var k = d.kpi, t = S.aCounts || {}, todo = [];
    if (t.to_verify) todo.push(['clip', t.to_verify + ' new order' + (t.to_verify > 1 ? 's' : '') + ' to verify', 'Check student, payment, stock and address', '#a-verify', 'Verify']);
    if (t.to_assign) todo.push(['pin', t.to_assign + ' order' + (t.to_assign > 1 ? 's' : '') + ' to give to a vendor', 'Match by PIN code', '#a-assign', 'Assign']);
    if (t.vendors_pending) todo.push(['shield', t.vendors_pending + ' vendor' + (t.vendors_pending > 1 ? 's' : '') + ' waiting for approval', 'Check documents and service area', '#a-vendor-approval', 'Review']);
    if (t.products_pending) todo.push(['bag', t.products_pending + ' product' + (t.products_pending > 1 ? 's' : '') + ' waiting for approval', 'New products and price changes', '#a-products', 'Review']);
    if (t.invoices_submitted) todo.push(['file', t.invoices_submitted + ' invoice' + (t.invoices_submitted > 1 ? 's' : '') + ' to check', 'From vendors, for delivered orders', '#a-invoices', 'Check']);
    if (t.invoices_to_pay) todo.push(['bank', t.invoices_to_pay + ' approved invoice' + (t.invoices_to_pay > 1 ? 's' : '') + ' to pay', 'Record the bank payment', '#a-payments', 'Pay']);
    var m = d.months;
    return workShell('a', 'a-dash', 'Store dashboard', new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + ' · all schools',
      '<div class="kpis">' + kpi('gift', 'plum', num(k.redeemed_month), 'Points redeemed this month', '= ' + rs(k.redeemed_month * d.pointValue)) + kpi('box', 'blue', num(k.orders_month), 'Orders this month') +
        kpi('users', 'sun', num(k.students), 'Students using the store', num(k.points_earned_known) + ' pts earned (last seen)') + kpi('rupee', 'green', rs(Number(k.payable) + Number(k.not_invoiced)), 'Payable to vendors', rs(k.not_invoiced) + ' not invoiced yet') + '</div>' +
      '<div class="cols"><div class="card"><div class="card-head"><div><h3>Points redeemed and orders</h3><p class="small muted">Last 6 months</p></div>' + (can('reports') ? '<a class="btn sm line" href="#a-reports">Reports ' + I('chev') + '</a>' : '') + '</div>' +
        barChart(m.map(function (x) { return x.label; }), [{ name: 'Points redeemed', color: '#6B2FA8', values: m.map(function (x) { return x.redeemed; }) }], { fmt: kfmt, label: 'Points redeemed per month' }) + '</div>' +
      '<div class="card"><div class="card-head"><h3>Needs your action</h3><span class="pill pink">' + todo.length + '</span></div>' +
        (todo.length ? '<div class="stack" style="gap:10px">' + todo.map(function (x) {
          return '<div class="row" style="flex-wrap:nowrap;padding:10px;border:1px solid var(--line);border-radius:12px"><span class="ic plum" style="width:38px;height:38px;border-radius:11px;display:grid;place-items:center;flex:0 0 auto">' + I(x[0]) + '</span><div class="grow small"><b>' + x[1] + '</b><div class="muted">' + x[2] + '</div></div><a class="btn sm primary" href="' + x[3] + '">' + x[4] + '</a></div>';
        }).join('') + '</div>' : '<div class="ok-box">' + I('check') + 'All done. Nothing is waiting.</div>') + '</div></div>' +
      '<div class="card"><div class="card-head"><h3>Latest orders</h3>' + (can('tracking') ? '<a class="btn sm line" href="#a-tracking">All orders</a>' : '') + '</div>' + ordersTable(d.latest) + '</div>');
  });
});

/* ---------------- points configuration ---------------- */
VIEWS['a-points'] = adminView('points', function () {
  return api('GET', '/api/admin/settings').then(function (j) {
    var s = j.settings, ro = can('points', 'edit') ? '' : ' disabled';
    var names = { point_value: 'Value of 1 point', min_redeem: 'Minimum points to redeem', max_redeem_per_month: 'Maximum redeem per month', store_open: 'Store open', delivery_days: 'Delivery time' };
    return workShell('a', 'a-points', 'Points configuration', 'Rules for redeeming and spending points. Students earn points in HEM Virtues and can redeem any number of them.',
      '<div class="cols"><form class="card" data-submit="saveCfg" novalidate><h3>Redeeming and spending</h3>' +
        '<div class="setting"><div><b>Value of 1 point (₹)</b><div class="small muted">Shopping money a student gets for one point</div></div><input class="input num" id="cfgPv" inputmode="decimal" value="' + s.pointValue + '"' + ro + '></div>' +
        '<input type="hidden" id="cfgMin" value="' + s.minRedeem + '">' +
        '<div class="setting"><div><b>Maximum redeem per month</b><div class="small muted">Per student, to keep spending steady</div></div><input class="input num" id="cfgMax" inputmode="numeric" value="' + s.maxRedeemPerMonth + '"' + ro + '></div>' +
        '<div class="setting"><div><b>Delivery time shown to students</b><div class="small muted">Free delivery, paid by HEM</div></div><input class="input" id="cfgDays" value="' + esc(s.deliveryDays) + '"' + ro + '></div>' +
        '<div class="setting"><div><b>Store open for students</b><div class="small muted">When off, students can look but not redeem or order</div></div><label class="switch-box"><input type="checkbox" id="cfgOpen"' + (s.storeOpen ? ' checked' : '') + ro + '><span class="switch' + (s.storeOpen ? '' : ' off') + '"></span></label></div>' +
        (ro ? '<div class="info-box" style="margin-top:12px">' + I('lock') + '<span>You can see these rules but not change them.</span></div>'
          : '<div class="row" style="margin-top:12px"><button class="btn primary" type="submit">' + I('check') + ' Save changes</button><span class="small muted">Changes apply from the next redemption. Every change is logged.</span></div>') + '</form>' +
      '<div class="stack"><div class="card"><h3>Example</h3><div class="convert" style="margin-top:12px"><div class="cv"><b class="num" style="color:#8A5A00">100</b><span class="small"><b>points</b></span></div><div class="arrow">' + I('arrow') + '</div><div class="cv"><b class="num" style="color:var(--leaf)">' + rs(100 * s.pointValue) + '</b><span class="small"><b>to shop</b></span></div></div></div>' +
        '<div class="card small"><h3>Change log</h3>' + (j.log.length ? '<ul class="ticks" style="margin-top:8px">' + j.log.map(function (l) {
          return '<li>' + I('clock') + when(l.changed_at) + ' · ' + esc(names[l.key] || l.key) + ' ' + esc(l.old_value || '—') + ' → ' + esc(l.new_value) + ' (' + esc(l.changed_by || '') + ')</li>';
        }).join('') + '</ul>' : '<p class="muted" style="margin-top:8px">No changes yet.</p>') + '</div></div></div>');
  });
});
document.addEventListener('change', function (e) { if (e.target.id === 'cfgOpen') e.target.nextElementSibling.classList.toggle('off', !e.target.checked); });
ACT.saveCfg = function (btn) {
  busy(btn, api('POST', '/api/admin/settings', { pointValue: Number(val('cfgPv')), minRedeem: Number(val('cfgMin')), maxRedeemPerMonth: Number(val('cfgMax')), deliveryDays: val('cfgDays'), storeOpen: document.getElementById('cfgOpen').checked })
    .then(function (j) { toast(j.message); render(); })).catch(function () { });
};

/* ---------------- student wallets ---------------- */
VIEWS['a-wallets'] = adminView('wallets', function (id) {
  var q = S.walletQ || '';
  return Promise.all([api('GET', '/api/admin/wallets?q=' + encodeURIComponent(q)), id ? api('GET', '/api/admin/wallets/' + id) : null]).then(function (r) {
    var j = r[0], one = r[1], t = j.totals;
    var detail = one ? '<div class="card stack"><div class="row" style="flex-wrap:nowrap"><div class="avatar pink">' + esc(initials(one.student.name)) + '</div><div><b>' + esc(one.student.name) + '</b><div class="small muted">ID ' + one.student.student_id + ' · ' + esc([one.student.standard ? 'Class ' + one.student.standard + (one.student.division ? ' – ' + one.student.division : '') : '', one.student.school].filter(Boolean).join(' · ')) + '</div></div></div>' +
      '<div class="bal-split" style="margin-top:0;grid-template-columns:repeat(3,1fr)"><div class="bal-box"><span>Earned (HEM Virtues)</span><b class="num">' + num(one.wallet.earned) + '</b></div><div class="bal-box" style="background:var(--plum-soft)"><span>Points left</span><b class="num">' + num(one.wallet.available) + '</b></div><div class="bal-box money"><span>Shopping money</span><b class="num">' + rs(one.wallet.money) + '</b></div></div>' +
      '<b class="small">Recent activity</b>' + (one.ledger.length ? '<table class="ledger small">' + one.ledger.slice(0, 8).map(function (l) {
        return '<tr><td class="muted">' + when(l.at) + '</td><td>' + esc(l.note || l.kind) + '</td><td class="num" style="text-align:right">' + (l.points ? '<span class="' + (l.points > 0 ? 'plus' : 'minus') + '">' + (l.points > 0 ? '+' : '') + l.points + ' pts</span>' : '') + (Number(l.money) ? '<div class="' + (l.money > 0 ? 'plus' : 'minus') + '">' + (l.money > 0 ? '+' : '−') + rs(Math.abs(l.money)) + '</div>' : '') + '</td></tr>';
      }).join('') + '</table>' : '<span class="small muted">Nothing yet.</span>') +
      (can('wallets', 'edit') ? '<form class="stack" data-submit="adjust" data-id="' + one.student.student_id + '" novalidate><b class="small">Adjust points</b><div class="grid2"><select class="input" id="adjSign" aria-label="Add or take away"><option value="1">Add points</option><option value="-1">Take away points</option></select><input class="input" id="adjPts" inputmode="numeric" placeholder="Points" aria-label="Points"></div>' +
      '<input class="input" id="adjReason" maxlength="200" placeholder="Reason (shown in the student\'s history)" aria-label="Reason"><button class="btn primary" type="submit">' + I('check') + ' Save adjustment</button></form>' : '') + '</div>'
      : '<div class="card empty">' + I('wallet') + '<b>Choose a student</b><span>See their points, shopping money and history.</span></div>';
    return workShell('a', 'a-wallets', 'Student wallets', num(t.students) + ' students · ' + num(t.redeemed) + ' points redeemed · ' + rs(t.money) + ' shopping money not spent yet',
      '<form class="toolbar" data-submit="walletSearch"><input class="input" id="wq" type="search" placeholder="Search name, ID, username or school" aria-label="Search students" value="' + esc(q) + '"><button class="btn line" type="submit">' + I('search') + ' Search</button></form>' +
      '<div class="cols"><div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Student</th><th class="r">Earned</th><th class="r">Redeemed</th><th class="r">Shopping money</th><th>Last activity</th></tr></thead><tbody>' +
      (j.students.length ? j.students.map(function (s, srI) {
        return '<tr class="' + (one && one.student.student_id === s.student_id ? 'hl' : '') + '"><td class="sr num">' + (srI + 1) + '</td><td><a href="#a-wallets/' + s.student_id + '"><b>' + esc(s.name) + '</b></a><div class="tiny muted">ID ' + s.student_id + ' · ' + esc([s.standard ? s.standard + (s.division ? ' – ' + s.division : '') : '', s.school].filter(Boolean).join(' · ')) + '</div></td>' +
          '<td class="r num"><b>' + num(s.earned) + '</b></td><td class="r num">' + num(s.redeemed) + ' pts</td><td class="r num">' + rs(s.money) + '</td><td class="small">' + when(s.last_at || s.last_seen_at) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="muted">No students found. Students appear here after they open the store once.</td></tr>') + '</tbody></table></div>' + detail + '</div>',
      xlsBtn('students', 'wallets', 'Students (Excel)', '2020-01-01') + xlsBtn('wallet', 'wallets', 'Transactions (Excel)', '2020-01-01'));
  });
});
ACT.walletSearch = function () { S.walletQ = val('wq'); render(); };
ACT.adjust = function (btn, id) {
  var pts = Number(val('adjPts')) * Number(val('adjSign'));
  busy(btn, api('POST', '/api/admin/wallets/' + id + '/adjust', { points: pts, reason: val('adjReason') }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};

/* ---------------- products ---------------- */
VIEWS['a-products'] = adminView('products', function (arg) {
  return api('GET', '/api/admin/products').then(function (j) {
    S.aProducts = j;
    var canAdd = can('products', 'add'), canEdit = can('products', 'edit'), canDel = can('products', 'delete');
    if (arg === 'new' || (arg && arg !== 'categories')) {
      var p = arg === 'new' ? null : j.products.filter(function (x) { return x.id === Number(arg); })[0];
      if (!(p ? canEdit : canAdd)) return workShell('a', 'a-products', 'No access', '', '<div class="card empty">' + I('lock') + '<b>You cannot ' + (p ? 'change' : 'add') + ' products</b><a class="btn line" href="#a-products">Back</a></div>');
      return workShell('a', 'a-products', p ? 'Edit product' : 'Add product', 'Products added or changed by HEM go live at once',
        '<div class="cols">' + productForm(p, j.categories, j.pointValue, { submit: 'aSaveProduct', admin: true, vendors: j.vendors, back: 'a-products', saveLabel: p ? 'Save' : 'Add product' }) +
        (p ? '<div class="stack"><div class="card small"><h3>Status</h3><div style="margin-top:8px">' + statusPill(p.status) + '</div>' + (p.vendor ? '<p class="muted" style="margin-top:8px">From ' + vendorCell(p.vendor, p.vendor_code, p.vendor_id) + '</p>' : '') + '</div>' +
          (canDel ? '<div class="card small"><h3>Delete</h3><p class="muted" style="margin:6px 0 10px">Only a product that was never ordered can be deleted. An ordered product can be hidden.</p><button class="btn danger sm" data-act="delProduct" data-id="' + p.id + '">' + I('trash') + ' Delete product</button></div>' : '') + '</div>' : '<div></div>') + '</div>');
    }
    var pend = j.products.filter(function (p) { return p.status === 'Pending'; });
    var f = S.aProdFilter || 'all';
    var list = j.products.filter(function (p) { return f === 'all' || p.status === f || (f === 'low' && p.stock < 10); });
    return workShell('a', 'a-products', 'Products', j.products.filter(function (p) { return p.status === 'Live'; }).length + ' live · ' + pend.length + ' waiting for approval · ' + j.products.filter(function (p) { return p.stock === 0; }).length + ' out of stock',
      (pend.length ? '<div class="card" style="border:2px solid var(--sun)"><div class="card-head"><h3>' + I('clock') + ' Waiting for approval</h3><span class="pill sun">' + pend.length + '</span></div><div class="stack" style="gap:10px">' +
        pend.map(function (p) {
          return '<div class="row between" style="flex-wrap:wrap;border:1px solid var(--line);border-radius:12px;padding:10px">' + cellProd(p) +
            '<div class="small"><b>' + (p.vendor ? vendorCell(p.vendor, p.vendor_code, p.vendor_id) : 'HEM') + '</b><div class="muted">' + rs(p.price) + ' · ' + Math.ceil(p.price / j.pointValue - 1e-9) + ' points' + (p.mrp ? ' · MRP ' + rs(p.mrp) : '') + ' · Age ' + esc(p.age_group) + ' · stock ' + p.stock + '</div>' + (p.about ? '<div class="muted">' + esc(p.about) + '</div>' : '') + '</div>' +
            (canEdit ? '<div class="row"><a class="btn line sm" href="#a-products/' + p.id + '">' + I('edit') + ' Edit</a><button class="btn danger sm" data-act="reviewProduct" data-id="' + p.id + '" data-action="reject">' + I('x') + ' Reject</button><button class="btn green sm" data-act="reviewProduct" data-id="' + p.id + '" data-action="approve">' + I('check') + ' Approve</button></div>' : '<span class="pill gray">View only</span>') + '</div>';
        }).join('') + '</div></div>' : '') +
      '<div class="filters">' + [['all', 'All'], ['Live', 'Live'], ['Pending', 'Waiting'], ['Hidden', 'Hidden'], ['Rejected', 'Rejected'], ['low', 'Low / out of stock']].map(function (x) { return '<button class="chip' + (f === x[0] ? ' on' : '') + '" data-act="aProdFilter" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      (list.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Product</th><th>Vendor</th><th class="r">Price</th><th class="r">Points</th><th class="r">Stock</th><th class="r">Sold this month</th><th>Status</th><th></th></tr></thead><tbody>' +
      list.map(function (p, srI) {
        return '<tr><td class="sr num">' + (srI + 1) + '</td><td>' + cellProd(p) + '</td><td class="small">' + (p.vendor ? vendorCell(p.vendor, p.vendor_code, p.vendor_id) : 'HEM') + '</td><td class="r num"><b>' + rs(p.price) + '</b></td><td class="r num">' + Math.ceil(p.price / j.pointValue - 1e-9) + '</td><td class="r num">' + p.stock + '</td><td class="r num">' + p.sold_month + '</td>' +
          '<td>' + (p.stock === 0 ? '<span class="pill red">Out of stock</span>' : p.status === 'Live' && p.stock < 10 ? '<span class="pill orange">Low stock</span>' : statusPill(p.status)) + '</td><td class="r" style="white-space:nowrap">' +
          (canEdit ? '<a class="btn sm line" href="#a-products/' + p.id + '" title="Edit">' + I('edit') + '</a> ' +
            (p.status === 'Live' ? '<button class="btn sm line" data-act="reviewProduct" data-id="' + p.id + '" data-action="hide" title="Hide from students">' + I('eye') + '</button> ' : p.status === 'Hidden' ? '<button class="btn sm line" data-act="reviewProduct" data-id="' + p.id + '" data-action="show">Show</button> ' : '') : '') +
          (canDel ? '<button class="btn sm danger" data-act="delProduct" data-id="' + p.id + '" title="Delete">' + I('trash') + '</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="card empty">' + I('bag') + '<b>No products here</b></div>') +
      '<div class="card"><div class="card-head"><h3>Categories</h3></div><div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Category</th><th class="r">Products</th><th>Active</th><th></th></tr></thead><tbody>' +
        j.categories.map(function (c, srI) {
          return '<tr><td class="sr num">' + (srI + 1) + '</td><td><span class="pill" style="background:' + c.tint + ';color:' + c.color + '">' + esc(c.name) + '</span> <span class="hi small">' + esc(c.name_hi || '') + '</span></td><td class="r num">' + c.products + '</td><td>' +
            (canEdit ? '<button class="btn sm ' + (c.is_active ? 'line' : 'green') + '" data-act="toggleCategory" data-id="' + c.id + '">' + (c.is_active ? 'Yes · switch off' : 'No · switch on') + '</button>' : (c.is_active ? '<span class="pill green">Yes</span>' : '<span class="pill gray">No</span>')) + '</td>' +
            '<td class="r">' + (canDel && !c.products ? '<button class="btn sm danger" data-act="delCategory" data-id="' + c.id + '" title="Delete category">' + I('trash') + '</button>' : '') + '</td></tr>';
        }).join('') +
        '</tbody></table></div>' + (canAdd ? '<form class="row" data-submit="addCategory" style="margin-top:12px" novalidate><input class="input" id="catName" placeholder="New category name" maxlength="60" style="max-width:240px"><input class="input" id="catHi" placeholder="Hindi name (optional)" style="max-width:220px"><input class="input" id="catColor" type="color" value="#6B2FA8" aria-label="Colour" style="width:56px;padding:4px"><select class="input" id="catArt" style="max-width:160px">' + ART_NAMES.map(function (a) { return '<option>' + a + '</option>'; }).join('') + '</select><button class="btn primary" type="submit">' + I('plus') + ' Add category</button></form>' : '') + '</div>',
      xlsBtn('stock', 'products', 'Stock report (Excel)', today().slice(0, 8) + '01') + (canAdd ? '<a class="btn primary" href="#a-products/new">' + I('plus') + ' Add product</a>' : ''));
  });
});
ACT.aProdFilter = function (el, f) { S.aProdFilter = f; render(); };
ACT.aSaveProduct = function (btn, id) {
  var err = document.getElementById('pError'); err.hidden = true;
  busy(btn, api('POST', '/api/admin/products' + (id ? '/' + id : ''), productData()).then(function (j) { toast(j.message); go('a-products'); })
    .catch(function (e) { err.textContent = e.message; err.hidden = false; throw e; })).catch(function () { });
};
ACT.reviewProduct = function (btn, id) {
  var action = btn.getAttribute('data-action'), note = null;
  if (action === 'reject') { note = prompt('Why is it rejected? (the vendor sees this)'); if (note == null) return; }
  busy(btn, api('POST', '/api/admin/products/' + id + '/review', { action: action, note: note }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};
ACT.delProduct = function (btn, id) {
  if (!confirm('Delete this product for good? (A product that was ever ordered cannot be deleted; hide it instead.)')) return;
  busy(btn, api('DELETE', '/api/admin/products/' + id).then(function (j) { toast(j.message); go('a-products'); })).catch(function () { });
};
ACT.addCategory = function (btn) {
  busy(btn, api('POST', '/api/admin/categories', { name: val('catName'), nameHi: val('catHi'), color: val('catColor'), art: val('catArt'), isActive: true }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};
ACT.toggleCategory = function (btn, id) {
  var c = S.aProducts.categories.filter(function (x) { return x.id === Number(id); })[0];
  busy(btn, api('POST', '/api/admin/categories', { id: c.id, name: c.name, nameHi: c.name_hi, color: c.color, art: c.art, isActive: !c.is_active }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};
ACT.delCategory = function (btn, id) {
  if (!confirm('Delete this category?')) return;
  busy(btn, api('DELETE', '/api/admin/categories/' + id).then(function (j) { toast(j.message); render(); })).catch(function () { });
};

/* ---------------- vendors ---------------- */
var DOC_TYPES = ['GST certificate', 'PAN card', 'Cancelled cheque', 'Shop photo'];
function docUrl(vid, did) { return '/api/admin/vendors/' + vid + '/documents/' + did; }
/* The four documents a shop uploads: a picture for photos, a PDF tile for PDFs, open / download / replace. */
function vendorDocs(vid, docs, upload) {
  var have = {}; (docs || []).forEach(function (d) { have[d.type] = d; });
  return '<div class="doc-grid">' + DOC_TYPES.map(function (t) {
    var d = have[t], url = d ? docUrl(vid, d.id) : '';
    var pdf = d && (d.is_pdf === true || d.isPdf === true || /\.pdf$/i.test(d.original || ''));
    return '<div class="doc-tile' + (d ? '' : ' missing') + '"><div class="doc-pic">' +
      (d ? (pdf ? '<a href="' + url + '" target="_blank" rel="noopener" class="pdf">' + I('file') + '<b>PDF</b></a>' : '<a href="' + url + '" target="_blank" rel="noopener"><img src="' + url + '" alt="' + esc(t) + '" loading="lazy"></a>') : I('x')) + '</div>' +
      '<div class="small"><b>' + esc(t) + '</b><div class="tiny muted">' + (d ? (d.uploaded_at ? 'Uploaded ' + when(d.uploaded_at) : 'Uploaded') + (d.original ? ' · ' + esc(d.original) : '') : 'Missing') + '</div></div>' +
      '<div class="row" style="gap:6px">' + (d ? '<a class="btn sm line" href="' + url + '" target="_blank" rel="noopener">' + I('eye') + ' Open</a><a class="btn sm line" href="' + url + '" download>' + I('download') + '</a>' : '<span class="pill red">Missing</span>') +
      (upload ? '<label class="btn sm line" title="' + (d ? 'Replace' : 'Upload') + '">' + I('upload') + (d ? '' : ' Upload') + '<input type="file" hidden accept="' + (t === 'Shop photo' ? 'image/jpeg,image/png,image/webp' : 'application/pdf,image/jpeg,image/png,image/webp') + '" data-change="vendorDocUpload" data-id="' + vid + '" data-type="' + esc(t) + '"></label>' : '') + '</div></div>';
  }).join('') + '</div>';
}
ACT.vendorDocUpload = function (el, vid) {
  if (!el.files || !el.files[0]) return;
  var fd = new FormData(); fd.append('Type', el.getAttribute('data-type')); fd.append('File', el.files[0]);
  busy(null, api('POST', '/api/admin/vendors/' + vid + '/documents', fd).then(function (j) { toast(j.message); render(); })).catch(function () { });
};
function vendorKv(v, full) {
  return '<dl class="kv"><dt>Owner</dt><dd>' + esc(v.owner_name) + '</dd><dt>Contact</dt><dd><a href="tel:' + esc(v.phone) + '">' + esc(v.phone) + '</a> · <a href="mailto:' + esc(v.email) + '">' + esc(v.email) + '</a></dd>' +
    '<dt>Address</dt><dd>' + esc(v.address) + ', ' + esc(v.city) + (v.state ? ', ' + esc(v.state) : '') + (v.pincode ? ' – ' + esc(v.pincode) : '') + '</dd><dt>Sells</dt><dd>' + esc(v.categories) + '</dd>' +
    '<dt>Delivers to</dt><dd>PIN ' + v.pin_from + ' – ' + v.pin_to + ' · ' + esc(v.delivery_days) + '</dd>' +
    '<dt>GSTIN</dt><dd class="num">' + esc(v.gstin) + '</dd><dt>PAN</dt><dd class="num">' + esc(v.pan) + '</dd>' +
    '<dt>Bank</dt><dd>' + esc(v.bank_name) + '<div class="num">' + (full ? 'A/c ' + esc(v.bank_account) : '•••• ' + esc(v.account_last4)) + ' · IFSC ' + esc(v.bank_ifsc) + '</div></dd></dl>';
}
VIEWS['a-vendor-approval'] = adminView('vendor-approval', function () {
  return api('GET', '/api/admin/vendors').then(function (j) {
    fixLists(j.vendors, 'documents');
    var list = j.vendors.filter(function (v) { return v.status === 'Pending'; });
    var rejected = j.vendors.filter(function (v) { return v.status === 'Rejected'; });
    var canEdit = can('vendor-approval', 'edit'), canDel = can('vendor-approval', 'delete') || can('vendors', 'delete');
    return workShell('a', 'a-vendor-approval', 'Vendor approval', 'Check documents and service area before a shop goes live',
      (list.length ? '<div class="cols even">' + list.map(function (v) {
        return '<div class="card stack"><div class="row between"><div class="row" style="flex-wrap:nowrap"><div class="avatar green">' + esc(initials(v.business_name)) + '</div><div><b>' + esc(v.business_name) + '</b> ' + vcode(v.vendor_code, v.id) + '<div class="small muted">' + esc(v.owner_name) + ' · ' + esc(v.city) + '</div></div></div><span class="pill sun">Applied ' + when(v.applied_at) + '</span></div>' +
          vendorKv(v) + vendorDocs(v.id, v.documents, canEdit) +
          '<div class="row"><a class="btn line" href="#a-vendors/' + v.id + '">' + I('eye') + ' Full details</a>' +
          (canEdit ? '<button class="btn danger" data-act="reviewVendor" data-id="' + v.id + '" data-action="reject">' + I('x') + ' Reject</button><button class="btn green" data-act="reviewVendor" data-id="' + v.id + '" data-action="approve" ' + ((v.documents || []).length < 4 ? 'disabled title="Documents missing"' : '') + '>' + I('check') + ' Approve</button>' : '') +
          (canDel ? '<button class="btn sm line" data-act="delVendor" data-id="' + v.id + '" title="Delete application">' + I('trash') + '</button>' : '') + '</div></div>';
      }).join('') + '</div>' : '<div class="card empty">' + I('shield') + '<b>No applications waiting</b><span>New shops appear here after they register.</span></div>') +
      (rejected.length ? '<div class="card"><div class="card-head"><h3>Rejected applications</h3><span class="pill gray">' + rejected.length + '</span></div><div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Shop</th><th>Applied</th><th>Reason</th><th></th></tr></thead><tbody>' +
        rejected.map(function (v, srI) {
          return '<tr><td class="sr num">' + (srI + 1) + '</td><td>' + vcode(v.vendor_code, v.id) + ' <a href="#a-vendors/' + v.id + '"><b>' + esc(v.business_name) + '</b></a><div class="tiny muted">' + esc(v.owner_name) + ' · ' + esc(v.city) + '</div></td><td class="small">' + when(v.applied_at) + '</td><td class="small">' + esc(v.review_note || '') + '</td>' +
            '<td class="r" style="white-space:nowrap">' + (canEdit ? '<button class="btn sm green" data-act="reviewVendor" data-id="' + v.id + '" data-action="approve">Approve</button> ' : '') + (canDel ? '<button class="btn sm danger" data-act="delVendor" data-id="' + v.id + '" title="Delete">' + I('trash') + '</button>' : '') + '</td></tr>';
        }).join('') + '</tbody></table></div></div>' : ''));
  });
});
ACT.reviewVendor = function (btn, id) {
  var action = btn.getAttribute('data-action'), note = null;
  if (action === 'reject' || action === 'suspend') { note = prompt(action === 'reject' ? 'Why is the application rejected?' : 'Why is the shop paused?'); if (note == null) return; }
  busy(btn, api('POST', '/api/admin/vendors/' + id + '/review', { action: action, note: note }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};
ACT.delVendor = function (btn, id) {
  if (!confirm('Delete this shop and its documents for good? This cannot be undone.\n(A shop with orders or invoices cannot be deleted; pause it instead.)')) return;
  busy(btn, api('DELETE', '/api/admin/vendors/' + id).then(function (j) { toast(j.message); go(route().name === 'a-vendors' ? 'a-vendors' : 'a-vendor-approval'); })).catch(function () { });
};

VIEWS['a-vendors'] = adminView('vendors', function (arg) {
  var parts = String(arg || '').split('/');
  if (parts[0]) return vendorDetail(Number(parts[0]), parts[1] === 'edit');
  return api('GET', '/api/admin/vendors').then(function (j) {
    fixLists(j.vendors, 'documents');
    var f = S.vendorFilter || 'all', q = (S.vendorQ || '').toLowerCase();
    var all = j.vendors;
    var list = all.filter(function (v) {
      return (f === 'all' || v.status === f) && (!q || [v.vendor_code, v.business_name, v.owner_name, v.city, v.email, v.phone, v.gstin, String(v.pin_from), String(v.pin_to)].join(' ').toLowerCase().indexOf(q) >= 0);
    });
    var count = function (st) { return all.filter(function (v) { return v.status === st; }).length; };
    return workShell('a', 'a-vendors', 'Vendors', count('Active') + ' active · ' + count('Suspended') + ' paused · ' + count('Pending') + ' waiting for approval · ' + count('Rejected') + ' rejected',
      '<div class="filters">' + [['all', 'All', all.length], ['Active', 'Active', count('Active')], ['Suspended', 'Paused', count('Suspended')], ['Pending', 'Waiting', count('Pending')], ['Rejected', 'Rejected', count('Rejected')]].map(function (x) {
        return '<button class="chip' + (f === x[0] ? ' on' : '') + '" data-act="vendorFilter" data-id="' + x[0] + '">' + x[1] + ' <span class="pill gray">' + x[2] + '</span></button>';
      }).join('') + '</div>' +
      '<form class="toolbar" data-submit="vendorSearch"><input class="input" id="vq" type="search" placeholder="Search vendor code, shop, owner, city, phone, GSTIN or PIN" aria-label="Search vendors" value="' + esc(S.vendorQ || '') + '"><button class="btn line" type="submit">' + I('search') + ' Search</button></form>' +
      (list.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Shop</th><th>GSTIN</th><th>Delivers to PIN</th><th class="r">Orders</th><th class="r">Delivered</th><th class="r">Avg days</th><th class="r">Live products</th><th class="r">Payable</th><th>Docs</th><th>Status</th><th></th></tr></thead><tbody>' +
      list.map(function (v, srI) {
        var docs = (v.documents || []).length;
        return '<tr><td class="sr num">' + (srI + 1) + '</td><td><a href="#a-vendors/' + v.id + '" class="row" style="flex-wrap:nowrap;text-decoration:none;color:inherit"><div class="avatar blue">' + esc(initials(v.business_name)) + '</div><div><span class="vcode">' + esc(v.vendor_code) + '</span> <b>' + esc(v.business_name) + '</b><div class="tiny muted">' + esc(v.owner_name) + ' · ' + esc(v.city) + ' · ' + esc(v.phone) + '</div></div></a></td>' +
          '<td class="small num">' + esc(v.gstin || '') + '</td><td class="num">' + v.pin_from + ' – ' + v.pin_to + '</td><td class="r num">' + v.orders + '</td><td class="r num">' + v.delivered + '</td><td class="r num">' + (v.avg_days == null ? '—' : v.avg_days) + '</td><td class="r num">' + v.live_products + '</td><td class="r num">' + rs(v.payable) + '</td>' +
          '<td>' + (docs >= 4 ? '<span class="pill green">' + docs + '/4</span>' : '<span class="pill red">' + docs + '/4</span>') + '</td><td>' + statusPill(v.status) + '</td>' +
          '<td class="r" style="white-space:nowrap"><a class="btn sm line" href="#a-vendors/' + v.id + '">' + I('eye') + ' View</a>' +
          (can('vendors', 'edit') && v.status === 'Active' ? ' <button class="btn sm line" data-act="reviewVendor" data-id="' + v.id + '" data-action="suspend">Pause</button>' : can('vendors', 'edit') && v.status === 'Suspended' ? ' <button class="btn sm green" data-act="reviewVendor" data-id="' + v.id + '" data-action="activate">Activate</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>' : '<div class="card empty">' + I('store') + '<b>No vendors here</b><span>New shops register on the vendor page and appear in Vendor Approval.</span></div>'),
      xlsBtn('vendors', 'vendors', 'Vendor list (Excel)'));
  });
});
ACT.vendorFilter = function (el, f) { S.vendorFilter = f; render(); };
ACT.vendorSearch = function () { S.vendorQ = val('vq'); render(); };

/* One shop: everything it gave at registration, its documents, products, orders, invoices and payments. */
function vendorDetail(id, editing) {
  return api('GET', '/api/admin/vendors/' + id).then(function (j) {
    var v = j.vendor, st = j.stats, canEdit = can('vendors', 'edit');
    var due = Number(st.not_invoiced) + Number(st.to_check) + Number(st.to_pay);
    var actions = '<a class="btn line" href="#' + (v.status === 'Pending' && !can('vendors') ? 'a-vendor-approval' : 'a-vendors') + '">' + I('back') + ' Back</a>';
    if (v.status === 'Pending' || v.status === 'Rejected') {
      if (can('vendor-approval', 'edit')) actions += (v.status === 'Pending' ? '<button class="btn danger" data-act="reviewVendor" data-id="' + v.id + '" data-action="reject">' + I('x') + ' Reject</button>' : '') + '<button class="btn green" data-act="reviewVendor" data-id="' + v.id + '" data-action="approve">' + I('check') + ' Approve</button>';
    } else if (canEdit) {
      actions += v.status === 'Active' ? '<button class="btn line" data-act="reviewVendor" data-id="' + v.id + '" data-action="suspend">Pause shop</button>' : '<button class="btn green" data-act="reviewVendor" data-id="' + v.id + '" data-action="activate">Activate</button>';
    }
    if (canEdit && !editing) actions += '<a class="btn primary" href="#a-vendors/' + v.id + '/edit">' + I('edit') + ' Edit details</a>';
    var canDel = j.canDelete && (can('vendors', 'delete') || (can('vendor-approval', 'delete') && (v.status === 'Pending' || v.status === 'Rejected')));
    if (canDel) actions += '<button class="btn danger" data-act="delVendor" data-id="' + v.id + '">' + I('trash') + ' Delete</button>';

    var head = '<div class="card row between"><div class="row" style="flex-wrap:nowrap"><div class="avatar blue" style="width:56px;height:56px;font-size:1.2rem">' + esc(initials(v.business_name)) + '</div><div><span class="vcode lg">' + esc(v.vendor_code) + '</span><h2 style="margin:0">' + esc(v.business_name) + '</h2>' +
      '<div class="small muted">' + esc(v.owner_name) + ' · ' + esc(v.city) + ' · applied ' + when(v.applied_at) + '</div></div></div><div class="row">' + statusPill(v.status) + (v.locked ? '<span class="pill red">Login locked</span>' : '') + '</div></div>' +
      (v.review_note ? '<div class="' + (v.status === 'Active' ? 'info-box' : 'warn-box') + '">' + I('info') + '<span>HEM note: ' + esc(v.review_note) + (v.reviewed_by ? ' — ' + esc(v.reviewed_by) + ', ' + when(v.reviewed_at) : '') + '</span></div>' : '');

    if (editing && canEdit) return workShell('a', 'a-vendors', 'Edit shop details', esc(v.business_name), head + vendorEditForm(v), actions);

    var kp = '<div class="kpis">' + kpi('box', 'blue', num(st.orders), 'Orders given', st.waiting + ' waiting · ' + st.on_the_way + ' on the way') + kpi('truck', 'green', num(st.delivered), 'Delivered to students', st.avg_days == null ? '' : 'avg ' + st.avg_days + ' days') +
      kpi('check', 'plum', rs(st.paid), 'Paid to this shop', rs(st.delivered_value) + ' delivered') + kpi('clock', 'sun', rs(due), 'Still to pay', rs(st.not_invoiced) + ' not invoiced · ' + rs(st.to_check) + ' to check · ' + rs(st.to_pay) + ' approved') + '</div>';
    var details = '<div class="cols even"><div class="card"><h3>Shop details</h3><div style="margin-top:10px">' +
      '<dl class="kv"><dt>Vendor code</dt><dd><span class="vcode">' + esc(v.vendor_code) + '</span></dd><dt>Shop name</dt><dd>' + esc(v.business_name) + '</dd><dt>Owner</dt><dd>' + esc(v.owner_name) + '</dd><dt>Mobile</dt><dd><a href="tel:' + esc(v.phone) + '">' + esc(v.phone) + '</a></dd>' +
      '<dt>Email</dt><dd><a href="mailto:' + esc(v.email) + '">' + esc(v.email) + '</a></dd><dt>Address</dt><dd>' + esc(v.address) + '</dd><dt>City</dt><dd>' + esc(v.city) + '</dd><dt>State</dt><dd>' + esc(v.state || '—') + '</dd><dt>Shop PIN code</dt><dd class="num">' + esc(v.pincode || '—') + '</dd>' +
      '<dt>Sells</dt><dd>' + esc(v.categories) + '</dd><dt>Delivers to</dt><dd>PIN ' + v.pin_from + ' – ' + v.pin_to + '</dd><dt>Delivery time</dt><dd>' + esc(v.delivery_days) + '</dd>' +
      '<dt>Applied</dt><dd>' + whenTime(v.applied_at) + '</dd><dt>Reviewed</dt><dd>' + (v.reviewed_at ? whenTime(v.reviewed_at) + ' · ' + esc(v.reviewed_by || '') : '—') + '</dd><dt>Last login</dt><dd>' + (v.last_login_at ? whenTime(v.last_login_at) : 'Never') + '</dd></dl></div></div>' +
      '<div class="card"><h3>Tax and bank</h3><div style="margin-top:10px"><dl class="kv"><dt>GSTIN</dt><dd class="num">' + esc(v.gstin) + '</dd><dt>PAN</dt><dd class="num">' + esc(v.pan) + '</dd>' +
      '<dt>Account name</dt><dd>' + esc(v.bank_name) + '</dd><dt>Account number</dt><dd class="num">' + esc(v.bank_account) + '</dd><dt>IFSC</dt><dd class="num">' + esc(v.bank_ifsc) + '</dd></dl>' +
      '<div class="info-box" style="margin-top:12px">' + I('shield') + '<span>Check the account name and number with the cancelled cheque below before the first payment.</span></div></div></div></div>';
    var docs = '<div class="card"><div class="card-head"><div><h3>Documents</h3><p class="small muted">Uploaded by the shop at registration' + (canEdit || can('vendor-approval', 'edit') ? '. You can upload a clearer copy.' : '') + '</p></div><span class="pill ' + (j.documents.length >= 4 ? 'green' : 'red') + '">' + j.documents.length + ' of 4</span></div>' +
      vendorDocs(v.id, j.documents, canEdit || can('vendor-approval', 'edit')) + '</div>';
    var prods = '<div class="card"><div class="card-head"><h3>Products</h3><span class="pill gray">' + j.products.length + '</span></div>' + (j.products.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Product</th><th class="r">Price</th><th class="r">Stock</th><th>Status</th></tr></thead><tbody>' +
      j.products.map(function (p, srI) { return '<tr><td class="sr num">' + (srI + 1) + '</td><td>' + (can('products') ? '<a href="#a-products/' + p.id + '" style="text-decoration:none;color:inherit">' + cellProd(p) + '</a>' : cellProd(p)) + '</td><td class="r num">' + rs(p.price) + '</td><td class="r num">' + p.stock + '</td><td>' + (p.stock === 0 ? '<span class="pill red">Out of stock</span>' : statusPill(p.status)) + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<p class="muted small">No products yet.</p>') + '</div>';
    var invs = '<div class="card"><div class="card-head"><h3>Invoices and payments</h3></div>' + (j.invoices.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Invoice</th><th class="r">Amount</th><th>Status</th><th>Paid</th></tr></thead><tbody>' +
      j.invoices.map(function (i, srI) { return '<tr><td class="sr num">' + (srI + 1) + '</td><td>' + (can('invoices') ? '<a href="#a-invoices/' + i.id + '"><b>' + esc(i.invoice_no) + '</b></a>' : '<b>' + esc(i.invoice_no) + '</b>') + '<div class="tiny muted">' + when(i.invoice_date) + '</div></td><td class="r num">' + rs(i.amount) + '</td><td>' + statusPill(i.status) + '</td><td class="small">' + (i.paid_at ? when(i.paid_at) + ' · ' + esc(i.pay_mode) + '<div class="tiny muted num">UTR ' + esc(i.utr) + '</div>' : '—') + '</td></tr>'; }).join('') +
      '</tbody></table></div>' : '<p class="muted small">No invoices yet.</p>') + '</div>';
    var ords = '<div class="card"><div class="card-head"><h3>Latest orders</h3><span class="small muted">Last 25</span></div>' + ordersTable(j.orders) + '</div>';
    return workShell('a', 'a-vendors', esc(v.business_name), 'Everything the shop gave at registration, its documents, orders and payments',
      head + kp + details + docs + '<div class="cols even">' + prods + invs + '</div>' + ords, actions);
  });
}
function vendorEditForm(v) {
  function f(id, label, value, attrs, noteId) { return '<div class="field"><label for="' + id + '">' + label + '</label><input class="input" id="' + id + '" value="' + esc(value == null ? '' : value) + '"' + (attrs || '') + '>' + (noteId ? '<span class="help" id="' + noteId + '"></span>' : '') + '</div>'; }
  return '<form class="card stack" data-submit="saveVendor" data-id="' + v.id + '" novalidate><h3>Shop</h3>' +
    '<div class="grid2">' + f('veBiz', 'Business name (letters only)', v.business_name, ' maxlength="120" data-only="alpha"') + f('veOwner', 'Owner name (letters only)', v.owner_name, ' maxlength="100" data-only="alpha"') + '</div>' +
    '<div class="grid2">' + f('veEmail', 'Email (used to log in)', v.email, ' type="email"') + f('vePhone', 'Mobile', v.phone, ' inputmode="numeric" maxlength="10" data-only="digits"') + '</div>' +
    f('veAddr', 'Shop address', v.address, ' maxlength="300"') +
    '<div class="grid3"><div class="field"><label for="vePin">Shop PIN code</label><input class="input" id="vePin" value="' + esc(v.pincode || '') + '" inputmode="numeric" maxlength="6" data-only="digits" data-pin="veCity,veState,vePinNote"><span class="help" id="vePinNote">City and state fill in from the PIN code.</span></div>' +
      f('veCity', 'City / district', v.city, ' maxlength="80" data-only="place"') + f('veState', 'State', v.state, ' maxlength="60" data-only="place"') + '</div>' +
    '<div class="grid2">' + f('vePinFrom', 'Delivers from PIN', v.pin_from, ' inputmode="numeric" maxlength="6" data-only="digits" data-pin=",,vePinFromNote"', 'vePinFromNote') + f('vePinTo', 'to PIN', v.pin_to, ' inputmode="numeric" maxlength="6" data-only="digits" data-pin=",,vePinToNote"', 'vePinToNote') + '</div>' +
    '<div class="grid2"><div class="field"><label for="veDays">Delivery time</label><select class="input" id="veDays">' + ['1-2 days', '3-5 days', '5-7 days'].map(function (d) { return '<option' + (d === v.delivery_days ? ' selected' : '') + '>' + d + '</option>'; }).join('') + '</select></div>' + f('veCats', 'Sells', v.categories, ' maxlength="300"') + '</div>' +
    '<h3>Tax and bank</h3><div class="grid2">' + f('veGst', 'GSTIN', v.gstin, ' maxlength="15" data-only="alnum" style="text-transform:uppercase"') + f('vePan', 'PAN', v.pan, ' maxlength="10" data-only="alnum" style="text-transform:uppercase"') + '</div>' +
    '<div class="grid3">' + f('veBank', 'Account holder name', v.bank_name, ' maxlength="120" data-only="person"') + f('veAcc', 'Account number', v.bank_account, ' inputmode="numeric" maxlength="18" data-only="digits"') + f('veIfsc', 'IFSC', v.bank_ifsc, ' maxlength="11" data-only="alnum" style="text-transform:uppercase"') + '</div>' +
    '<div class="info-box">' + I('info') + '<span>Changes are saved in the admin activity log. If you change the bank account, check it with the cancelled cheque before paying.</span></div>' +
    '<div class="form-error" id="veError" hidden></div><div class="row"><button class="btn primary" type="submit">' + I('check') + ' Save details</button><a class="btn line" href="#a-vendors/' + v.id + '">Cancel</a></div></form>';
}
ACT.saveVendor = function (btn, id) {
  var err = document.getElementById('veError'); err.hidden = true;
  var body = { businessName: val('veBiz'), ownerName: val('veOwner'), email: val('veEmail'), phone: val('vePhone'), address: val('veAddr'), pincode: val('vePin'), city: val('veCity'), state: val('veState'),
    pinFrom: Number(val('vePinFrom')) || 0, pinTo: Number(val('vePinTo')) || 0, deliveryDays: val('veDays'), categories: val('veCats'),
    gstin: val('veGst'), pan: val('vePan'), bankName: val('veBank'), bankAccount: val('veAcc'), bankIfsc: val('veIfsc') };
  busy(btn, api('POST', '/api/admin/vendors/' + id, body).then(function (j) { toast(j.message); go('a-vendors/' + id); })
    .catch(function (e) { err.textContent = e.message; err.hidden = false; throw e; })).catch(function () { });
};

/* ---------------- orders ---------------- */
function adminOrderDetail(o, j, actions) {
  return '<div class="card stack"><div class="row between"><div><span class="crumb">Order</span><h2>' + esc(o.orderNo) + '</h2></div>' + statusPill(o.status) + '</div>' +
    (o.vendorName ? '<div class="small"><b>Vendor:</b> ' + vendorCell(o.vendorName, o.vendorCode, o.vendorId) + '</div>' : '') +
    j.items.map(function (x) { return '<div class="row" style="flex-wrap:nowrap"><div style="width:72px;border-radius:12px;overflow:hidden;flex:0 0 auto">' + pic(x.imageUrl, x.art, x.name) + '</div><div class="small grow"><b>' + esc(x.name) + '</b><div class="muted">Qty ' + x.qty + ' · ' + rs(x.total) + '</div></div></div>'; }).join('') +
    actions + '<details><summary class="small"><b>Delivery address</b></summary>' + addressKv(o) + '</details><details><summary class="small"><b>History</b></summary>' + timeline(j.events) + '</details></div>';
}
VIEWS['a-verify'] = adminView('verify', function (id) {
  return api('GET', '/api/admin/orders?status=Placed').then(function (list) {
    var pick = Number(id) || (list.orders[0] && list.orders[0].id);
    S.aPick = pick;
    return (pick ? api('GET', '/api/admin/orders/' + pick) : Promise.resolve(null)).then(function (j) {
      var detail = '<div class="card empty">' + I('check') + '<b>No new orders to verify</b></div>';
      if (j) {
        var o = j.order, stockMap = {}; j.stock.forEach(function (s) { stockMap[s.id] = s.stock; });
        var checks = [['Student is real', esc(o.studentName) + ' · ID ' + o.studentId + (o.school ? ' · ' + esc(o.school) : '')],
          ['Paid from shopping money', rs(o.amount) + ' taken · ' + rs(j.walletMoney) + ' left in the wallet'],
          ['Items set aside from stock', j.items.map(function (x) { return esc(x.name) + ' (' + (stockMap[x.productId] || 0) + ' left)'; }).join(', ')],
          ['Address and PIN code', esc(o.city) + ' ' + esc(o.pincode)], ['Parent checked the address', 'Yes, at checkout']];
        var act = o.status === 'Placed'
          ? '<h3>Checks</h3><div class="stack" style="gap:8px">' + checks.map(function (c) { return '<div class="doc">' + I('check') + '<div class="grow"><b>' + c[0] + '</b><div class="tiny muted">' + c[1] + '</div></div></div>'; }).join('') + '</div>' +
            '<div class="row">' + (can('verify', 'delete') ? '<button class="btn danger" data-act="aCancel" data-id="' + o.id + '">' + I('x') + ' Cancel & refund</button>' : '') + (can('verify', 'edit') ? '<button class="btn green" data-act="aVerify" data-id="' + o.id + '">' + I('check') + ' Verify order</button>' : '<span class="pill gray">View only</span>') + '</div>'
          : '<div class="ok-box">' + I('check') + 'This order is ' + esc(o.status) + '.</div>';
        detail = adminOrderDetail(o, j, act);
      }
      return workShell('a', 'a-verify', 'Order verification', 'Check every new order before it goes to a vendor',
        '<div class="cols"><div class="stack">' + ordersTable(list.orders, 'a-verify') + '</div>' + detail + '</div>');
    });
  });
});
ACT.aVerify = function (btn, id) { busy(btn, api('POST', '/api/admin/orders/' + id + '/verify').then(function (j) { toast(j.message); go(can('assign') ? 'a-assign/' + id : 'a-verify'); })).catch(function () { }); };
ACT.aCancel = function (btn, id) {
  var reason = prompt('Why is this order cancelled? The student sees this, and gets the money back.');
  if (reason == null) return;
  busy(btn, api('POST', '/api/admin/orders/' + id + '/cancel', { reason: reason }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};

VIEWS['a-assign'] = adminView('assign', function (id) {
  return api('GET', '/api/admin/orders?status=Verified').then(function (list) {
    var pick = Number(id) || (list.orders[0] && list.orders[0].id);
    S.aPick = pick;
    if (!pick) return workShell('a', 'a-assign', 'Vendor assignment', 'Give verified orders to a shop near the student', '<div class="card empty">' + I('check') + '<b>No orders waiting for a vendor</b></div>');
    return Promise.all([api('GET', '/api/admin/orders/' + pick), api('GET', '/api/admin/orders/' + pick + '/vendors')]).then(function (r) {
      var j = r[0], c = r[1], o = j.order;
      var choices = c.vendors;
      if (!S.assignPick || !choices.some(function (v) { return v.id === S.assignPick; })) S.assignPick = choices.length ? choices[0].id : null;
      var opts = choices.length ? choices.map(function (v, i) {
        var best = i === 0 && v.serves;
        return '<div class="vendor-opt' + (best ? ' best' : '') + (!v.serves ? ' off' : '') + (S.assignPick === v.id ? ' on' : '') + '" data-act="pickVendor" data-id="' + v.id + '" role="radio" aria-checked="' + (S.assignPick === v.id) + '" tabindex="0" style="cursor:pointer"><span class="radio"></span><div style="min-width:0"><div class="row"><span class="vcode">' + esc(v.vendor_code) + '</span><b>' + esc(v.business_name) + '</b>' + (best ? '<span class="pill green">' + I('star') + ' Best match</span>' : '') + (!v.serves ? '<span class="pill gray">Outside area</span>' : '') + '</div>' +
          '<div class="small muted">PIN ' + v.pin_from + ' – ' + v.pin_to + ' · ' + esc(v.city) + ' · ' + v.open_orders + ' open orders · ' + v.delivered + ' delivered' + (v.avg_days != null ? ' · avg ' + v.avg_days + ' days' : '') + '</div></div>' +
          '<div class="row">' + (v.own_items ? '<span class="pill green">Sells ' + v.own_items + ' of ' + v.all_items + ' items</span>' : '') + '<span class="pill blue">' + (v.serves ? 'Serves ' + esc(c.pincode) : '—') + '</span></div></div>';
      }).join('') : '<div class="card empty">' + I('store') + '<b>No active vendors</b><span>Approve a vendor first.</span></div>';
      var chosen = choices.filter(function (v) { return v.id === S.assignPick; })[0];
      var act = o.status === 'Verified'
        ? '<div class="info-box">' + I('info') + '<span>Best match = serves this PIN code, sells these items, and has fewer open orders.</span></div>' + (chosen && can('assign', 'edit') ? '<button class="btn primary lg" data-act="aAssign" data-id="' + o.id + '">' + I('send') + ' Assign to ' + esc(chosen.business_name) + '</button>' : '')
        : '<div class="ok-box">' + I('check') + 'Assigned to ' + vendorCell(o.vendorName, o.vendorCode, o.vendorId) + '.</div>';
      return workShell('a', 'a-assign', 'Vendor assignment · ' + esc(o.orderNo), 'Shops are matched by the delivery PIN code ' + esc(o.pincode),
        (list.orders.length > 1 ? '<div class="filters">' + list.orders.map(function (x) { return '<a class="chip' + (x.id === pick ? ' on' : '') + '" href="#a-assign/' + x.id + '">' + esc(x.orderNo) + '</a>'; }).join('') + '</div>' : '') +
        '<div class="cols"><div class="stack">' + opts + '</div>' + adminOrderDetail(o, j, act) + '</div>');
    });
  });
});
ACT.pickVendor = function (el, id) { S.assignPick = Number(id); render(); };
ACT.aAssign = function (btn, id) { busy(btn, api('POST', '/api/admin/orders/' + id + '/assign', { vendorId: S.assignPick }).then(function (j) { toast(j.message); S.assignPick = null; go(can('tracking') ? 'a-tracking/' + id : 'a-assign'); })).catch(function () { }); };

VIEWS['a-tracking'] = adminView('tracking', function (id) {
  var f = S.trackFilter || '', q = S.trackQ || '';
  return api('GET', '/api/admin/orders?status=' + encodeURIComponent(f) + '&q=' + encodeURIComponent(q)).then(function (list) {
    S.aPick = Number(id) || null;
    return (id ? api('GET', '/api/admin/orders/' + id) : Promise.resolve(null)).then(function (j) {
      var total = Object.keys(list.counts).reduce(function (s, k) { return s + list.counts[k]; }, 0);
      var detail = '';
      if (j) {
        var o = j.order;
        var act = (o.hasProof ? '<div class="proof-photo"><img src="/api/admin/orders/' + o.id + '/proof" alt="Delivery photo" style="width:100%;display:block"></div>' + (o.receivedBy ? '<span class="small muted">Received by ' + esc(o.receivedBy) + '</span>' : '') : '') +
          (o.status === 'Placed' && can('verify') ? '<a class="btn green" href="#a-verify/' + o.id + '">' + I('check') + ' Verify</a>' : o.status === 'Verified' && can('assign') ? '<a class="btn primary" href="#a-assign/' + o.id + '">' + I('pin') + ' Assign vendor</a>' : '') +
          (o.status !== 'Delivered' && o.status !== 'Cancelled' && can('tracking', 'delete') ? '<button class="btn danger sm" data-act="aCancel" data-id="' + o.id + '">' + I('x') + ' Cancel & refund</button>' : '') +
          (o.cancelReason ? '<div class="warn-box">' + I('info') + '<span>Cancelled: ' + esc(o.cancelReason) + '</span></div>' : '') +
          (o.studentReceivedAt ? '<div class="ok-box">' + I('smile') + 'Student confirmed: ' + esc(o.studentRating || 'received') + '</div>' : '');
        detail = adminOrderDetail(o, j, act);
      }
      return workShell('a', 'a-tracking', 'Order tracking', 'Every order from placed to delivered',
        '<div class="filters">' + [['', 'All', total]].concat(ORDER_FLOW.concat(['Cancelled']).map(function (s) { return [s, s, list.counts[s] || 0]; })).map(function (s) {
          return '<button class="chip' + (f === s[0] ? ' on' : '') + '" data-act="trackFilter" data-id="' + esc(s[0]) + '">' + esc(s[1]) + ' <span class="pill gray">' + s[2] + '</span></button>';
        }).join('') + '</div>' +
        '<form class="toolbar" data-submit="trackSearch"><input class="input" id="tq" type="search" placeholder="Search order number, student, school or PIN" aria-label="Search orders" value="' + esc(q) + '"><button class="btn line" type="submit">' + I('search') + ' Search</button>' +
        xlsBtn('orders', 'tracking', 'Export (Excel)', '2020-01-01') + '</form>' +
        '<div class="cols">' + ordersTable(list.orders) + (detail || '<div class="card empty">' + I('truck') + '<b>Choose an order</b><span>See its full history.</span></div>') + '</div>');
    });
  });
});
ACT.trackFilter = function (el, s) { S.trackFilter = s; render(); };
ACT.trackSearch = function () { S.trackQ = val('tq'); render(); };

/* ---------------- invoices and payments ---------------- */
VIEWS['a-invoices'] = adminView('invoices', function (id) {
  return api('GET', '/api/admin/invoices').then(function (j) {
    fixLists(j.invoices, 'orders');
    var pick = Number(id) || ((j.invoices.filter(function (i) { return i.status === 'Submitted'; })[0] || j.invoices[0] || {}).id);
    var inv = j.invoices.filter(function (i) { return i.id === pick; })[0];
    var detail = inv ? '<div class="card stack"><div class="row between"><div><span class="crumb">Invoice</span><h2>' + esc(inv.invoice_no) + '</h2></div>' + statusPill(inv.status) + '</div>' +
      '<dl class="kv"><dt>Vendor</dt><dd>' + vendorCell(inv.vendor, inv.vendor_code, inv.vendor_id) + ' · GSTIN ' + esc(inv.gstin) + '</dd><dt>Date</dt><dd>' + when(inv.invoice_date) + '</dd><dt>Amount</dt><dd><b>' + rs(inv.amount) + '</b></dd>' +
      '<dt>File</dt><dd>' + (inv.has_file ? '<a href="/api/admin/invoices/' + inv.id + '/file" target="_blank" rel="noopener">' + I('file') + (inv.file_ext === '.pdf' ? ' Open PDF' : ' Open photo') + '</a> · <a href="/api/admin/invoices/' + inv.id + '/file?download=true">' + I('download') + ' Download</a>' : '—') + '</dd></dl>' +
      (inv.has_file && inv.file_ext !== '.pdf' ? '<a class="inv-photo" href="/api/admin/invoices/' + inv.id + '/file" target="_blank" rel="noopener"><img src="/api/admin/invoices/' + inv.id + '/file" alt="Invoice photo" loading="lazy"></a>' : '') +
      '<h3>Orders</h3>' + (inv.orders || []).map(function (o) { return '<div class="doc">' + I(o.proof ? 'check' : 'x') + '<div class="grow"><b>' + esc(o.no) + '</b> · ' + rs(o.amount) + '<div class="tiny muted">Delivered ' + when(o.deliveredAt) + (o.receivedBy ? ' · received by ' + esc(o.receivedBy) : '') + (o.proof ? ' · photo + code' : '') + '</div></div><a class="btn sm line" href="#a-tracking/' + o.id + '">' + I('eye') + '</a></div>'; }).join('') +
      '<div class="doc">' + I('check') + '<div class="grow"><b>Amount matches the orders</b><div class="tiny muted">' + rs((inv.orders || []).reduce(function (s, o) { return s + Number(o.amount); }, 0)) + ' = ' + rs(inv.amount) + '</div></div></div>' +
      (inv.status === 'Submitted' && !can('invoices', 'edit') ? '<div class="info-box">' + I('clock') + '<span>Waiting to be checked.</span></div>' : inv.status === 'Submitted' ? '<div class="row"><button class="btn danger" data-act="reviewInvoice" data-id="' + inv.id + '" data-action="reject">' + I('x') + ' Reject</button><button class="btn green" data-act="reviewInvoice" data-id="' + inv.id + '" data-action="approve">' + I('check') + ' Approve invoice</button></div>'
        : inv.status === 'Approved' ? '<div class="ok-box">' + I('check') + 'Approved by ' + esc(inv.approved_by || '') + '. Ready for payment.</div>' + (can('payments') ? '<a class="btn primary" href="#a-payments/' + inv.id + '">' + I('bank') + ' Go to payment</a>' : '')
        : inv.status === 'Paid' ? '<div class="ok-box">' + I('check') + 'Paid ' + when(inv.paid_at) + ' · ' + esc(inv.pay_mode) + ' · UTR ' + esc(inv.utr) + '</div>'
        : '<div class="warn-box">' + I('info') + '<span>Rejected: ' + esc(inv.review_note || '') + '</span></div>') + '</div>'
      : '<div class="card empty">' + I('file') + '<b>No invoices yet</b><span>Vendors send invoices after delivering orders.</span></div>';
    return workShell('a', 'a-invoices', 'Invoice management', 'Invoices sent by vendors for delivered orders',
      '<div class="cols">' + (j.invoices.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Invoice</th><th>Vendor</th><th>Orders</th><th class="r">Amount</th><th>Status</th></tr></thead><tbody>' +
        j.invoices.map(function (r, srI) { return '<tr class="' + (r.id === pick ? 'hl' : '') + '"><td class="sr num">' + (srI + 1) + '</td><td><a href="#a-invoices/' + r.id + '"><b>' + esc(r.invoice_no) + '</b></a><div class="tiny muted">' + when(r.submitted_at) + '</div></td><td class="small">' + vendorCell(r.vendor, r.vendor_code, r.vendor_id) + '</td><td class="small">' + (r.orders || []).length + '</td><td class="r num"><b>' + rs(r.amount) + '</b></td><td>' + statusPill(r.status) + '</td></tr>'; }).join('') +
        '</tbody></table></div>' : '<div></div>') + detail + '</div>', xlsBtn('payments', 'invoices', 'Invoices (Excel)', '2020-01-01'));
  });
});
ACT.reviewInvoice = function (btn, id) {
  var action = btn.getAttribute('data-action'), note = null;
  if (action === 'reject') { note = prompt('Why is it rejected? (the vendor sees this)'); if (note == null) return; }
  busy(btn, api('POST', '/api/admin/invoices/' + id + '/review', { action: action, note: note }).then(function (j) { toast(j.message); render(); })).catch(function () { });
};

VIEWS['a-payments'] = adminView('payments', function (id) {
  return api('GET', '/api/admin/invoices').then(function (j) {
    var due = j.invoices.filter(function (i) { return i.status === 'Approved'; }), paid = j.invoices.filter(function (i) { return i.status === 'Paid'; });
    var pick = due.filter(function (i) { return i.id === Number(id); })[0] || due[0], k = j.kpi;
    var form = pick && can('payments', 'edit') ? '<form class="card stack" style="border:2px solid var(--leaf)" data-submit="pay" data-id="' + pick.id + '" novalidate><h3>Pay ' + esc(pick.vendor) + ' ' + vcode(pick.vendor_code, pick.vendor_id) + '</h3><dl class="kv"><dt>Invoice</dt><dd>' + esc(pick.invoice_no) + '</dd><dt>Amount</dt><dd><b>' + rs(pick.amount) + '</b></dd><dt>Bank</dt><dd>' + esc(pick.bank_name) + ' •••• ' + esc(pick.account_last4) + ' · IFSC ' + esc(pick.bank_ifsc) + '</dd></dl>' +
      '<div class="grid2"><div class="field"><label for="payMode">Mode</label><select class="input" id="payMode"><option>NEFT</option><option>IMPS</option><option>RTGS</option><option>UPI</option></select></div><div class="field"><label for="payUtr">UTR / bank reference</label><input class="input" id="payUtr" maxlength="30" style="text-transform:uppercase"></div></div>' +
      '<p class="small muted">Pay from the bank first, then record it here with the bank reference.</p><button class="btn green lg" type="submit">' + I('check') + ' Mark as paid</button></form>' : '';
    return workShell('a', 'a-payments', 'Vendor payments', 'Pay approved invoices and keep the record',
      '<div class="kpis">' + kpi('clock', 'sun', rs(k.to_pay), 'Approved, not paid') + kpi('file', 'blue', rs(k.to_check), 'Waiting to be checked') + kpi('check', 'green', rs(k.paid_month), 'Paid this month') + kpi('cal', 'plum', k.avg_days == null ? '—' : k.avg_days + ' days', 'Average time to pay') + '</div>' + form +
      '<div class="cols even"><div class="card"><h3>To pay</h3>' + (due.length ? '<div class="table-wrap" style="margin-top:10px"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Vendor</th><th>Invoice</th><th class="r">Amount</th></tr></thead><tbody>' + due.map(function (d, srI) { return '<tr class="' + (pick && d.id === pick.id ? 'hl' : '') + '"><td class="sr num">' + (srI + 1) + '</td><td>' + vcode(d.vendor_code, d.vendor_id) + ' <a href="#a-payments/' + d.id + '">' + esc(d.vendor) + '</a></td><td>' + esc(d.invoice_no) + '</td><td class="r num">' + rs(d.amount) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small" style="margin-top:8px">Nothing to pay.</p>') + '</div>' +
      '<div class="card"><h3>Payment history</h3>' + (paid.length ? '<div class="table-wrap" style="margin-top:10px"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Date</th><th>Vendor</th><th class="r">Amount</th><th>UTR</th></tr></thead><tbody>' + paid.map(function (h, srI) { return '<tr><td class="sr num">' + (srI + 1) + '</td><td>' + when(h.paid_at) + '</td><td class="small">' + vendorCell(h.vendor, h.vendor_code, h.vendor_id) + '<div class="tiny muted">' + esc(h.invoice_no) + '</div></td><td class="r num">' + rs(h.amount) + '</td><td class="small num">' + esc(h.utr) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small" style="margin-top:8px">No payments yet.</p>') + '</div></div>',
      xlsBtn('vendor-payments', 'payments', 'Balance per vendor (Excel)') + xlsBtn('paid', 'payments', 'Payments made (Excel)', '2020-01-01'));
  });
});
ACT.pay = function (btn, id) { busy(btn, api('POST', '/api/admin/invoices/' + id + '/pay', { mode: val('payMode'), utr: val('payUtr') }).then(function (j) { toast(j.message); go('a-payments'); })).catch(function () { }); };

/* ---------------- reports ---------------- */
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function monthsBack(n) { var d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth() - n, 1)); }
var R_PRESETS = [
  ['today', 'Today', function () { return [today(), today()]; }],
  ['month', 'This month', function () { return [monthsBack(0), today()]; }],
  ['last', 'Last month', function () { var d = new Date(); return [monthsBack(1), ymd(new Date(d.getFullYear(), d.getMonth(), 0))]; }],
  ['3m', 'Last 3 months', function () { return [monthsBack(2), today()]; }],
  ['6m', 'Last 6 months', function () { return [monthsBack(5), today()]; }],
  ['fy', 'This financial year', function () { var d = new Date(), y = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1; return [y + '-04-01', today()]; }],
  ['all', 'All time', function () { return ['2020-01-01', today()]; }]
];
function rPeriod() { if (!S.rFrom) { var p = R_PRESETS[4][2](); S.rFrom = p[0]; S.rTo = p[1]; S.rPreset = '6m'; } return [S.rFrom, S.rTo]; }
function rCell(v, t, field) {
  if (v == null || v === '') return '<span class="muted">—</span>';
  switch (t) {
    case 'int': return num(v);
    case 'money': return rs(v);
    case 'decimal': return Number(v).toLocaleString('en-IN', { maximumFractionDigits: 1 });
    case 'date': return when(v);
    case 'datetime': var d = new Date(v); return isNaN(d) ? esc(v) : when(v) + ' <span class="tiny muted">' + d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' }) + '</span>';
  }
  if (field === 'status' || field === 'vendor_status') return statusPill(v);
  if (field === 'alert') return '<span class="pill ' + (v === 'OK' ? 'green' : v === 'Low stock' ? 'orange' : 'red') + '">' + esc(v) + '</span>';
  return esc(v);
}
function reportLibrary(list) {
  var groups = [];
  list.forEach(function (r) { var g = groups.filter(function (x) { return x[0] === r.group; })[0]; if (!g) groups.push(g = [r.group, []]); g[1].push(r); });
  var icons = { 'Orders': 'box', 'Vendors': 'store', 'Payments': 'bank', 'Products & stock': 'bag', 'Students & points': 'users' };
  return '<div class="report-lib">' + groups.map(function (g) {
    return '<div class="card"><h3>' + I(icons[g[0]] || 'chart') + ' ' + esc(g[0]) + '</h3><div class="stack" style="gap:6px;margin-top:10px">' + g[1].map(function (r) {
      return '<a class="report-link" href="#a-reports/' + r.key + '"><div class="grow"><b>' + esc(r.title) + '</b><div class="tiny muted">' + esc(r.about) + '</div></div>' + I('chev') + '</a>';
    }).join('') + '</div></div>';
  }).join('') + '</div>';
}
VIEWS['a-reports'] = adminView('reports', function (key) {
  if (key) return reportView(key);
  var months = S.reportMonths || 6;
  return Promise.all([api('GET', '/api/admin/reports?months=' + months), api('GET', '/api/admin/reports/list')]).then(function (rr) {
    var j = rr[0], k = j.kpi, m = j.months;
    var palette = ['#1F6FE0', '#E3247F', '#13B0EA', '#F7941D', '#6B2FA8', '#2E9E4F', '#FDB913', '#D93A3A'];
    var catTotal = j.byCategory.reduce(function (s, c) { return s + c.qty; }, 0);
    return workShell('a', 'a-reports', 'Reports & analytics', 'Open any report below to see it with your own dates and download it in Excel',
      '<div class="card"><div class="card-head"><div><h3>All reports</h3><p class="small muted">' + rr[1].reports.length + ' reports · orders, vendors, payments, stock, students</p></div></div>' + reportLibrary(rr[1].reports) + '</div>' +
      '<div class="toolbar"><b>Overview</b><select class="input" aria-label="Period" data-change="reportMonths">' + [3, 6, 12].map(function (n) { return '<option value="' + n + '"' + (n === months ? ' selected' : '') + '>Last ' + n + ' months</option>'; }).join('') + '</select><span class="small muted">Since ' + when(j.from) + '</span></div>' +
      '<div class="kpis">' + kpi('gift', 'plum', num(k.redeemed), 'Points redeemed', '= ' + rs(k.money_given)) + kpi('box', 'blue', num(k.orders), 'Orders', k.cancelled + ' cancelled') + kpi('truck', 'green', num(k.delivered), 'Delivered') + kpi('clock', 'sun', k.avg_days == null ? '—' : k.avg_days + ' days', 'Average time to deliver') + '</div>' +
      '<div class="cols even"><div class="card"><h3>Points redeemed per month</h3>' + barChart(m.map(function (x) { return x.label; }), [{ name: 'Points redeemed', color: '#6B2FA8', values: m.map(function (x) { return x.redeemed; }) }], { fmt: kfmt }) + '</div>' +
        '<div class="card"><h3>Orders per month</h3>' + lineChart(m.map(function (x) { return x.label; }), m.map(function (x) { return x.orders; }), '#1F6FE0') + '</div></div>' +
      '<div class="cols even"><div class="card"><h3>Top products</h3>' + barList(j.top.map(function (t) { return [t.name, t.qty]; }), '#E3247F') + '</div>' +
        '<div class="card"><h3>Orders by category</h3><div style="margin-top:10px">' + donut(j.byCategory.map(function (c, i) { return { n: c.name, v: c.qty, c: c.color || palette[i % palette.length] }; }), num(catTotal), 'items') + '</div></div></div>' +
      '<div class="cols even"><div class="card"><h3>Points redeemed by school</h3>' + barList(j.bySchool.map(function (s) { return [s.school, s.points]; }), '#6B2FA8') + '</div>' +
        '<div class="card"><h3>Vendor performance</h3>' + (j.vendors.length ? '<div class="table-wrap" style="margin-top:10px"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Vendor</th><th class="r">Orders</th><th class="r">Delivered</th><th class="r">Avg days</th></tr></thead><tbody>' + j.vendors.map(function (v, srI) { return '<tr><td class="sr num">' + (srI + 1) + '</td><td class="small">' + vendorCell(v.name, v.vendor_code, v.id) + '</td><td class="r num">' + v.orders + '</td><td class="r num">' + v.delivered + '</td><td class="r num">' + (v.avg_days == null ? '—' : v.avg_days) + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">No vendors yet.</p>') + '</div></div>');
  });
});
ACT.reportMonths = function (el) { S.reportMonths = Number(el.value); render(); };

var R_SHOW = 300;   // rows drawn on the page; the Excel file has all of them
function reportView(key) {
  var p = rPeriod();
  return Promise.all([api('GET', '/api/admin/reports/run/' + encodeURIComponent(key) + '?from=' + p[0] + '&to=' + p[1]), api('GET', '/api/admin/reports/list')]).then(function (rr) {
    var j = rr[0], list = rr[1].reports;
    var cols = j.columns, rows = j.rows, nums = { int: 1, money: 1, decimal: 1 };
    var pick = '<select class="input" aria-label="Report" data-change="reportPick" style="flex:1 1 260px">' + list.map(function (r) { return '<option value="' + r.key + '"' + (r.key === j.key ? ' selected' : '') + '>' + esc(r.group + ' · ' + r.title) + '</option>'; }).join('') + '</select>';
    var period = j.usesDates
      ? '<div class="card stack" style="gap:10px"><div class="filters">' + R_PRESETS.map(function (x) { return '<button class="chip' + (S.rPreset === x[0] ? ' on' : '') + '" data-act="rPreset" data-id="' + x[0] + '">' + x[1] + '</button>'; }).join('') + '</div>' +
        '<form class="toolbar" data-submit="rDates"><label class="small"><b>From</b></label><input class="input" type="date" id="rFrom" value="' + j.from + '" max="' + today() + '" style="flex:0 1 170px"><label class="small"><b>To</b></label><input class="input" type="date" id="rTo" value="' + j.to + '" max="' + today() + '" style="flex:0 1 170px"><button class="btn primary" type="submit">' + I('refresh') + ' Show</button></form></div>'
      : '<div class="info-box">' + I('info') + '<span>This report shows the position as of today; it does not use dates.</span></div>';
    var table = rows.length ? '<div class="table-wrap"><table class="t report"><thead><tr>' + cols.map(function (c) { return '<th' + (nums[c.type] ? ' class="r"' : '') + '>' + esc(c.header) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.slice(0, R_SHOW).map(function (r) { return '<tr>' + cols.map(function (c, i) { return '<td' + (nums[c.type] ? ' class="r num"' : c.type === 'text' ? '' : ' class="small"') + '>' + rCell(r[i], c.type, c.field) + '</td>'; }).join('') + '</tr>'; }).join('') + '</tbody>' +
      (j.totals ? '<tfoot><tr>' + cols.map(function (c, i) { var v = j.totals[i]; return '<td' + (nums[c.type] ? ' class="r num"' : '') + '><b>' + (i === 0 ? esc(v) : v == null ? '' : rCell(v, c.type, c.field)) + '</b></td>'; }).join('') + '</tr></tfoot>' : '') + '</table></div>'
      : '<div class="card empty">' + I('chart') + '<b>Nothing in this period</b><span>Try a longer period.</span></div>';
    var note = rows.length > R_SHOW ? '<div class="info-box">' + I('info') + '<span>Showing the first ' + R_SHOW + ' of ' + num(rows.length) + ' rows' + (j.cut ? ' (limit reached)' : '') + '. Download Excel for all rows.</span></div>' : '';
    return workShell('a', 'a-reports', esc(j.title), esc(j.about) + (j.usesDates ? ' · ' + when(j.from) + ' to ' + when(j.to) : '') + ' · ' + num(rows.length) + ' rows',
      '<div class="toolbar"><a class="btn line" href="#a-reports">' + I('back') + ' All reports</a>' + pick + '</div>' + period + note + table,
      j.export ? '<a class="btn primary" href="' + xlsUrl(j.key, j.usesDates ? j.from : '', j.to) + '">' + I('download') + ' Download Excel</a>' : '');
  });
}
ACT.reportPick = function (el) { go('a-reports/' + el.value); };
ACT.rPreset = function (el, k) { var x = R_PRESETS.filter(function (p) { return p[0] === k; })[0]; var p = x[2](); S.rFrom = p[0]; S.rTo = p[1]; S.rPreset = k; render(); };
ACT.rDates = function () { S.rFrom = val('rFrom') || S.rFrom; S.rTo = val('rTo') || S.rTo; S.rPreset = ''; render(); };

/* ---------------- admins and access ---------------- */
var ACT_NAMES = { view: 'View', add: 'Add', edit: 'Edit', 'delete': 'Delete', export: 'Excel export' };
var ACT_LIST = ['view', 'add', 'edit', 'delete', 'export'];
function accessSummary(a, modules) {
  if (a.isSuper) return '<span class="pill plum">' + I('shield') + ' Full access</span>';
  var keys = Object.keys(a.rights || {});
  if (!keys.length) return '<span class="pill gray">No access</span>';
  return '<div class="tag-list">' + modules.filter(function (m) { return a.rights[m.key]; }).map(function (m) {
    var acts = a.rights[m.key].filter(function (x) { return x !== 'view'; });
    return '<span class="tag" title="' + esc(a.rights[m.key].map(function (x) { return ACT_NAMES[x]; }).join(', ')) + '">' + esc(m.name) + (acts.length ? ' <i>' + acts.map(function (x) { return ACT_NAMES[x].charAt(0); }).join('') + '</i>' : '') + '</span>';
  }).join('') + '</div>';
}
/* Grid of screens × actions. Only actions a screen has get a box; a non-full admin can only give what they have. */
function permMatrix(modules, rights, isSuper, mine, meSuper) {
  var groups = [];
  modules.forEach(function (m) { var g = groups.filter(function (x) { return x[0] === m.group; })[0]; if (!g) groups.push(g = [m.group, []]); g[1].push(m); });
  return '<div class="perm-wrap' + (isSuper ? ' off' : '') + '" id="permWrap"><div class="row between" style="margin-bottom:8px"><b>Screens and what this admin can do</b><div class="row" style="gap:6px"><button type="button" class="btn sm line" data-act="permAll" data-id="view">View all</button><button type="button" class="btn sm line" data-act="permAll" data-id="all">Tick all</button><button type="button" class="btn sm line" data-act="permAll" data-id="none">Clear</button></div></div>' +
    '<div class="table-wrap"><table class="t perm"><thead><tr><th>Screen (menu)</th>' + ACT_LIST.map(function (a) { return '<th class="c">' + ACT_NAMES[a] + '</th>'; }).join('') + '</tr></thead><tbody>' +
    groups.map(function (g) {
      return '<tr class="grp-row"><td colspan="' + (ACT_LIST.length + 1) + '">' + esc(g[0]) + '</td></tr>' + g[1].map(function (m) {
        var have = (rights && rights[m.key]) || [];
        return '<tr><td><b>' + esc(m.name) + '</b><div class="tiny muted">' + esc(m.hint) + '</div></td>' + ACT_LIST.map(function (a) {
          if (m.actions.indexOf(a) < 0) return '<td class="c muted">—</td>';
          var allowed = meSuper || (mine[m.key] && mine[m.key].indexOf(a) >= 0);
          return '<td class="c"><input type="checkbox" class="perm-box" aria-label="' + esc(m.name + ': ' + ACT_NAMES[a]) + '" data-mod="' + m.key + '" data-act="' + a + '"' + (have.indexOf(a) >= 0 ? ' checked' : '') + (allowed ? '' : ' disabled title="You do not have this right yourself"') + '></td>';
        }).join('') + '</tr>';
      }).join('');
    }).join('') + '</tbody></table></div></div>';
}
document.addEventListener('change', function (e) {
  var t = e.target;
  if (t.classList && t.classList.contains('perm-box')) {
    var mod = t.getAttribute('data-mod'), act = t.getAttribute('data-act');
    var view = document.querySelector('.perm-box[data-mod="' + mod + '"][data-act="view"]');
    if (act !== 'view' && t.checked && view && !view.disabled) view.checked = true;   // any right also needs view
    if (act === 'view' && !t.checked) document.querySelectorAll('.perm-box[data-mod="' + mod + '"]').forEach(function (b) { if (!b.disabled) b.checked = false; });
  }
  if (t.id === 'adSuper') { var w = document.getElementById('permWrap'); if (w) w.classList.toggle('off', t.checked); }
  if (t.id === 'adActive' && t.nextElementSibling) t.nextElementSibling.classList.toggle('off', !t.checked);
});
ACT.permAll = function (el, how) {
  document.querySelectorAll('.perm-box').forEach(function (b) { if (!b.disabled) b.checked = how === 'all' || (how === 'view' && (b.getAttribute('data-act') === 'view' || b.checked)); });
};
function readRights() {
  var r = {};
  document.querySelectorAll('.perm-box:checked').forEach(function (b) { var m = b.getAttribute('data-mod'); (r[m] = r[m] || []).push(b.getAttribute('data-act')); });
  return r;
}

VIEWS['a-admins'] = adminView('admins', function (arg) {
  return api('GET', '/api/admin/admins').then(function (j) {
    var parts = String(arg || '').split('/'), editId = parts[0] === 'new' ? 'new' : Number(parts[0]) || null;
    var edit = editId && editId !== 'new' ? j.admins.filter(function (a) { return a.id === editId; })[0] : null;
    var canAdd = can('admins', 'add'), canEdit = can('admins', 'edit'), canDel = can('admins', 'delete');
    var mayTouch = function (a) { return a.id !== j.meId && (!a.isSuper || j.meSuper); };
    var table = '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>Admin</th><th>Access</th><th>Last login</th><th>Status</th><th></th></tr></thead><tbody>' +
      j.admins.map(function (a, srI) {
        return '<tr class="' + (edit && edit.id === a.id ? 'hl' : '') + '"><td class="sr num">' + (srI + 1) + '</td><td><div class="row" style="flex-wrap:nowrap"><div class="avatar' + (a.isSuper ? '' : ' blue') + '">' + esc(initials(a.name)) + '</div><div><b>' + esc(a.name) + '</b>' + (a.id === j.meId ? ' <span class="pill sun">You</span>' : '') +
          '<div class="tiny muted">' + esc(a.email) + (a.phone ? ' · ' + esc(a.phone) : '') + '</div><div class="tiny muted">Added ' + when(a.createdAt) + (a.createdBy ? ' by ' + esc(a.createdBy) : '') + '</div></div></div></td>' +
          '<td style="max-width:420px">' + accessSummary(a, j.modules) + '</td><td class="small">' + (a.lastLoginAt ? whenTime(a.lastLoginAt) : 'Never') + '</td>' +
          '<td>' + (a.isActive ? '<span class="pill green">Active</span>' : '<span class="pill gray">Switched off</span>') + (a.locked ? ' <span class="pill red">Locked</span>' : '') + '</td>' +
          '<td class="r" style="white-space:nowrap">' + ((canEdit && (mayTouch(a) || a.id === j.meId)) ? '<a class="btn sm line" href="#a-admins/' + a.id + '">' + I('edit') + ' Edit</a> ' : '') +
          (canEdit && mayTouch(a) ? '<button class="btn sm ' + (a.isActive ? 'line' : 'green') + '" data-act="toggleAdmin" data-id="' + a.id + '" data-on="' + (!a.isActive) + '">' + (a.isActive ? 'Switch off' : 'Switch on') + '</button> ' : '') +
          (canDel && mayTouch(a) ? '<button class="btn sm danger" data-act="delAdmin" data-id="' + a.id + '" title="Delete admin">' + I('trash') + '</button>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';

    var form = '';
    if ((editId === 'new' && canAdd) || (edit && canEdit)) {
      var a = edit || { name: '', email: '', phone: '', isActive: true, isSuper: false, rights: { dash: ['view'] } };
      var self = edit && edit.id === j.meId;
      form = '<form class="card stack" data-submit="saveAdmin" data-id="' + (edit ? edit.id : '') + '" novalidate><div class="card-head"><h3>' + (edit ? 'Edit ' + esc(edit.name) : 'Add an admin') + '</h3><a class="btn sm line" href="#a-admins">' + I('x') + ' Close</a></div>' +
        '<div class="grid3"><div class="field"><label for="adName">Name</label><input class="input" id="adName" maxlength="100" value="' + esc(a.name) + '"></div>' +
        '<div class="field"><label for="adEmail">Email (used to log in)</label><input class="input" id="adEmail" type="email" value="' + esc(a.email) + '"></div>' +
        '<div class="field"><label for="adPhone">Mobile (optional)</label><input class="input" id="adPhone" inputmode="numeric" maxlength="10" value="' + esc(a.phone || '') + '"></div></div>' +
        '<div class="grid2">' + pwField('adPass', edit ? 'New password (leave empty to keep the current one)' : 'Password (8+ characters, letters and numbers)', 'new-password') +
        (self ? '<div class="info-box">' + I('info') + '<span>You cannot change your own access or switch yourself off. Ask another admin.</span></div>'
          : '<div class="stack" style="gap:10px;justify-content:flex-end"><label class="row" style="gap:10px;cursor:pointer"><span class="switch-box"><input type="checkbox" id="adActive"' + (a.isActive ? ' checked' : '') + '><span class="switch' + (a.isActive ? '' : ' off') + '"></span></span><span><b>Can log in</b><span class="small muted"> · switch off to block without deleting</span></span></label>' +
            (j.meSuper ? '<label class="row" style="gap:10px;cursor:pointer"><input type="checkbox" id="adSuper"' + (a.isSuper ? ' checked' : '') + ' style="width:18px;height:18px"><span><b>Full access</b><span class="small muted"> · every screen and every action, including managing admins</span></span></label>' : '') + '</div>') + '</div>' +
        (self ? '' : permMatrix(j.modules, a.isSuper ? {} : a.rights, a.isSuper, j.myRights, j.meSuper)) +
        '<div class="form-error" id="adError" hidden></div><div class="row"><button class="btn primary" type="submit">' + I('check') + ' ' + (edit ? 'Save admin' : 'Add admin') + '</button><a class="btn line" href="#a-admins">Cancel</a></div></form>';
    }
    var log = '<div class="card"><div class="card-head"><div><h3>Activity</h3><p class="small muted">What admins added, changed, deleted and downloaded</p></div></div>' + (j.log.length ? '<div class="table-wrap"><table class="t"><thead><tr><th class="sr">Sr. No.</th><th>When</th><th>Admin</th><th>What</th><th>Details</th></tr></thead><tbody>' +
      j.log.map(function (l, srI) { return '<tr><td class="sr num">' + (srI + 1) + '</td><td class="small" style="white-space:nowrap">' + whenTime(l.at) + '</td><td class="small"><b>' + esc(l.admin_name || '') + '</b></td><td class="small">' + esc(l.action) + '</td><td class="small">' + esc(l.detail || '') + '</td></tr>'; }).join('') + '</tbody></table></div>' : '<p class="muted small">Nothing yet.</p>') + '</div>';
    return workShell('a', 'a-admins', 'Admins & access', 'People who manage HEM-Store, which screens each one can open, and what they can do there',
      form + table + '<div class="info-box">' + I('info') + '<span><b>V</b>iew lets an admin open a screen. <b>A</b>dd, <b>E</b>dit and <b>D</b>elete let them change things there, and <b>E</b>xcel export lets them download it. A full-access admin can do everything. Every change is checked by the server and written in the activity list.</span></div>' + log,
      canAdd && editId !== 'new' ? '<a class="btn primary" href="#a-admins/new">' + I('plus') + ' Add admin</a>' : '');
  });
});
ACT.saveAdmin = function (btn, id) {
  var err = document.getElementById('adError'); err.hidden = true;
  var sup = document.getElementById('adSuper'), act = document.getElementById('adActive');
  var body = { name: val('adName'), email: val('adEmail'), phone: val('adPhone'), password: document.getElementById('adPass').value,
    isSuper: !!(sup && sup.checked), active: act ? act.checked : true, rights: readRights() };
  busy(btn, api('POST', '/api/admin/admins' + (id ? '/' + id : ''), body).then(function (j) { toast(j.message); go('a-admins'); })
    .catch(function (e) { err.textContent = e.message; err.hidden = false; throw e; })).catch(function () { });
};
ACT.toggleAdmin = function (btn, id) { busy(btn, api('POST', '/api/admin/admins/' + id + '/active', { active: btn.getAttribute('data-on') === 'true' }).then(function (j) { toast(j.message); render(); })).catch(function () { }); };
ACT.delAdmin = function (btn, id) {
  if (!confirm('Delete this admin? They will no longer be able to log in. (To block for a while, switch them off instead.)')) return;
  busy(btn, api('DELETE', '/api/admin/admins/' + id).then(function (j) { toast(j.message); go('a-admins'); })).catch(function () { });
};

/* ---------------- my account ---------------- */
VIEWS['a-account'] = adminView('account', function () {
  var me = S.aMe, mods = me.modules;
  var rows = mods.filter(function (m) { return me.rights[m.key]; }).map(function (m) {
    return '<tr><td><a href="#a-' + m.key + '"><b>' + esc(m.name) + '</b></a><div class="tiny muted">' + esc(m.group) + '</div></td>' + ACT_LIST.map(function (a) {
      return '<td class="c">' + (m.actions.indexOf(a) < 0 ? '<span class="muted">—</span>' : me.rights[m.key].indexOf(a) >= 0 ? '<span style="color:var(--leaf)">' + I('check') + '</span>' : '<span style="color:var(--faint)">' + I('x') + '</span>') + '</td>';
    }).join('') + '</tr>';
  }).join('');
  return workShell('a', 'a-account', 'My account', esc(me.name) + (me.isSuper ? ' · full access' : ''),
    '<div class="cols"><div class="card"><h3>My access</h3><p class="small muted" style="margin-bottom:10px">' + (me.isSuper ? 'You have full access to every screen.' : 'Screens you can open and what you can do there. Ask a full-access admin for more.') + '</p>' +
      (rows ? '<div class="table-wrap"><table class="t perm"><thead><tr><th>Screen</th>' + ACT_LIST.map(function (a) { return '<th class="c">' + ACT_NAMES[a] + '</th>'; }).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>' : '<p class="muted">No screens yet.</p>') + '</div>' +
    '<form class="card stack" data-submit="changePw" novalidate><h3>Change my password</h3>' + pwField('cpOld', 'Current password') + pwField('cpNew', 'New password', 'new-password') + '<button class="btn line" type="submit">' + I('lock') + ' Change password</button></form></div>');
});
ACT.changePw = function (btn) { busy(btn, api('POST', '/api/admin/admins/me/password', { current: document.getElementById('cpOld').value, new: document.getElementById('cpNew').value }).then(function (j) { toast(j.message); render(); })).catch(function () { }); };

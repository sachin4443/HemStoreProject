using Dapper;
using static HemStore.Services.ExcelWriter;

namespace HemStore.Services
{
    /// <summary>
    /// The admin reports. Each report is one query with its columns; the same definition gives the table
    /// on the page and the Excel file. Dates are the days in India time, both ends included.
    /// </summary>
    public class ReportService
    {
        public record RCol(string Field, string Header, ColType Type, double Width = 14, bool Sum = false);

        /// <summary>Module: the admin screen whose rights also open this report (besides Reports &amp; Analytics).</summary>
        public record Report(string Key, string Title, string Group, string Module, string About, bool UsesDates, string Sql, RCol[] Cols);

        public const int MaxRows = 20000;

        private static string In(string col) => $"({col} AT TIME ZONE 'Asia/Kolkata')::date BETWEEN @d1 AND @d2";
        private const string Open = "('Assigned', 'Accepted', 'Packed', 'Shipped', 'Out for delivery')";

        public static readonly Report[] All =
        {
            // ------------------------------------------------------------ orders
            new("order-summary", "Order summary", "Orders", "tracking",
                "Total orders, how many went to vendors, how many reached students, and how many were cancelled.", true, $@"
                WITH o AS (SELECT status, amount, vendor_id, student_received_at FROM orders WHERE {In("placed_at")}),
                     t AS (SELECT count(*) AS n FROM o)
                SELECT x.stage, x.orders, x.amount, CASE WHEN t.n > 0 THEN round(x.orders * 100.0 / t.n, 1) END AS share
                FROM (
                    SELECT 1 AS k, 'Total orders placed' AS stage, count(*)::int AS orders, coalesce(sum(amount), 0) AS amount FROM o
                    UNION ALL SELECT 2, 'Waiting for verification', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status = 'Placed'
                    UNION ALL SELECT 3, 'Verified, waiting for a vendor', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status = 'Verified'
                    UNION ALL SELECT 4, 'Sent to vendors', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE vendor_id IS NOT NULL AND status <> 'Cancelled'
                    UNION ALL SELECT 5, 'With vendors, on the way', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status IN {Open}
                    UNION ALL SELECT 6, 'Delivered to students (completed)', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status = 'Delivered'
                    UNION ALL SELECT 7, 'Receipt confirmed by the student', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status = 'Delivered' AND student_received_at IS NOT NULL
                    UNION ALL SELECT 8, 'Cancelled (money refunded)', count(*)::int, coalesce(sum(amount), 0) FROM o WHERE status = 'Cancelled'
                ) x, t ORDER BY x.k",
                new RCol[] { new("stage", "Stage", ColType.Text, 36), new("orders", "Orders", ColType.Int, 12), new("amount", "Amount (₹)", ColType.Money, 16), new("share", "% of all orders", ColType.Decimal, 16) }),

            new("orders", "All orders (detailed)", "Orders", "tracking",
                "Every order with student, items, vendor, status and delivery.", true, $@"
                SELECT o.order_no, o.placed_at, o.student_name, o.student_id, o.student_class, o.school,
                       (SELECT string_agg(oi.name || ' x' || oi.qty, ', ' ORDER BY oi.id) FROM order_items oi WHERE oi.order_id = o.id) AS items,
                       (SELECT coalesce(sum(oi.qty), 0) FROM order_items oi WHERE oi.order_id = o.id)::int AS qty,
                       o.amount, o.status, v.business_name AS vendor, v.vendor_code, o.city, o.pincode, o.delivered_at,
                       CASE WHEN o.delivered_at IS NOT NULL THEN round((extract(epoch FROM (o.delivered_at - o.placed_at)) / 86400)::numeric, 1) END AS days,
                       o.received_by, CASE WHEN o.student_received_at IS NOT NULL THEN 'Yes' END AS confirmed, i.invoice_no
                FROM orders o LEFT JOIN vendors v ON v.id = o.vendor_id LEFT JOIN invoices i ON i.id = o.invoice_id
                WHERE {In("o.placed_at")} ORDER BY o.placed_at",
                new RCol[] { new("order_no", "Order", ColType.Text, 16), new("placed_at", "Placed", ColType.DateTime, 17), new("student_name", "Student", ColType.Text, 22),
                             new("student_id", "Student ID", ColType.Text, 11), new("student_class", "Class", ColType.Text, 9), new("school", "School", ColType.Text, 24),
                             new("items", "Items", ColType.Text, 36), new("qty", "Qty", ColType.Int, 7, true), new("amount", "Amount (₹)", ColType.Money, 13, true),
                             new("status", "Status", ColType.Text, 15), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 22), new("city", "City", ColType.Text, 14), new("pincode", "PIN", ColType.Text, 9),
                             new("delivered_at", "Delivered", ColType.DateTime, 17), new("days", "Days to deliver", ColType.Decimal, 10), new("received_by", "Received by", ColType.Text, 16),
                             new("confirmed", "Student confirmed", ColType.Text, 10), new("invoice_no", "Invoice", ColType.Text, 14) }),

            new("order-status", "Orders by status", "Orders", "tracking",
                "How many orders are at each step right now (orders placed in the period).", true, $@"
                SELECT s.status, count(o.id)::int AS orders, coalesce(sum(o.amount), 0) AS amount,
                       coalesce(sum((SELECT sum(oi.qty) FROM order_items oi WHERE oi.order_id = o.id)), 0)::int AS qty
                FROM unnest(ARRAY['Placed', 'Verified', 'Assigned', 'Accepted', 'Packed', 'Shipped', 'Out for delivery', 'Delivered', 'Cancelled']) WITH ORDINALITY s(status, k)
                LEFT JOIN orders o ON o.status = s.status AND {In("o.placed_at")}
                GROUP BY s.status, s.k ORDER BY s.k",
                new RCol[] { new("status", "Status", ColType.Text, 20), new("orders", "Orders", ColType.Int, 12, true), new("qty", "Items", ColType.Int, 12, true), new("amount", "Amount (₹)", ColType.Money, 16, true) }),

            new("daily", "Day-wise orders and redemptions", "Orders", "tracking",
                "For every day: orders placed, delivered and cancelled, and points redeemed.", true, $@"
                SELECT d::date AS day,
                       (SELECT count(*) FROM orders o WHERE (o.placed_at AT TIME ZONE 'Asia/Kolkata')::date = d::date)::int AS placed,
                       (SELECT coalesce(sum(amount), 0) FROM orders o WHERE (o.placed_at AT TIME ZONE 'Asia/Kolkata')::date = d::date AND o.status <> 'Cancelled') AS amount,
                       (SELECT count(*) FROM orders o WHERE (o.delivered_at AT TIME ZONE 'Asia/Kolkata')::date = d::date)::int AS delivered,
                       (SELECT count(*) FROM orders o WHERE o.status = 'Cancelled' AND (o.updated_at AT TIME ZONE 'Asia/Kolkata')::date = d::date)::int AS cancelled,
                       (SELECT coalesce(-sum(points), 0) FROM wallet_ledger l WHERE l.kind = 'redeem' AND (l.at AT TIME ZONE 'Asia/Kolkata')::date = d::date)::int AS redeemed,
                       (SELECT coalesce(sum(money), 0) FROM wallet_ledger l WHERE l.kind = 'redeem' AND (l.at AT TIME ZONE 'Asia/Kolkata')::date = d::date) AS money
                FROM generate_series(@d1::timestamp, @d2::timestamp, interval '1 day') d ORDER BY d",
                new RCol[] { new("day", "Date", ColType.Date, 13), new("placed", "Orders placed", ColType.Int, 13, true), new("amount", "Order value (₹)", ColType.Money, 15, true),
                             new("delivered", "Delivered", ColType.Int, 11, true), new("cancelled", "Cancelled", ColType.Int, 11, true),
                             new("redeemed", "Points redeemed", ColType.Int, 15, true), new("money", "Money from points (₹)", ColType.Money, 18, true) }),

            new("cancelled", "Cancelled orders", "Orders", "tracking",
                "Cancelled orders with the reason; the money went back to the student.", true, $@"
                SELECT o.order_no, o.placed_at, o.updated_at AS cancelled_at, o.student_name, o.student_id, o.school, o.amount, v.business_name AS vendor, v.vendor_code, o.cancel_reason,
                       (SELECT e.by_role || coalesce(' · ' || e.by_name, '') FROM order_events e WHERE e.order_id = o.id AND e.status = 'Cancelled' ORDER BY e.at DESC LIMIT 1) AS cancelled_by
                FROM orders o LEFT JOIN vendors v ON v.id = o.vendor_id
                WHERE o.status = 'Cancelled' AND {In("o.placed_at")} ORDER BY o.placed_at",
                new RCol[] { new("order_no", "Order", ColType.Text, 16), new("placed_at", "Placed", ColType.DateTime, 17), new("cancelled_at", "Cancelled", ColType.DateTime, 17),
                             new("student_name", "Student", ColType.Text, 22), new("student_id", "Student ID", ColType.Text, 11), new("school", "School", ColType.Text, 24),
                             new("amount", "Amount refunded (₹)", ColType.Money, 16, true), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 20), new("cancel_reason", "Reason", ColType.Text, 36),
                             new("cancelled_by", "Cancelled by", ColType.Text, 20) }),

            // ------------------------------------------------------------ vendors
            new("vendors", "Vendor list (full details)", "Vendors", "vendors",
                "Every shop with contact, GST, PAN, bank, delivery area, status and documents.", false, @"
                SELECT v.id, v.vendor_code, v.business_name, v.owner_name, v.email, v.phone, v.gstin, v.pan, v.address, v.pincode, v.city, v.state, v.pin_from, v.pin_to, v.delivery_days, v.categories,
                       v.bank_name, v.bank_account, v.bank_ifsc, v.status, v.applied_at, v.reviewed_at, v.reviewed_by, v.review_note, v.last_login_at,
                       (SELECT count(*) FROM products p WHERE p.vendor_id = v.id AND p.status = 'Live')::int AS live_products,
                       (SELECT count(*) FROM vendor_documents d WHERE d.vendor_id = v.id)::int AS documents
                FROM vendors v ORDER BY v.business_name",
                new RCol[] { new("vendor_code", "Vendor code", ColType.Text, 12), new("business_name", "Shop", ColType.Text, 26), new("owner_name", "Owner", ColType.Text, 20), new("email", "Email", ColType.Text, 26),
                             new("phone", "Phone", ColType.Text, 13), new("gstin", "GSTIN", ColType.Text, 18), new("pan", "PAN", ColType.Text, 12), new("address", "Address", ColType.Text, 34),
                             new("pincode", "Shop PIN", ColType.Text, 9), new("city", "City", ColType.Text, 14), new("state", "State", ColType.Text, 16), new("pin_from", "PIN from", ColType.Text, 9), new("pin_to", "PIN to", ColType.Text, 9), new("delivery_days", "Delivery time", ColType.Text, 11),
                             new("categories", "Sells", ColType.Text, 28), new("bank_name", "Bank account name", ColType.Text, 22), new("bank_account", "Account number", ColType.Text, 20),
                             new("bank_ifsc", "IFSC", ColType.Text, 13), new("status", "Status", ColType.Text, 11), new("applied_at", "Applied", ColType.Date, 12),
                             new("reviewed_at", "Reviewed", ColType.Date, 12), new("reviewed_by", "Reviewed by", ColType.Text, 16), new("review_note", "Note", ColType.Text, 24),
                             new("last_login_at", "Last login", ColType.DateTime, 17), new("live_products", "Live products", ColType.Int, 10, true), new("documents", "Documents", ColType.Int, 10) }),

            new("vendor-orders", "Vendor-wise orders", "Vendors", "vendors",
                "Orders given to each vendor, how many they delivered and how fast.", true, $@"
                SELECT v.business_name AS vendor, v.vendor_code, v.city, v.status AS vendor_status,
                       count(o.id)::int AS given,
                       count(o.id) FILTER (WHERE o.status IN {Open})::int AS open,
                       count(o.id) FILTER (WHERE o.status = 'Delivered')::int AS delivered,
                       count(o.id) FILTER (WHERE o.status = 'Cancelled')::int AS cancelled,
                       coalesce(sum(o.amount) FILTER (WHERE o.status = 'Delivered'), 0) AS delivered_value,
                       round(avg(extract(epoch FROM (o.delivered_at - o.placed_at)) / 86400) FILTER (WHERE o.status = 'Delivered')::numeric, 1) AS avg_days,
                       count(o.id) FILTER (WHERE o.student_received_at IS NOT NULL)::int AS confirmed
                FROM vendors v LEFT JOIN orders o ON o.vendor_id = v.id AND {In("o.placed_at")}
                WHERE v.status IN ('Active', 'Suspended')
                GROUP BY v.id, v.business_name, v.city, v.status ORDER BY given DESC, v.business_name",
                new RCol[] { new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 26), new("city", "City", ColType.Text, 14), new("vendor_status", "Shop status", ColType.Text, 11),
                             new("given", "Orders given", ColType.Int, 12, true), new("open", "On the way", ColType.Int, 11, true), new("delivered", "Delivered", ColType.Int, 11, true),
                             new("cancelled", "Cancelled", ColType.Int, 11, true), new("delivered_value", "Delivered value (₹)", ColType.Money, 17, true),
                             new("avg_days", "Avg days to deliver", ColType.Decimal, 14), new("confirmed", "Confirmed by students", ColType.Int, 14, true) }),

            // ------------------------------------------------------------ payments
            new("vendor-payments", "Vendor-wise payment balance", "Payments", "payments|invoices",
                "For each vendor, as of today: delivered, invoiced, approved, paid and still due.", false, @"
                SELECT v.business_name AS vendor, v.vendor_code, v.bank_name, v.bank_account, v.bank_ifsc,
                       coalesce((SELECT sum(o.amount) FROM orders o WHERE o.vendor_id = v.id AND o.status = 'Delivered'), 0) AS delivered,
                       coalesce((SELECT sum(o.amount) FROM orders o WHERE o.vendor_id = v.id AND o.status = 'Delivered' AND o.invoice_id IS NULL), 0) AS not_invoiced,
                       coalesce((SELECT sum(i.amount) FROM invoices i WHERE i.vendor_id = v.id AND i.status = 'Submitted'), 0) AS to_check,
                       coalesce((SELECT sum(i.amount) FROM invoices i WHERE i.vendor_id = v.id AND i.status = 'Approved'), 0) AS to_pay,
                       coalesce((SELECT sum(i.amount) FROM invoices i WHERE i.vendor_id = v.id AND i.status = 'Paid'), 0) AS paid,
                       (SELECT max(i.paid_at) FROM invoices i WHERE i.vendor_id = v.id AND i.status = 'Paid') AS last_paid
                FROM vendors v WHERE v.status IN ('Active', 'Suspended') ORDER BY v.business_name",
                new RCol[] { new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 26), new("bank_name", "Bank account name", ColType.Text, 22), new("bank_account", "Account number", ColType.Text, 20),
                             new("bank_ifsc", "IFSC", ColType.Text, 13), new("delivered", "Delivered value (₹)", ColType.Money, 16, true), new("not_invoiced", "Not invoiced yet (₹)", ColType.Money, 16, true),
                             new("to_check", "Invoices to check (₹)", ColType.Money, 16, true), new("to_pay", "Approved, to pay (₹)", ColType.Money, 16, true),
                             new("paid", "Paid (₹)", ColType.Money, 16, true), new("last_paid", "Last payment", ColType.Date, 13) }),

            new("payments", "Invoices and payments", "Payments", "payments|invoices",
                "Every vendor invoice sent in the period, who checked it, and how and when it was paid.", true, $@"
                SELECT i.invoice_no, v.business_name AS vendor, v.vendor_code, v.gstin, i.invoice_date,
                       (SELECT count(*) FROM orders o WHERE o.invoice_id = i.id)::int AS orders, i.amount, i.status,
                       i.submitted_at, i.approved_by, i.approved_at, i.review_note, i.paid_at, i.pay_mode, i.utr, i.paid_by,
                       CASE WHEN i.paid_at IS NOT NULL THEN round((extract(epoch FROM (i.paid_at - i.submitted_at)) / 86400)::numeric, 1) END AS days
                FROM invoices i JOIN vendors v ON v.id = i.vendor_id
                WHERE {In("i.submitted_at")} ORDER BY i.submitted_at",
                new RCol[] { new("invoice_no", "Invoice", ColType.Text, 16), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 24), new("gstin", "GSTIN", ColType.Text, 18),
                             new("invoice_date", "Invoice date", ColType.Date, 12), new("orders", "Orders", ColType.Int, 8, true), new("amount", "Amount (₹)", ColType.Money, 14, true),
                             new("status", "Status", ColType.Text, 11), new("submitted_at", "Sent", ColType.DateTime, 17), new("approved_by", "Checked by", ColType.Text, 16),
                             new("approved_at", "Checked on", ColType.DateTime, 17), new("review_note", "Note", ColType.Text, 22), new("paid_at", "Paid on", ColType.DateTime, 17),
                             new("pay_mode", "Mode", ColType.Text, 8), new("utr", "UTR", ColType.Text, 20), new("paid_by", "Paid by", ColType.Text, 16), new("days", "Days to pay", ColType.Decimal, 10) }),

            new("paid", "Payments made", "Payments", "payments",
                "Bank payments to vendors in the period, with UTR and bank details.", true, $@"
                SELECT i.paid_at, v.business_name AS vendor, v.vendor_code, i.invoice_no, i.amount, i.pay_mode, i.utr, i.paid_by, v.bank_name, v.bank_account, v.bank_ifsc
                FROM invoices i JOIN vendors v ON v.id = i.vendor_id
                WHERE i.status = 'Paid' AND {In("i.paid_at")} ORDER BY i.paid_at",
                new RCol[] { new("paid_at", "Paid on", ColType.DateTime, 17), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 24), new("invoice_no", "Invoice", ColType.Text, 16),
                             new("amount", "Amount (₹)", ColType.Money, 14, true), new("pay_mode", "Mode", ColType.Text, 8), new("utr", "UTR", ColType.Text, 22), new("paid_by", "Paid by", ColType.Text, 16),
                             new("bank_name", "Bank account name", ColType.Text, 22), new("bank_account", "Account number", ColType.Text, 20), new("bank_ifsc", "IFSC", ColType.Text, 13) }),

            // ------------------------------------------------------------ products and stock
            new("stock", "Stock report", "Products & stock", "products",
                "Stock left for every product, its value, what sold in the period, and stock alerts.", true, $@"
                SELECT p.id, p.name, k.name AS category, coalesce(v.business_name, 'HEM') AS vendor, v.vendor_code, p.price, p.mrp, p.stock,
                       (p.price * p.stock) AS stock_value,
                       (SELECT coalesce(sum(oi.qty), 0) FROM order_items oi JOIN orders o ON o.id = oi.order_id
                        WHERE oi.product_id = p.id AND o.status <> 'Cancelled' AND {In("o.placed_at")})::int AS sold,
                       p.status,
                       CASE WHEN p.stock = 0 THEN 'Out of stock' WHEN p.stock < 10 THEN 'Low stock' ELSE 'OK' END AS alert,
                       p.updated_at
                FROM products p JOIN categories k ON k.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id
                ORDER BY (p.stock = 0) DESC, p.stock, p.name",
                new RCol[] { new("name", "Product", ColType.Text, 30), new("category", "Category", ColType.Text, 16), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 22),
                             new("price", "Price (₹)", ColType.Money, 11), new("mrp", "MRP (₹)", ColType.Money, 11), new("stock", "Stock left", ColType.Int, 10, true),
                             new("stock_value", "Stock value (₹)", ColType.Money, 15, true), new("sold", "Sold in period", ColType.Int, 12, true), new("status", "Status", ColType.Text, 10),
                             new("alert", "Alert", ColType.Text, 13), new("updated_at", "Last changed", ColType.Date, 13) }),

            new("product-sales", "Product-wise sales", "Products & stock", "products",
                "Which products students ordered most in the period.", true, $@"
                SELECT oi.product_id AS id, oi.name, k.name AS category, coalesce(v.business_name, 'HEM') AS vendor, v.vendor_code,
                       count(DISTINCT o.id)::int AS orders, sum(oi.qty)::int AS qty, sum(oi.qty * oi.price) AS amount,
                       sum(oi.qty) FILTER (WHERE o.status = 'Delivered')::int AS delivered
                FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
                JOIN categories k ON k.id = p.category_id LEFT JOIN vendors v ON v.id = p.vendor_id
                WHERE o.status <> 'Cancelled' AND {In("o.placed_at")}
                GROUP BY oi.product_id, oi.name, k.name, v.business_name, v.vendor_code ORDER BY qty DESC",
                new RCol[] { new("name", "Product", ColType.Text, 30), new("category", "Category", ColType.Text, 16), new("vendor_code", "Vendor code", ColType.Text, 12), new("vendor", "Vendor", ColType.Text, 22),
                             new("orders", "Orders", ColType.Int, 9, true), new("qty", "Qty ordered", ColType.Int, 11, true), new("delivered", "Qty delivered", ColType.Int, 12, true),
                             new("amount", "Amount (₹)", ColType.Money, 14, true) }),

            new("category-sales", "Category-wise sales", "Products & stock", "products",
                "Orders and amount for each category in the period.", true, $@"
                WITH s AS (SELECT p.category_id, o.id AS order_id, oi.qty, oi.qty * oi.price AS amount
                           FROM order_items oi JOIN orders o ON o.id = oi.order_id JOIN products p ON p.id = oi.product_id
                           WHERE o.status <> 'Cancelled' AND {In("o.placed_at")})
                SELECT k.name AS category,
                       (SELECT count(*) FROM products p WHERE p.category_id = k.id AND p.status = 'Live')::int AS live,
                       count(DISTINCT s.order_id)::int AS orders, coalesce(sum(s.qty), 0)::int AS qty, coalesce(sum(s.amount), 0) AS amount
                FROM categories k LEFT JOIN s ON s.category_id = k.id
                GROUP BY k.id, k.name ORDER BY amount DESC, k.name",
                new RCol[] { new("category", "Category", ColType.Text, 22), new("live", "Live products", ColType.Int, 12, true), new("orders", "Orders", ColType.Int, 10, true),
                             new("qty", "Items", ColType.Int, 10, true), new("amount", "Amount (₹)", ColType.Money, 15, true) }),

            // ------------------------------------------------------------ students and points
            new("students", "Student-wise points and orders", "Students & points", "wallets",
                "For each student: points earned, redeemed, money given and spent in the period, and money left now.", true, $@"
                SELECT s.student_id, s.name, s.username, concat_ws(' – ', s.standard, s.division) AS class, s.school, s.city,
                       s.last_total_points AS earned,
                       coalesce(-sum(l.points) FILTER (WHERE l.kind = 'redeem' AND {In("l.at")}), 0)::int AS redeemed,
                       coalesce(sum(l.money) FILTER (WHERE l.kind = 'redeem' AND {In("l.at")}), 0) AS money_given,
                       coalesce(-sum(l.money) FILTER (WHERE l.kind = 'order' AND {In("l.at")}), 0) AS spent,
                       coalesce(sum(l.money) FILTER (WHERE l.kind = 'refund' AND {In("l.at")}), 0) AS refunds,
                       coalesce(sum(l.points) FILTER (WHERE l.kind = 'adjust' AND {In("l.at")}), 0)::int AS adjusted,
                       (SELECT count(*) FROM orders o WHERE o.student_id = s.student_id AND {In("o.placed_at")})::int AS orders,
                       coalesce(sum(l.money), 0) AS money_now,
                       greatest(max(l.at), s.last_seen_at) AS last_at
                FROM students s LEFT JOIN wallet_ledger l ON l.student_id = s.student_id
                GROUP BY s.student_id ORDER BY redeemed DESC, s.name",
                new RCol[] { new("student_id", "Student ID", ColType.Text, 11), new("name", "Student", ColType.Text, 22), new("username", "Username", ColType.Text, 14),
                             new("class", "Class", ColType.Text, 9), new("school", "School", ColType.Text, 24), new("city", "City", ColType.Text, 13),
                             new("earned", "Points earned (HEM Virtues)", ColType.Int, 15, true), new("redeemed", "Points redeemed", ColType.Int, 13, true),
                             new("money_given", "Money from points (₹)", ColType.Money, 16, true), new("orders", "Orders", ColType.Int, 9, true), new("spent", "Spent (₹)", ColType.Money, 13, true),
                             new("refunds", "Refunds (₹)", ColType.Money, 12, true), new("adjusted", "Points adjusted", ColType.Int, 12, true),
                             new("money_now", "Money left now (₹)", ColType.Money, 15, true), new("last_at", "Last activity", ColType.DateTime, 17) }),

            new("schools", "School-wise report", "Students & points", "wallets",
                "Students, points redeemed and orders for each school in the period.", true, $@"
                WITH st AS (SELECT student_id, coalesce(nullif(school, ''), '—') AS school FROM students),
                     r AS (SELECT l.student_id, -l.points AS pts, l.money FROM wallet_ledger l WHERE l.kind = 'redeem' AND {In("l.at")}),
                     od AS (SELECT coalesce(nullif(o.school, ''), '—') AS school, count(*) AS n, sum(o.amount) AS amt
                            FROM orders o WHERE o.status <> 'Cancelled' AND {In("o.placed_at")} GROUP BY 1)
                SELECT st.school, count(DISTINCT st.student_id)::int AS students, count(DISTINCT r.student_id)::int AS redeemers,
                       coalesce(sum(r.pts), 0)::int AS redeemed, coalesce(sum(r.money), 0) AS money_given,
                       coalesce(max(od.n), 0)::int AS orders, coalesce(max(od.amt), 0) AS spent
                FROM st LEFT JOIN r ON r.student_id = st.student_id LEFT JOIN od ON od.school = st.school
                GROUP BY st.school ORDER BY redeemed DESC, st.school",
                new RCol[] { new("school", "School", ColType.Text, 30), new("students", "Students using the store", ColType.Int, 14, true), new("redeemers", "Students who redeemed", ColType.Int, 14, true),
                             new("redeemed", "Points redeemed", ColType.Int, 14, true), new("money_given", "Money from points (₹)", ColType.Money, 16, true),
                             new("orders", "Orders", ColType.Int, 10, true), new("spent", "Order value (₹)", ColType.Money, 15, true) }),

            new("wallet", "Wallet transactions", "Students & points", "wallets",
                "Every redemption, order payment, refund and admin adjustment in the period.", true, $@"
                SELECT l.at, l.student_id, s.name, s.school,
                       CASE l.kind WHEN 'redeem' THEN 'Points redeemed' WHEN 'order' THEN 'Order paid' WHEN 'refund' THEN 'Refund' ELSE 'Admin adjustment' END AS kind,
                       l.points, l.money, o.order_no, l.note, l.by_name
                FROM wallet_ledger l LEFT JOIN students s ON s.student_id = l.student_id LEFT JOIN orders o ON o.id = l.order_id
                WHERE {In("l.at")} ORDER BY l.at, l.id",
                new RCol[] { new("at", "Date", ColType.DateTime, 17), new("student_id", "Student ID", ColType.Text, 11), new("name", "Student", ColType.Text, 22), new("school", "School", ColType.Text, 24),
                             new("kind", "Type", ColType.Text, 17), new("points", "Points", ColType.Int, 10, true), new("money", "Money (₹)", ColType.Money, 13, true),
                             new("order_no", "Order", ColType.Text, 16), new("note", "Note", ColType.Text, 30), new("by_name", "By", ColType.Text, 16) }),
        };

        public static Report? Find(string key) => All.FirstOrDefault(r => r.Key == key);

        public static string TypeName(ColType t) => t switch
        {
            ColType.Int => "int", ColType.Money => "money", ColType.Decimal => "decimal", ColType.Date => "date", ColType.DateTime => "datetime", _ => "text"
        };

        /// <summary>Sr. No. (1, 2, 3 ...) in the order of the rows: the first column of every report, on the page and in Excel.</summary>
        public static readonly RCol SrNo = new("sr_no", "Sr. No.", ColType.Int, 8);

        /// <summary>The columns as shown and exported: Sr. No. first, then the report's own columns.</summary>
        public static RCol[] ColumnsOf(Report r) => new[] { SrNo }.Concat(r.Cols).ToArray();

        public record Result(Report Report, DateTime From, DateTime To, List<object?[]> Rows, object?[]? Totals, bool Cut);

        private readonly Db _db;
        public ReportService(Db db) => _db = db;

        public async Task<Result> RunAsync(Report r, DateTime from, DateTime to)
        {
            await using var c = await _db.OpenAsync();
            var raw = await c.QueryAsync(r.Sql, new { d1 = DateTime.SpecifyKind(from.Date, DateTimeKind.Unspecified), d2 = DateTime.SpecifyKind(to.Date, DateTimeKind.Unspecified) }, commandTimeout: 120);
            var rows = new List<object?[]>();
            bool cut = false;
            foreach (IDictionary<string, object?> d in raw)
            {
                if (rows.Count >= MaxRows) { cut = true; break; }
                var row = new object?[r.Cols.Length + 1];
                row[0] = rows.Count + 1;   // Sr. No.
                for (int i = 0; i < r.Cols.Length; i++)
                    row[i + 1] = d.TryGetValue(r.Cols[i].Field, out var v) && v is not DBNull ? v : null;
                rows.Add(row);
            }
            object?[]? totals = null;
            if (r.Cols.Any(x => x.Sum) && rows.Count > 0)
            {
                var cols = ColumnsOf(r);
                totals = new object?[cols.Length];
                totals[0] = "Total";
                for (int i = 1; i < cols.Length; i++)
                    if (cols[i].Sum) totals[i] = rows.Sum(x => x[i] == null ? 0m : Convert.ToDecimal(x[i]));
            }
            return new Result(r, from, to, rows, totals, cut);
        }
    }
}

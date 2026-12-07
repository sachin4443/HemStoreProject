# HEM-Store

Students turn the points they earn in **HEM Virtues** into gifts. One ASP.NET Core (.NET 10) app
serves both the API (`/api/...`) and the web pages (`wwwroot`), so `dotnet run` starts everything
and `dotnet publish` puts everything in one folder.

Three portals in one site:

| Who | Logs in with | Can |
|---|---|---|
| Student | HEM Virtues ID and password, or the **Redeem in HEM Store** button on the HEM Virtues dashboard | redeem points into shopping money, shop, wishlist, cart, order, track, confirm delivery |
| Vendor (shop) | e-mail + password, after registering and HEM approval | products (sent for approval), assigned orders, status, delivery proof (photo + student's code), invoices, payments |
| Admin (HEM team) | e-mail + password | dashboard, points rules, student wallets, products and categories, vendor approval, full vendor details and documents, order verification and assignment, tracking, invoices, payments, 16 reports with Excel download, admins and their access |

## How points work

* HEM Virtues owns the student account and the **earned** points (the "Total Marks" card on the
  student dashboard, from `hf_sp_getstudentmaincourses`).
* HEM-Store keeps everything that happens in the store (`wallet_ledger`): redemptions, orders, refunds
  and admin adjustments.
* **Points left = earned in HEM Virtues + admin adjustments − points redeemed.**
  **Shopping money = money from redeemed points − orders + refunds.**
* Redeeming always asks HEM Virtues for the live total and locks the student's wallet, so a double
  click cannot spend the same points twice.

## Admin access rights

Every admin menu is a screen with its own rights: **View**, and where they apply **Add**, **Edit**,
**Delete** and **Excel export** (set per admin in *Admins & Access*). A *full access* admin can do
everything. The server checks the rights on every API call (`Services/AdminAccess.cs`); the pages
only hide what an admin cannot use.

* The first admin, and admins that existed before rights were added, have full access.
* An admin can give only the rights they have; only a full-access admin can make another one.
* There is always at least one active full-access admin; nobody can switch off or delete themselves.
* Deleting is allowed only where nothing depends on it: a vendor, product or category that was never
  used in an order. Otherwise pause / hide it. Adds, changes, deletes and downloads are listed in the
  activity log (`admin_log`).

## Reports

*Reports & Analytics* lists 16 reports (`Services/ReportService.cs`), each with a date range and an
Excel (.xlsx) download: order summary (placed, sent to vendors, delivered to students, cancelled), all
orders, orders by status, day-wise, cancelled orders, vendor list with full details, vendor-wise
orders, vendor-wise payment balance, invoices and payments, payments made, stock, product-wise and
category-wise sales, student-wise, school-wise and wallet transactions. Dates are India days.
Every report and list starts with a Sr. No. column (1, 2, 3 … in the order shown); database IDs are not
shown or exported.

## Vendor invoices

Vendors add the invoice file in one of three ways: **Upload PDF**, **Upload image** (JPG, JPEG, PNG) or
**Take a photo** (phones open their camera; computers use the webcam, which browsers allow only on
https or localhost, otherwise the vendor chooses a photo instead). Photos are shrunk in the browser,
shown for a check before sending, and checked again on the server by their first bytes (5 MB at most).
Admins and the vendor can open or download the file.

## How the two sites talk

Both sites share one secret (at least 32 characters). Nothing secret is stored in git.

* **Redeem button** – HEM Virtues signs a ticket (HMAC-SHA256, valid 2 minutes) and sends the student
  to `https://store.../sso?ticket=...`. The store checks the signature and time and accepts each ticket
  only once (`sso_tickets_used`). No password travels.
* **Store login page** – the store asks HEM Virtues (`POST /api/hemstore-bridge/login`, signed) whether
  the ID and password are right. The store never stores student passwords.
* **Points** – `GET /api/hemstore-bridge/students/{id}` (signed) returns the profile and total points.

## Run on a developer machine

1. PostgreSQL must be running (user `postgres`, password as in `appsettings.Development.json`).
2. Open the project and press F5 (or `dotnet run`). **The database `HemStore` and all its tables are
   created automatically** at start-up (Services/DbMigrator.cs runs `Database/HemStore_Create.sql`,
   which only adds what is missing, so every start is safe). Turn it off with `HemStore:AutoMigrate = false`.
3. The store opens at `https://localhost:7200`. HEM Virtues runs at `https://localhost:7150`.
   Both `appsettings.Development.json` files already carry the same development shared secret,
   so the **Redeem in HEM Store** button and the store's student login work at once.
4. The first visit shows **Create the first admin** (works only while there is no admin).

The connection string and the shared secret in `appsettings.Development.json` are for development
only. Use your own values on the server (below).

## Publish

```bash
dotnet publish -c Release -o publish
```

Copy the `publish` folder to the server (IIS: `web.config` is included). On the server set, as
environment variables or in the IIS application settings (not in files in git):

* `ConnectionStrings__HemStore`
* `HemVirtues__SharedSecret` (same value as `HemStore__SharedSecret` in HEM Virtues)
* `HemVirtues__BaseUrl` = `https://www.hemvirtues.com` (already the default in `appsettings.json`)

and in HEM Virtues: `HemStore__StoreUrl` = `https://store.hemvirtues.com` (default) and
`HemStore__SharedSecret`.

Uploaded files (product photos, delivery photos, invoices, vendor documents) are saved in `App_Data`
next to the app (`HemStore:UploadFolder` to change it). Back this folder up; it is not part of a publish.

## Project layout

```
Program.cs                 start-up: database, login cookie, rate limit, API + pages
Controllers/               AuthController (logins, /sso), StoreController (student),
                           VendorController, AdminController, MediaController (product photos)
Services/                  Db, StoreSettings, HemVirtuesClient (signed calls), WalletService,
                           OrderService (order flow), FileStore (checked uploads)
Database/HemStore_Create.sql
wwwroot/                   index.html, css/, js/ (core, auth, student, vendor, admin), img/
```

## Security notes

* Cookie login (HttpOnly, SameSite=Lax); every change through the API needs the
  `X-Requested-With` header (blocks cross-site form posts).
* 30 login tries a minute per address; vendor and admin accounts lock for 15 minutes after 5 wrong
  passwords. Passwords are hashed (ASP.NET Core Identity hasher).
* Uploads are checked by their first bytes (JPG/PNG/WEBP/PDF, 5 MB). Delivery photos, invoices and
  vendor documents are only served to the people allowed to see them.
* Students see only their own orders; vendors only the orders given to them; the delivery code is
  shown to the student until delivery and is needed to mark an order delivered.

## Vendor registration checks

- Business name and owner name: letters (A–Z) and spaces only, checked in the browser and on the server.
- Mobile number: 10 digits starting with 6–9. PIN codes: 6 digits. The PAN must match characters 3–12 of the GSTIN.
- Password and bank account number must be typed twice.
- **PIN code → city and state:** when the shop PIN code is typed, the page calls `GET /api/pincode/{pin}`.
  The server asks India Post (`https://api.postalpincode.in`, can be changed with `HemStore:PincodeApi`) and keeps the answer for 7 days.
  The IIS server needs internet access to that site. If the lookup fails, the vendor types city and state by hand.
- The same lookup works on every PIN code field: student delivery address, vendor registration, admin vendor edit;
  the "deliver from / to" PIN fields show the place under the box.

## Vendor code

- Every shop gets a vendor code automatically: **HSV** (HEM Store Vendor) + a 5-digit number, e.g. `HSV00012`.
  The database makes it from the vendor's id (`vendors.vendor_code`, a generated column), so it never repeats or changes,
  and shops that already exist get theirs when the app starts.
- The vendor sees it after registering and on their dashboard, and can log in with it instead of the email.
- Admin screens show it wherever a vendor appears (dashboard, vendors, approval, products, assignment, tracking,
  invoices, payments); it links to the vendor's page. Vendor search accepts the code.
- Every report and Excel export that has a vendor has a "Vendor code" column.

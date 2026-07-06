# Library Book Acquisition & Vendor Quotation System

A small system for Central Library, IIT Jammu:

1. Librarian (admin) enters a book's bibliographic details.
2. All active vendors get an automatic email with the book's details and a deadline.
3. Vendors log in to `vendor.html` with their own ID/password and submit price,
   currency, discount %, and supply time before the deadline.
4. The admin dashboard (`admin.html`) automatically highlights the recommended vendor:
   - **Book above ₹10,000** → vendor with the **highest discount %** is highlighted.
   - **Book ₹10,000 or below** → vendor with the **shortest supply time** is highlighted.
5. Admin clicks "Place Order" to lock in the recommended vendor.

## Files

| File | Purpose |
|---|---|
| `admin.html` | Librarian dashboard — add books, manage vendors, view/award quotes |
| `vendor.html` | Vendor portal — login, view open requests, submit quotes |
| `firebase-config.js` | Shared Firebase setup + the highlighting logic (`pickWinningQuote`) |
| `functions/index.js` | Cloud Functions — sends emails via SendGrid, creates vendor logins |
| `firestore.rules` | Security rules so vendors can only edit their own quote, before the deadline |

## One-time setup

### 1. Create a Firebase project
Go to https://console.firebase.google.com → Add project (or reuse your existing
Course-Guide-Even Firebase project if you'd rather keep everything in one place —
just use a separate collection prefix if so).

### 2. Enable services
- **Authentication** → Sign-in method → enable **Email/Password**.
- **Firestore Database** → Create database (production mode).
- **Functions** → requires the project to be on the **Blaze (pay-as-you-go)** plan
  (outbound network calls to SendGrid require Blaze; the free tier still covers
  very low volume for a small library).

### 3. Get a SendGrid API key
- Sign up at https://sendgrid.com (free tier: 100 emails/day, plenty for this use case).
- Verify a sender email (e.g. `library@iitjammu.ac.in`) under Sender Authentication.
- Create an API key with "Mail Send" permission.

### 4. Fill in `firebase-config.js`
Copy your web app config from Firebase Console → Project Settings → General →
"Your apps" into the `firebaseConfig` object at the top of `firebase-config.js`.

### 5. Deploy Cloud Functions
```bash
npm install -g firebase-tools
firebase login
cd book-acquisition-system
firebase init functions   # choose "Use an existing project", point to functions/ folder
cd functions
npm install

# set your secrets
firebase functions:config:set \
  sendgrid.key="YOUR_SENDGRID_API_KEY" \
  sendgrid.from="library@iitjammu.ac.in" \
  app.vendor_url="https://YOUR-DOMAIN/vendor.html" \
  app.admin_url="https://YOUR-DOMAIN/admin.html"

firebase deploy --only functions
```

### 6. Deploy security rules
```bash
firebase deploy --only firestore:rules
```

### 7. Create your admin account
- Firebase Console → Authentication → Add user → your email + password.
- Firestore → create a collection `admins` → document ID = **that user's UID**
  (copy the UID from the Authentication tab) → any single field, e.g. `role: "admin"`.

### 8. Host the two HTML pages
Since you already deploy static sites on Render for Course-Guide-Even, the
simplest option is to add `admin.html` and `vendor.html` (plus `firebase-config.js`)
to that same static site, or create a small second static site for this.
Firebase Hosting is also a one-command option if you'd rather keep it all in Firebase:
```bash
firebase init hosting
firebase deploy --only hosting
```

## Day-to-day use

1. Open `admin.html`, log in, add vendors once (each gets an emailed login).
2. Whenever a new book needs quotes, fill in the "Add New Book Acquisition" form
   and set a deadline — vendors are emailed automatically.
3. Vendors log in to `vendor.html` and submit their quote before the deadline.
   The Firestore security rule blocks submissions after the deadline time.
4. Back on `admin.html`, expand the book to see all quotes — the recommended
   vendor is highlighted in green with a "★ RECOMMENDED" tag, following the
   ₹10,000 rule automatically.
5. Click "Place Order" to record the decision.

## Notes / things worth knowing

- **Currency**: vendors can quote in INR, USD, GBP, or EUR. The ₹10,000 threshold
  compares against the *estimated price you enter in INR*, not the vendor's quoted
  currency — so foreign-currency quotes are still ranked by discount % or supply
  days as usual, just be aware the comparison threshold itself is always in INR.
- **Deadline enforcement** happens in two places: the vendor page hides the form
  once the deadline passes, and the Firestore rule independently blocks writes
  after the deadline (so it can't be bypassed by editing the page).
- **Editing an existing vendor's email or deactivating them**: currently done by
  editing the `vendors` collection directly in the Firestore console. Happy to
  add an "edit/deactivate vendor" button to `admin.html` if useful.
- **Multiple copies of the same title from different sellers**: currently one
  acquisition = one book title = one set of quotes. If you frequently need several
  parallel quote rounds for the same title, that's a small addition.

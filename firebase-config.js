// ============================================================
// FIREBASE CONFIG — fill this in with YOUR project's values.
// Find these under: Firebase Console > Project Settings > General
// > "Your apps" > SDK setup and configuration
// ============================================================
const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

firebase.initializeApp(firebaseConfig);
const auth = firebase.auth();
const db = firebase.firestore();
const functions = firebase.functions();

// ------------------------------------------------------------
// Shared constant: threshold that decides which rule applies
// ------------------------------------------------------------
const HIGH_VALUE_THRESHOLD_INR = 10000;

// ------------------------------------------------------------
// Given a book's estimated price and an array of quote objects
// { vendorId, vendorName, price, currency, discountPercent, supplyDays }
// returns the winning quote object (or null if no quotes yet).
// ------------------------------------------------------------
function pickWinningQuote(estimatedPriceINR, quotes) {
  if (!quotes || quotes.length === 0) return null;

  if (Number(estimatedPriceINR) > HIGH_VALUE_THRESHOLD_INR) {
    // Above ₹10,000 → highest discount % wins
    return quotes.reduce((best, q) =>
      Number(q.discountPercent) > Number(best.discountPercent) ? q : best
    );
  } else {
    // ₹10,000 or below → shortest supply time wins
    return quotes.reduce((best, q) =>
      Number(q.supplyDays) < Number(best.supplyDays) ? q : best
    );
  }
}

function formatDate(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
}

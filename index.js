const functions = require("firebase-functions");
const admin = require("firebase-admin");
const sgMail = require("@sendgrid/mail");

admin.initializeApp();
const db = admin.firestore();

// ============================================================
// SETUP:
//   firebase functions:config:set sendgrid.key="YOUR_SENDGRID_API_KEY" \
//                                  sendgrid.from="library@iitjammu.ac.in" \
//                                  app.vendor_url="https://your-site.web.app/vendor.html" \
//                                  app.admin_url="https://your-site.web.app/admin.html"
// ============================================================
sgMail.setApiKey(functions.config().sendgrid.key);
const FROM_EMAIL = functions.config().sendgrid.from;
const VENDOR_URL = functions.config().app.vendor_url;

// ------------------------------------------------------------
// Callable: admin adds a new book -> email every active vendor
// ------------------------------------------------------------
exports.notifyVendorsOfNewBook = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "Admin login required.");
  }

  const { acquisitionId } = data;
  const acqDoc = await db.collection("acquisitions").doc(acquisitionId).get();
  if (!acqDoc.exists) {
    throw new functions.https.HttpsError("not-found", "Acquisition not found.");
  }
  const acq = acqDoc.data();
  const deadlineStr = acq.deadline.toDate().toLocaleDateString("en-IN", {
    day: "2-digit", month: "long", year: "numeric"
  });

  const vendorsSnap = await db.collection("vendors").where("active", "==", true).get();
  if (vendorsSnap.empty) {
    return { sent: 0, message: "No active vendors to notify." };
  }

  const messages = vendorsSnap.docs.map((doc) => {
    const v = doc.data();
    return {
      to: v.email,
      from: FROM_EMAIL,
      subject: `New Book Quotation Request: ${acq.title}`,
      html: `
        <p>Dear ${v.name},</p>
        <p>Central Library, IIT Jammu invites your quotation for the following title:</p>
        <table cellpadding="6" style="border-collapse:collapse;border:1px solid #ccc;">
          <tr><td><b>Title</b></td><td>${acq.title}</td></tr>
          <tr><td><b>Author</b></td><td>${acq.author || "-"}</td></tr>
          <tr><td><b>Publisher</b></td><td>${acq.publisher || "-"}</td></tr>
          <tr><td><b>Edition</b></td><td>${acq.edition || "-"}</td></tr>
          <tr><td><b>ISBN</b></td><td>${acq.isbn || "-"}</td></tr>
          <tr><td><b>Quantity</b></td><td>${acq.quantity}</td></tr>
          <tr><td><b>Estimated Price</b></td><td>₹${acq.estimatedPriceINR}</td></tr>
        </table>
        <p><b>Please submit price, currency, discount %, and supply time on or before ${deadlineStr}.</b></p>
        <p>Log in to the vendor portal to submit your quotation: <a href="${VENDOR_URL}">${VENDOR_URL}</a></p>
        <p>Regards,<br>Central Library, IIT Jammu</p>
      `
    };
  });

  await sgMail.send(messages);
  return { sent: messages.length };
});

// ------------------------------------------------------------
// Callable: admin adds a vendor -> create Auth account + email
// them their login credentials.
// ------------------------------------------------------------
exports.createVendorAccount = functions.https.onCall(async (data, context) => {
  if (!context.auth) {
    throw new functions.https.HttpsError("unauthenticated", "Admin login required.");
  }

  const { name, email } = data;
  if (!name || !email) {
    throw new functions.https.HttpsError("invalid-argument", "Name and email are required.");
  }

  const tempPassword = generateTempPassword();

  const userRecord = await admin.auth().createUser({
    email,
    password: tempPassword,
    displayName: name
  });

  await db.collection("vendors").doc(userRecord.uid).set({
    name,
    email,
    active: true,
    createdAt: admin.firestore.FieldValue.serverTimestamp()
  });

  await sgMail.send({
    to: email,
    from: FROM_EMAIL,
    subject: "Your Vendor Login — Central Library, IIT Jammu",
    html: `
      <p>Dear ${name},</p>
      <p>You have been registered as a book supplier for Central Library, IIT Jammu.</p>
      <p><b>User ID (email):</b> ${email}<br>
         <b>Temporary Password:</b> ${tempPassword}</p>
      <p>Log in and submit quotations here: <a href="${VENDOR_URL}">${VENDOR_URL}</a></p>
      <p>Please change your password after first login.</p>
      <p>Regards,<br>Central Library, IIT Jammu</p>
    `
  });

  return { uid: userRecord.uid };
});

function generateTempPassword() {
  return Math.random().toString(36).slice(-6) + "@Lib" + Math.floor(Math.random() * 100);
}

// ------------------------------------------------------------
// OPTIONAL: daily reminder to vendors 1 day before deadline.
// Deploy with: firebase deploy --only functions:sendDeadlineReminders
// Requires the Cloud Scheduler API to be enabled on the project.
// ------------------------------------------------------------
exports.sendDeadlineReminders = functions.pubsub
  .schedule("every day 09:00")
  .timeZone("Asia/Kolkata")
  .onRun(async () => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const startOfTomorrow = new Date(tomorrow.setHours(0, 0, 0, 0));
    const endOfTomorrow = new Date(tomorrow.setHours(23, 59, 59, 999));

    const snap = await db.collection("acquisitions")
      .where("status", "==", "pending")
      .where("deadline", ">=", admin.firestore.Timestamp.fromDate(startOfTomorrow))
      .where("deadline", "<=", admin.firestore.Timestamp.fromDate(endOfTomorrow))
      .get();

    if (snap.empty) return null;

    const vendorsSnap = await db.collection("vendors").where("active", "==", true).get();
    const messages = [];
    snap.forEach((acqDoc) => {
      const acq = acqDoc.data();
      vendorsSnap.forEach((vDoc) => {
        const v = vDoc.data();
        messages.push({
          to: v.email,
          from: FROM_EMAIL,
          subject: `Reminder: Quotation for "${acq.title}" due tomorrow`,
          html: `<p>Dear ${v.name},</p><p>This is a reminder that your quotation for <b>${acq.title}</b> is due tomorrow. Please submit via the vendor portal: <a href="${VENDOR_URL}">${VENDOR_URL}</a></p>`
        });
      });
    });
    if (messages.length) await sgMail.send(messages);
    return null;
  });

import express from 'express';
import axios from 'axios';
import cors from 'cors';
import dotenv from 'dotenv';
import Stripe from 'stripe';
import crypto from 'crypto';


dotenv.config();
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY); // Add this

const app = express();
const PORT = 3001;

app.use(cors());
app.use(express.json());

// Middleware to handle all /api requests
app.use('/api', async (req, res) => {
  // Get the full path after /api
  const apiPath = req.originalUrl.replace(/^\/api/, '');
  const method = req.method.toLowerCase();
  let version = 'v3';
  if (req.body && typeof req.body === 'object' && req.body.version === 'v2') {
    version = 'v2';
    delete req.body.version;
  }
  try {
    const response = await axios({
      method,
      url: `https://api.bigcommerce.com/stores/${process.env.BC_STORE_HASH}/${version}${apiPath}`,
      headers: {
        'X-Auth-Token': process.env.BC_API_TOKEN,
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
      data: req.body,
      params: req.query,
    });

    res.status(response.status).json(response.data);
  } catch (err) {
    res.status(err.response?.status || 500).json({
      error: err.toString(),
      details: err.response?.data || null,
    });
  }
});

app.post('/login', async (req, res) => {
  try {
    const response = await axios({
      method: 'post',
      url: `https://store-${process.env.BC_STORE_HASH}.mybigcommerce.com/graphql`,
      headers: {
        'Authorization': `Bearer ${process.env.BC_STOREFRONT_API_TOKEN}`,
        'Content-Type': 'application/json',
      },
      data: req.body, // assumes frontend sends { query, variables }
    });

    res.status(response.status).json(response.data);
  } catch (err) {
    res.status(err.response?.status || 500).json({
      error: err.toString(),
      details: err.response?.data || null,
    });
  }
});

app.post('/graphql', async (req, res) => {
    try {
      const response = await axios({
        method: 'post',
        url: `https://store-${process.env.BC_STORE_HASH}.mybigcommerce.com/graphql`,
        headers: {
          'Authorization': `Bearer ${process.env.BC_STOREFRONT_API_TOKEN}`,
          'Content-Type': 'application/json',
        },
        data: req.body,
      });
  
      res.status(response.status).json(response.data);
    } catch (err) {
      res.status(err.response?.status || 500).json({
        error: err.toString(),
        details: err.response?.data || null,
      });
    }
});


app.post('/create-payment-intent', async (req, res) => {
  const { amount, currency } = req.body;

  try {
    const paymentIntent = await stripe.paymentIntents.create({
      amount, // amount in smallest currency unit (e.g. 1000 = $10.00)
      currency,
    });

    res.status(200).json({
      clientSecret: paymentIntent.client_secret,
    });
  } catch (err) {
    res.status(500).json({
      error: err.message,
    });
  }
});

// --- Mailchimp Subscription Proxy Endpoint ---
// app.post('/subscribe', async (req, res) => {
//     const { email, firstName, lastName, mobile, postalCode } = req.body;
//     const apiKey = process.env.MAILCHIMP_API_KEY;
//     const listId = process.env.MAILCHIMP_LIST_ID;
  
//     if (!apiKey || !listId) {
//       return res.status(500).json({ error: 'Missing Mailchimp API key or List ID in environment variables.' });
//     }
  
//     const datacenter = apiKey.split('-')[1]; // e.g., "us4"
//     const url = `https://${datacenter}.api.mailchimp.com/3.0/lists/${listId}/members`;
  
//     const data = {
//       email_address: email,
//       status: 'subscribed',
//       merge_fields: {
//         FNAME: firstName || '',
//         LNAME: lastName || '',
//         PHONE: mobile || '',
//         ZIPCODE: postalCode || '',
//       }
//     };
  
//     try {
//       const response = await axios.post(url, data, {
//         auth: {
//           username: 'anystring',
//           password: apiKey,
//         },
//       });
  
//       res.status(200).json({ success: true, data: response.data });
//     } catch (err) {
//       res.status(err.response?.status || 500).json({
//         error: err.toString(),
//         details: err.response?.data || null,
//       });
//     }
// });

// app.post('/add-tag', async (req, res) => {
//   const { email, tagName } = req.body;
//   const apiKey = process.env.MAILCHIMP_API_KEY;
//   const listId = process.env.MAILCHIMP_LIST_ID;

//   if (!apiKey || !listId) {
//     return res.status(500).json({ error: 'Missing Mailchimp API key or List ID in environment variables.' });
//   }

//   const datacenter = apiKey.split('-')[1];
//   const subscriberHash = crypto
//     .createHash('md5')
//     .update(email.toLowerCase())
//     .digest('hex');

//   const url = `https://${datacenter}.api.mailchimp.com/3.0/lists/${listId}/members/${subscriberHash}/tags`;

//   const data = { tags: [{ name: tagName, status: 'active' }] };

//   try {
//     const response = await axios.post(url, data, {
//       auth: {
//         username: 'anystring',
//         password: apiKey
//       }
//     });
//     res.status(200).json({ success: true, data: response.data });
//   } catch (err) {
//     console.error("MAILCHIMP ERROR:", {
//       message: err.message,
//       code: err.code,
//       config: err.config,
//       responseStatus: err.response?.status,
//       responseData: err.response?.data
//     });

//     res.status(err.response?.status || 500).json({
//       error: err.message,
//       details: err.response?.data || null
//     });
//   }
// });



// klaviyo Subscription Proxy Endpoint
// ✅ Klaviyo Subscription Proxy Endpoint (Create profile + add to list)
app.post('/subscribe', async (req, res) => {
  const { email, firstName, lastName, phone_number, postalCode } = req.body;
  const apiKey = process.env.KLAVIYO_API_KEY; // Example: "KLA-pk_xxxxxxxxxxxxxxxxxxxx"
  const listId = process.env.KLAVIYO_LIST_ID; // Found in Klaviyo → Lists & Segments → Select List → Settings

  if (!apiKey || !listId) {
    return res.status(500).json({ error: 'Missing Klaviyo API key or List ID in environment variables.' });
  }

  try {
    // 1️⃣ Create or update the subscriber (profile)
    const profilePayload = {
      data: {
        type: 'profile',
        attributes: {
          email,
          first_name: firstName || '',
          last_name: lastName || '',
          phone_number: phone_number || '',
          location: { zip: postalCode || '' }
        }
      }
    };

    const profileRes = await axios.post('https://a.klaviyo.com/api/profiles/', profilePayload, {
      headers: {
        Authorization: `${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        revision: '2024-07-15'
      }
    });

    const profileId = profileRes.data.data.id;

    // 2️⃣ Add that profile to your Klaviyo list (audience)
    const listUrl = `https://a.klaviyo.com/api/lists/${listId}/relationships/profiles/`;
    const listPayload = {
      data: [{ type: 'profile', id: profileId }]
    };

    const listRes = await axios.post(listUrl, listPayload, {
      headers: {
        Authorization: `${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        revision: '2024-07-15'
      }
    });

    res.status(200).json({
      success: true,
      message: 'Subscriber added successfully to Klaviyo list',
      data: listRes.data
    });
  } catch (err) {
    console.error('Klaviyo Subscribe Error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({
      error: err.message,
      details: err.response?.data || null
    });
  }
});


// ✅ Add Tag (aka add a custom property or segment label)
app.post('/add-tag', async (req, res) => {
  const { email, tagName } = req.body;
  const apiKey = process.env.KLAVIYO_API_KEY;

  if (!apiKey) {
    return res.status(500).json({ error: 'Missing Klaviyo API key in environment variables.' });
  }

  try {
    let profileId;

    // 1️⃣ Search for the existing profile by email
    const searchUrl = `https://a.klaviyo.com/api/profiles/?filter=equals(email,"${email}")`;
    const searchRes = await axios.get(searchUrl, {
      headers: {
        Authorization: `${apiKey}`,
        Accept: 'application/json',
        revision: '2024-07-15'
      }
    });

    if (searchRes.data.data.length > 0) {
      // Profile exists
      profileId = searchRes.data.data[0].id;
      console.log(`✅ Found existing Klaviyo profile: ${profileId}`);
    } else {
      // 2️⃣ Profile not found → create it
      const createRes = await axios.post(
        'https://a.klaviyo.com/api/profiles/',
        {
          data: {
            type: 'profile',
            attributes: { email }
          }
        },
        {
          headers: {
            Authorization: `${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
            revision: '2024-07-15'
          }
        }
      );
      profileId = createRes.data.data.id;
      console.log(`🆕 Created new Klaviyo profile: ${profileId}`);
    }

    // 3️⃣ Update profile with tag
    const updateUrl = `https://a.klaviyo.com/api/profiles/${profileId}/`;
    const updateData = {
      data: {
        type: 'profile',
        id: profileId,
        attributes: {
          properties: {
            tag: tagName
          }
        }
      }
    };

    const updateRes = await axios.patch(updateUrl, updateData, {
      headers: {
        Authorization: `${apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        revision: '2024-07-15'
      }
    });

    res.status(200).json({
      success: true,
      message: 'Tag added successfully to Klaviyo profile',
      data: updateRes.data
    });
  } catch (err) {
    console.error('Klaviyo Tag Error:', err.response?.data || err.message);
    res.status(err.response?.status || 500).json({
      error: err.message,
      details: err.response?.data || null
    });
  }
});







// ✅ New Route to Update BigCommerce Order Status
app.put('/update-order-status/:orderId', async (req, res) => {
  const { orderId } = req.params;
  const { status_id } = req.body; // Optional custom status

  const targetStatus = status_id || 2; // Default: Awaiting Fulfillment

  try {
    const response = await axios.put(
      `https://api.bigcommerce.com/stores/${process.env.BC_STORE_HASH}/v2/orders/${orderId}`,
      { status_id: targetStatus },
      {
        headers: {
          'X-Auth-Token': process.env.BC_API_TOKEN,
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
      }
    );

    res.status(200).json({
      success: true,
      message: `Order #${orderId} status updated to ${targetStatus}`,
      data: response.data,
    });
  } catch (err) {
    res.status(err.response?.status || 500).json({
      error: err.toString(),
      details: err.response?.data || null,
    });
  }
});

// ✅ Get BigCommerce Order Details (matches /api/orders/:orderId)
app.get('/fetchOrders/:orderId', async (req, res) => {
  const { orderId } = req.params;
  const { version } = req.query; // e.g. ?version=v2

  const apiVersion = version || 'v2';

  try {
    const response = await axios.get(
      `https://api.bigcommerce.com/stores/${process.env.BC_STORE_HASH}/${apiVersion}/orders/${orderId}`,
      {
        headers: {
          'X-Auth-Token': process.env.BC_API_TOKEN,
          'Accept': 'application/json',
          'Content-Type': 'application/json',
        },
      }
    );

    res.status(200).json({
      success: true,
      message: `Order #${orderId} details fetched successfully`,
      data: response.data,
    });
  } catch (err) {
    res.status(err.response?.status || 500).json({
      success: false,
      error: err.toString(),
      details: err.response?.data || null,
    });
  }
});


// pipedrive api for add store in storemapper


app.post("/pipedrive/webhook/", async (req, res) => {
    try {
    const deal = req.body;
    console.log("📩 Webhook received:", JSON.stringify(deal, null, 2));

    const current =
      deal?.current ||
      deal?.data?.current ||
      deal?.data ||
      null;

    if (!current) {
      console.warn("⚠️ Invalid or incomplete webhook payload. Available keys:", Object.keys(deal || {}));
      return res.status(200).json({
        success: false,
        message: "Invalid webhook payload structure — missing 'current' data.",
      });
    }

    // ✅ Process only Close Won deals
    const stageName = current.stage_name?.toLowerCase() || "";
    if (current.status === "won" || stageName.includes("closewon") || stageName.includes("close won")) {
      console.log("✅ Close Won deal detected:", current.title || "Untitled Deal");

      let email = "";
      let phone = "";
      let address = "";
      let orgName = current.org_name || "";
      let city = "";
      let state = "";
      let country = "US";

      const PIPEDRIVE_API_TOKEN = process.env.PIPEDRIVE_API_TOKEN;
      const PIPEDRIVE_BASE_URL = process.env.PIPEDRIVE_BASE_URL || "https://api.pipedrive.com/v1";

      if (!PIPEDRIVE_API_TOKEN) {
        console.error("❌ Missing PIPEDRIVE_API_TOKEN in environment variables");
        return res.status(500).json({ success: false, message: "Missing Pipedrive credentials" });
      }

      // 🔍 Handle person_id as number or object
      const personId =
        typeof current.person_id === "object" ? current.person_id.value : current.person_id;

      // Fetch Person details (email, phone)
      if (personId) {
        try {
          const personRes = await axios.get(
            `${PIPEDRIVE_BASE_URL}/persons/${personId}?api_token=${PIPEDRIVE_API_TOKEN}`
          );
          const person = personRes.data?.data;
          email = person?.email?.[0]?.value || "";
          phone = person?.phone?.[0]?.value || "";
          console.log("📞 Person info:", { personId, email, phone });
        } catch (err) {
          console.warn("⚠️ Could not fetch person details:", err.message);
        }
      }

      // 🔍 Handle org_id as number or object
      const orgId =
        typeof current.org_id === "object" ? current.org_id.value : current.org_id;

      // Fetch Organization details (address)
      if (orgId) {
        try {
          const orgRes = await axios.get(
            `${PIPEDRIVE_BASE_URL}/organizations/${orgId}?api_token=${PIPEDRIVE_API_TOKEN}`
          );
          const org = orgRes.data?.data;
          address = org?.address || "";
          orgName = org?.name || orgName;
          console.log("🏠 Org info:", { orgId, address });
        } catch (err) {
          console.warn("⚠️ Could not fetch organization details:", err.message);
        }
      }

      // Prepare Storemapper data
      const storeData = new URLSearchParams();
      storeData.append("name", orgName || current.title || "Unnamed Store");
      storeData.append("address", address || "Address not provided");
      storeData.append("city", city);
      storeData.append("state", state);
      storeData.append("country", country);
      storeData.append("phone", phone);
      storeData.append("email", email);
      storeData.append(
        "description",
        `Store added from Pipedrive deal: ${current.title || "Untitled"}, value: ${current.value || 0}`
      );

      console.log("📤 Sending store data:", storeData.toString());

      const encodedAuth = process.env.STOREMAPPER_API_KEY_BASE;
      if (!encodedAuth) {
        console.error("❌ Missing STOREMAPPER_API_KEY_BASE in environment variables");
        return res.status(500).json({
          success: false,
          message: "Missing Storemapper credentials",
        });
      }

      // Send to Storemapper
      const response = await axios.post(
        "https://www.storemapper.co/api/v3/stores",
        storeData.toString(),
        {
          headers: {
            "Content-Type": "application/x-www-form-urlencoded",
            Authorization: `Basic ${encodedAuth}`,
          },
        }
      );

      console.log("✅ Storemapper response:", response.data);

      return res.status(200).json({
        success: true,
        message: "CloseWon deal received and store added to Storemapper",
        store: response.data,
      });
    }

    console.log("ℹ️ Deal updated but not CloseWon — skipping.");
    return res.status(200).json({
      success: true,
      message: "Deal updated but not CloseWon — no action taken.",
    });

  } catch (error) {
    console.error("❌ Error handling Pipedrive webhook:", error.response?.data || error.message);
    return res.status(error.response?.status || 500).json({
      success: false,
      message: "Error processing webhook",
      error: error.response?.data || error.toString(),
    });
  }

});


app.listen(PORT, () => {
  console.log(`✅ Proxy server running at http://localhost:${PORT}`);
});
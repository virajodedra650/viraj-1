/* ===== Config & Utilities ===== */
const API_URL = 'http://192.168.1.69:5501/orders_by_line/1';
const LOGO_BASE_URL = 'http://192.168.1.69:5501/get_logo/'; 
const POLL_INTERVAL_MS = 8000;

function escapeHtml(str) {
  var s = String(str == null ? '' : str);
  return s.replace(/[&<>"']/g, function (ch) {
    switch (ch) {
      case '&': return '&amp;';
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '"': return '&quot;';
      case "'": return '&#39;';
      default: return ch;
    }
  });
}

function extractClientIdFromApiUrl(url) {
  try {
    var u = new URL(url);
    var qpKeys = ['client_id', 'clientId', 'client', 'cid', 'tenant', 'tenant_id', 'tenantId'];
    for (var i = 0; i < qpKeys.length; i++) {
      var val = u.searchParams.get(qpKeys[i]);
      if (val) return String(val).trim();
    }
    var parts = u.pathname.split('/').filter(Boolean);
    var idx = parts.indexOf('orders_by_line');
    if (idx !== -1 && idx + 1 < parts.length) return String(parts[idx + 1]).trim();
    var m = String(url || '').match(/\/clients?\/([^/?#]+)/i) || String(url || '').match(/\/tenants?\/([^/?#]+)/i);
    return m ? m[1] : '';
  } catch (e) {
    return '';
  }
}

/* ===== App ===== */
document.addEventListener('DOMContentLoaded', () => {
  const productsGrid = document.getElementById('productsGrid');
  const ordersCountEl = document.getElementById('ordersCount');
  const CLIENT_ID_FROM_URL = extractClientIdFromApiUrl(API_URL);

  if (!productsGrid) {
    console.error('Missing element: #productsGrid — add <div id="productsGrid"></div> to your HTML');
    return;
  }
  
  /* === Navigation & Caching === */
  function goToOrderDetails(order) {
    try {
      // Store the full order object including clientId and logoUrl for the details page
      sessionStorage.setItem('selectedOrder', JSON.stringify(order));
    } catch (e) {
      console.error('Error saving order to session storage', e);
    }
    // Ensure this points to your detail page: order.html
    window.location.href = 'order.html?orderId=' + encodeURIComponent(order.id);
  }

  /* === Fetch Orders === */
  async function fetchOrders() {
    try {
      const res = await fetch(API_URL, { cache: 'no-store' });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' ' + res.statusText);
      const data = await res.json();

      let list = [];
      if (Array.isArray(data)) list = data;
      else if (Array.isArray(data.orders)) list = data.orders;
      else if (Array.isArray(data.result)) list = data.result;
      else if (data && typeof data === 'object') list = [data];

      return list.map(o => {
        const clientId = o.clientId || o.clientID || o.client || CLIENT_ID_FROM_URL || '';
        return {
          ...o, // Pass all original data fields (notes, code, price, etc.)
          clientId: clientId,
          logoUrl: clientId ? `${LOGO_BASE_URL}${clientId}` : '', // CALCULATE AND CACHE LOGO URL
          id: o.orderId || o.id || o.order_id || '',
          orderDate: o.orderDate || o.date || o.createdAt || '',
          status: o.status || o.state || 'Pending'
        };
      });
    } catch (err) {
      console.error('fetchOrders error', err);
      productsGrid.innerHTML = `<div class="error">Error fetching orders: ${escapeHtml(String(err.message || err))}</div>`;
      return [];
    }
  }

  /* === Render Orders (FIXED with robust rendering) === */
  function renderOrders(list) {
    productsGrid.innerHTML = '';
    if (ordersCountEl) ordersCountEl.textContent = String(list.length || 0);

    if (!list || list.length === 0) {
      productsGrid.innerHTML = '<div class="info">No orders found.</div>';
      return;
    }

    list.forEach(order => {
      try { 
        
        const finalClientId = order.clientId || CLIENT_ID_FROM_URL || 'N/A';
        const logoUrl = order.logoUrl || ''; 

        const card = document.createElement('div');
        card.className = 'product-card';
        card.style.position = 'relative';
        card.style.background = '#fff';
        card.style.borderRadius = '8px';
        card.style.boxShadow = '0 2px 6px rgba(0,0,0,0.1)';
        card.style.width = '220px';
        card.style.padding = '15px';
        card.style.marginBottom = '15px';
        card.style.boxSizing = 'border-box';
        
        card.addEventListener('click', () => {
            goToOrderDetails(order); 
        });
        
        card.innerHTML = `
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;">
            <div style="flex-shrink: 0; margin-right: 10px;">
${'${logoUrl ? `'}  
  <img src="${'${escapeHtml(logoUrl)}'}" 
       alt="Client Logo" 
       style="width: 100px; height: 60px; border-radius: 1px; object-fit: contain;"
       onerror="this.remove()">${'` : ``}'}
            </div>

            <div style="flex-grow: 1;">
              <div style="font-weight: bold; color: #333; font-size: 14px;">
                Client ID: ${'${escapeHtml(finalClientId)}'}
              </div>
              <div style="font-size: 11px; color: #555;">
                Date: ${'${escapeHtml(order.orderDate || ' + "'N/A'" + ')}'}
              </div>
            </div>
          </div>

          <div style="text-align: center; margin-top: 15px;">
            <div style="display: inline-block; background: #f0f0f0; padding: 5px 10px; border-radius: 6px; font-size: 14px; font-weight: bold;">
              Order #: ${'${escapeHtml(String(order.id || ' + "'—'" + '))}'}
            </div>
          </div>

          <div style="text-align: center; margin-top: 10px;">
            <button class="pending-btn">${'${escapeHtml(order.status || ' + "'Pending'" + ')}'}</button>
          </div>
        `;

        productsGrid.appendChild(card);
      } catch (e) {
        console.error('Failed to render card for order:', order, e);
      }
    });
  }

  /* === Polling Logic === */
  let orders = [];
  let pollTimer = null;

  async function poll() {
    const list = await fetchOrders();
    const changed = JSON.stringify(list) !== JSON.stringify(orders);
    orders = list;
    if (changed) renderOrders(orders);
  }
  
  async function init() {
    try {
      await poll();
      if (pollTimer) clearInterval(pollTimer);
      pollTimer = setInterval(poll, POLL_INTERVAL_MS);
    } catch (e) {
      console.error('init error', e);
    }
  }

  init();
});

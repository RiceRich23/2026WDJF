const locateBtn   = document.getElementById('locate-btn');
const radiusInput = document.getElementById('radius-input');
const radiusDisp  = document.getElementById('radius-display');
const keywordInput= document.getElementById('keyword-input');
const libraryList = document.getElementById('library-list');
const resultCount = document.getElementById('result-count');
const statusMsg   = document.getElementById('status-msg');
const loading     = document.getElementById('loading-overlay');
const errorToast  = document.getElementById('error-toast');
const detailPanel = document.getElementById('detail-panel');
const detailBack  = document.getElementById('detail-backdrop');
const detailClose = document.getElementById('detail-close');
const detailName  = document.getElementById('detail-name');
const detailAddr  = document.getElementById('detail-address');
const detailPhone = document.getElementById('detail-phone');
const detailWeb   = document.getElementById('detail-website');
const detailHours = document.getElementById('detail-hours');
const detailMapLink = document.getElementById('detail-map-link');

let map, userMarker, radiusCircle;
let markers = [];
let libraries = [];
let activeIndex = null;
let errorTimer = null;

function initMap() {
  map = L.map('map', { zoomControl: true }).setView([35.6812, 139.7671], 13);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    maxZoom: 19,
  }).addTo(map);
}

function showLoading() { loading.classList.remove('hidden'); }
function hideLoading() { loading.classList.add('hidden'); }

function showError(msg) {
  clearTimeout(errorTimer);
  errorToast.textContent = msg;
  errorToast.classList.remove('hidden');
  errorTimer = setTimeout(() => errorToast.classList.add('hidden'), 4000);
}

function distanceKm(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 +
    Math.cos(lat1 * Math.PI/180) * Math.cos(lat2 * Math.PI/180) * Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
}

function formatDist(km) {
  return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1)} km`;
}

const libraryIcon = L.divIcon({
  className: '',
  html: `<div style="
    background:#6c8ef7;border:2px solid #fff;border-radius:50% 50% 50% 0;
    width:28px;height:28px;transform:rotate(-45deg);
    box-shadow:0 2px 8px rgba(0,0,0,0.4);display:flex;align-items:center;justify-content:center;
  "><span style="transform:rotate(45deg);font-size:14px;line-height:1;">📚</span></div>`,
  iconSize: [28, 28],
  iconAnchor: [14, 28],
  popupAnchor: [0, -30],
});

const activeIcon = L.divIcon({
  className: '',
  html: `<div style="
    background:#f59e0b;border:2px solid #fff;border-radius:50% 50% 50% 0;
    width:34px;height:34px;transform:rotate(-45deg);
    box-shadow:0 2px 12px rgba(0,0,0,0.5);display:flex;align-items:center;justify-content:center;
  "><span style="transform:rotate(45deg);font-size:16px;line-height:1;">📖</span></div>`,
  iconSize: [34, 34],
  iconAnchor: [17, 34],
  popupAnchor: [0, -36],
});

function clearMarkers() {
  markers.forEach(m => map.removeLayer(m));
  markers = [];
}

async function fetchLibraries(lat, lng, radiusM) {
  const query = `
    [out:json][timeout:25];
    (
      node["amenity"="library"](around:${radiusM},${lat},${lng});
      way["amenity"="library"](around:${radiusM},${lat},${lng});
      relation["amenity"="library"](around:${radiusM},${lat},${lng});
    );
    out center;
  `;
  const url = `https://overpass-api.de/api/interpreter?data=${encodeURIComponent(query)}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error('Overpass API エラー');
  const data = await res.json();
  return data.elements;
}

function elementToLibrary(el, userLat, userLng) {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (!lat || !lng) return null;
  const tags = el.tags || {};
  const name = tags['name:ja'] || tags.name || '（名称不明）';
  const dist = distanceKm(userLat, userLng, lat, lng);
  return { name, lat, lng, dist, tags };
}

function renderList(libs) {
  const keyword = keywordInput.value.trim().toLowerCase();
  const filtered = keyword
    ? libs.filter(l => l.name.toLowerCase().includes(keyword))
    : libs;

  resultCount.textContent = `${filtered.length} 件`;

  if (filtered.length === 0) {
    libraryList.innerHTML = `
      <li class="placeholder-msg">
        <span class="placeholder-icon">🔍</span>
        <p>図書館が見つかりませんでした<br>範囲を広げてみてください</p>
      </li>`;
    return;
  }

  libraryList.innerHTML = '';
  filtered.forEach((lib, i) => {
    const li = document.createElement('li');
    li.className = `library-item ${activeIndex === i ? 'active' : ''}`;
    li.dataset.index = i;
    li.innerHTML = `
      <div class="lib-name">${escapeHtml(lib.name)}</div>
      <div class="lib-meta">
        <span class="lib-distance">${formatDist(lib.dist)}</span>
        ${lib.tags.opening_hours ? `<span>🕐 ${escapeHtml(lib.tags.opening_hours)}</span>` : ''}
      </div>`;
    li.addEventListener('click', () => selectLibrary(i, filtered));
    libraryList.appendChild(li);
  });
}

function selectLibrary(i, filtered) {
  const lib = (filtered || libraries)[i];
  if (!lib) return;

  activeIndex = i;
  renderList(libraries);

  markers.forEach(({ marker, lib: l }, idx) => {
    marker.setIcon(l === lib ? activeIcon : libraryIcon);
  });

  map.flyTo([lib.lat, lib.lng], 16, { duration: 0.8 });
  openDetail(lib);
}

function openDetail(lib) {
  const t = lib.tags;
  detailName.textContent = lib.name;

  const addrParts = [t['addr:full'], t['addr:city'], t['addr:town'], t['addr:suburb'], t['addr:street']].filter(Boolean);
  detailAddr.textContent = addrParts.length ? '📍 ' + addrParts.join(' ') : '';

  detailPhone.innerHTML  = t.phone    ? `📞 <a href="tel:${escapeHtml(t.phone)}">${escapeHtml(t.phone)}</a>` : '';
  detailHours.textContent= t.opening_hours ? `🕐 ${t.opening_hours}` : '';
  detailWeb.innerHTML    = t.website  ? `🌐 <a href="${escapeHtml(t.website)}" target="_blank" rel="noopener">${escapeHtml(t.website)}</a>` : '';

  detailMapLink.href = `https://www.google.com/maps/search/?api=1&query=${lib.lat},${lib.lng}`;

  detailPanel.classList.remove('hidden');
  detailBack.classList.remove('hidden');
}

function closeDetail() {
  detailPanel.classList.add('hidden');
  detailBack.classList.add('hidden');
}

detailClose.addEventListener('click', closeDetail);
detailBack.addEventListener('click', closeDetail);

function escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function searchNearby(lat, lng) {
  showLoading();
  closeDetail();
  activeIndex = null;
  clearMarkers();

  const radiusM = Number(radiusInput.value) * 1000;

  try {
    const elements = await fetchLibraries(lat, lng, radiusM);
    libraries = elements
      .map(el => elementToLibrary(el, lat, lng))
      .filter(Boolean)
      .sort((a, b) => a.dist - b.dist);

    libraries.forEach((lib, i) => {
      const marker = L.marker([lib.lat, lib.lng], { icon: libraryIcon }).addTo(map);
      marker.on('click', () => {
        const keyword = keywordInput.value.trim().toLowerCase();
        const filtered = keyword ? libraries.filter(l => l.name.toLowerCase().includes(keyword)) : libraries;
        const fi = filtered.indexOf(lib);
        selectLibrary(fi >= 0 ? fi : i, filtered.length ? filtered : libraries);
      });
      markers.push({ marker, lib });
    });

    renderList(libraries);
    statusMsg.textContent = `半径 ${radiusInput.value} km 以内`;
  } catch (e) {
    showError('図書館データの取得に失敗しました。しばらく後にお試しください。');
    statusMsg.textContent = 'エラーが発生しました';
  } finally {
    hideLoading();
  }
}

function setUserLocation(lat, lng) {
  if (userMarker) map.removeLayer(userMarker);
  if (radiusCircle) map.removeLayer(radiusCircle);

  userMarker = L.circleMarker([lat, lng], {
    radius: 8,
    color: '#fff',
    weight: 2,
    fillColor: '#34d399',
    fillOpacity: 1,
  }).addTo(map).bindPopup('現在地');

  const radiusM = Number(radiusInput.value) * 1000;
  radiusCircle = L.circle([lat, lng], {
    radius: radiusM,
    color: '#6c8ef7',
    weight: 1,
    fillColor: '#6c8ef7',
    fillOpacity: 0.06,
  }).addTo(map);

  map.fitBounds(radiusCircle.getBounds(), { padding: [20, 20] });
}

locateBtn.addEventListener('click', () => {
  if (!navigator.geolocation) {
    showError('お使いのブラウザは位置情報に対応していません');
    return;
  }
  locateBtn.disabled = true;
  statusMsg.textContent = '位置情報を取得中...';
  navigator.geolocation.getCurrentPosition(
    pos => {
      locateBtn.disabled = false;
      const { latitude: lat, longitude: lng } = pos.coords;
      setUserLocation(lat, lng);
      searchNearby(lat, lng);
    },
    err => {
      locateBtn.disabled = false;
      const msgs = {
        1: '位置情報の使用が拒否されました。ブラウザの設定を確認してください。',
        2: '位置情報を取得できませんでした。',
        3: '位置情報の取得がタイムアウトしました。',
      };
      showError(msgs[err.code] || '位置情報エラーが発生しました');
      statusMsg.textContent = '位置情報を取得できません';
    },
    { enableHighAccuracy: true, timeout: 10000 }
  );
});

radiusInput.addEventListener('input', () => {
  radiusDisp.textContent = radiusInput.value;
});

keywordInput.addEventListener('input', () => {
  renderList(libraries);
});

initMap();

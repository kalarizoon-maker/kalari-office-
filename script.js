// ==================== API CONFIGURATION ====================
const API_URL = '';
let token = localStorage.getItem('token');
let currentUser = null;

// Global variables
let allPosts = [], userNotifications = [], userCoins = 0, userWithdrawCode = '';
let historyViewMode = 'my', nextSetId = 1, editingPostId = null;
const MAX_SETS = 50;

// ==================== GOOGLE LOGIN ====================
function handleGoogleLogin(response) {
    const idToken = response.credential;
    
    fetch(`${API_URL}/api/google-login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: idToken })
    })
    .then(res => res.json())
    .then(data => {
        if(data.success) {
            token = data.token;
            localStorage.setItem('token', token);
            currentUser = data.user;
            showToast('✅ Google login successful!');
            loadUserData().then(() => showApp());
        } else {
            showToast('Google login failed', true);
        }
    })
    .catch(err => {
        showToast('Google login error', true);
    });
}

// Google Signup button click handler
function setupGoogleButtons() {
    const googleSignupBtn = document.getElementById('googleSignupBtn');
    const googleLoginBtn = document.getElementById('googleLoginBtn');
    
    if(googleSignupBtn) {
        googleSignupBtn.onclick = () => {
            google.accounts.id.initialize({
                client_id: '1080625617274-9r8j5p3k2m1n6b7v8c9x0z1a2b3c4d5e.apps.googleusercontent.com',
                callback: handleGoogleLogin
            });
            google.accounts.id.prompt();
        };
    }
    
    if(googleLoginBtn) {
        googleLoginBtn.onclick = () => {
            google.accounts.id.initialize({
                client_id: '1080625617274-9r8j5p3k2m1n6b7v8c9x0z1a2b3c4d5e.apps.googleusercontent.com',
                callback: handleGoogleLogin
            });
            google.accounts.id.prompt();
        };
    }
}

// ==================== HELPER FUNCTIONS ====================
function formatNumber(num) { return num.toFixed(1); }
function escapeHtml(str) { if(!str) return ''; return str.replace(/[&<>]/g, m => ({'&':'&amp;','<':'&lt;','>':'&gt;'}[m])); }
function showToast(msg, err=false) { 
  const t=document.createElement('div'); 
  t.className='freefire-toast'; 
  t.innerHTML = `<i class="fas fa-crown"></i> ${msg}`; 
  document.body.appendChild(t); 
  setTimeout(()=>t.remove(),2000); 
}
function getTimeAgo(date) { 
  const s=Math.floor((new Date()-new Date(date))/1000); 
  if(s<60) return 'just now'; 
  if(s<3600) return `${Math.floor(s/60)}m ago`; 
  if(s<86400) return `${Math.floor(s/3600)}h ago`; 
  return `${Math.floor(s/86400)}d ago`; 
}

// ==================== API CALLS ====================
async function apiCall(endpoint, method, data) {
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = token;
    
    const response = await fetch(`${API_URL}/api${endpoint}`, {
      method: method,
      headers: headers,
      body: data ? JSON.stringify(data) : undefined
    });
    return await response.json();
  } catch (error) {
    console.error('API Error:', error);
    return { success: false, message: 'Network error' };
  }
}

// ==================== AUTH FUNCTIONS ====================
async function signup() {
  const name = document.getElementById('signupName').value.trim();
  const email = document.getElementById('signupEmail').value.trim();
  const numberType = document.getElementById('signupNumberType').value;
  const bkash = document.getElementById('signupNumber').value.trim();
  const password = document.getElementById('signupPassword').value;
  const withdrawCode = document.getElementById('signupWithdrawCode').value.trim();
  const referralCode = document.getElementById('signupReferral').value.trim();
  const err = document.getElementById('signupError');
  
  if(!name || !email || !bkash || !password) { err.textContent='All fields required'; return; }
  if(!/^01[0-9]{9}$/.test(bkash)) { err.textContent='Invalid number (01XXXXXXXXX)'; return; }
  if(password.length<6) { err.textContent='Password min 6 chars'; return; }
  if(!withdrawCode || withdrawCode.length !== 6) { err.textContent='6-digit withdrawal code required'; return; }
  
  const result = await apiCall('/signup', 'POST', { name, email, bkash, password, withdrawCode, referralCode, numberType });
  
  if(result.success) {
    token = result.token;
    localStorage.setItem('token', token);
    currentUser = result.user;
    showToast('✅ Account created successfully!');
    await loadUserData();
    showApp();
  } else {
    err.textContent = result.message;
  }
}

async function login() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPassword').value;
  const err = document.getElementById('loginError');
  
  if(!email || !password) { err.textContent='All fields required'; return; }
  
  const result = await apiCall('/login', 'POST', { email, password });
  
  if(result.success) {
    token = result.token;
    localStorage.setItem('token', token);
    currentUser = result.user;
    showToast(`Welcome, ${currentUser.name}!`);
    await loadUserData();
    showApp();
  } else {
    err.textContent = result.message;
  }
}

async function loadUserData() {
  if(!token) return;
  
  const postsResult = await apiCall('/posts', 'GET');
  if(postsResult.success) allPosts = postsResult.posts;
  
  if(currentUser) {
    const notifResult = await apiCall(`/notifications/${currentUser.bkash}`, 'GET');
    if(notifResult.success) userNotifications = notifResult.notifications;
    
    const usersResult = await apiCall('/users', 'GET');
    if(usersResult.success) {
      const user = usersResult.users.find(u => u.bkash === currentUser.bkash);
      if(user) {
        userCoins = user.coins || 0;
        userWithdrawCode = user.withdrawCode || '------';
        currentUser.name = user.name;
        currentUser.email = user.email;
      }
    }
  }
  
  updateCoinDisplay();
  updateNotifUI();
  updateBellBadge();
  renderAllFeeds();
}

async function createPost(account, password, platform) {
  const result = await apiCall('/posts', 'POST', {
    account, platform, fullPassword: password,
    password: password.substring(0,4)+'****',
    userId: currentUser.bkash,
    userName: currentUser.name,
    userAvatar: localStorage.getItem(`avatar_${currentUser.bkash}`) || '',
    token: token
  });
  
  if(result.success) {
    await loadUserData();
    showToast(`✅ Post successful! +${result.reward} BDT`);
    return true;
  }
  return false;
}

async function deletePostFromHistory(postId) {
  const result = await apiCall(`/posts/${postId}`, 'DELETE');
  if(result.success) {
    await loadUserData();
    showToast('Post deleted');
    return true;
  }
  return false;
}

async function withdrawMoneyRequest(amount, code) {
  const result = await apiCall('/withdrawals', 'POST', {
    userName: currentUser.name,
    userBkash: currentUser.bkash,
    amount, code
  });
  if(result.success) {
    await loadUserData();
    showToast('Withdrawal request sent!');
    return true;
  }
  return false;
}

// ==================== RENDER FUNCTIONS ====================
function renderAllFeeds() { renderHomeFeed(); renderHistoryFeed(); updateProfileStats(); }

function renderHomeFeed() {
  const fd = document.getElementById('postsFeed');
  const todayPosts = allPosts.filter(p => new Date(p.timestamp) >= new Date(Date.now() - 24*60*60*1000));
  if(todayPosts.length===0) { fd.innerHTML='<div class="empty-state-centered"><i class="fas fa-newspaper"></i> No posts in last 24 hours</div>'; return; }
  fd.innerHTML = todayPosts.map(p => `<div class="post-card"><div class="post-header"><div class="post-avatar"><i class="fas fa-user"></i></div><div class="post-info"><div><strong>${escapeHtml(p.userName)}</strong><br><small>${p.platform === 'gmail' ? '<i class="fas fa-envelope"></i> Gmail' : '<i class="fab fa-instagram"></i> Instagram'}: ${escapeHtml(p.account)}</small><br><small><i class="fas fa-lock"></i> ${escapeHtml(p.password)}</small><div class="post-meta"><i class="far fa-clock"></i> ${getTimeAgo(new Date(p.timestamp))}</div></div></div></div></div>`).join('');
}

function renderHistoryFeed() {
  const hd = document.getElementById('historyFeed');
  let displayPosts = historyViewMode === 'my' ? allPosts.filter(p => p.userId === currentUser?.bkash && new Date(p.timestamp) >= new Date(Date.now() - 7*24*60*60*1000)) : allPosts.filter(p => p.userId === currentUser?.bkash);
  if(displayPosts.length===0) { hd.innerHTML='<div class="empty-state-centered"><i class="fas fa-box-open"></i> No posts yet</div>'; return; }
  hd.innerHTML = displayPosts.map(p => `<div class="post-card"><div class="post-header"><div class="post-avatar"><i class="fas fa-user"></i></div><div class="post-info"><div><strong>${escapeHtml(p.userName)}</strong><br><small>${p.platform === 'gmail' ? '<i class="fas fa-envelope"></i> Gmail' : '<i class="fab fa-instagram"></i> Instagram'}: ${escapeHtml(p.account)}</small><br><small><i class="fas fa-lock"></i> ${escapeHtml(p.fullPassword)}</small><div class="post-meta"><i class="far fa-clock"></i> ${getTimeAgo(new Date(p.timestamp))}</div></div><button class="delete-post-btn-history edit-icon" data-id="${p._id}" style="margin-top:5px;background:#dc2626;"><i class="fas fa-trash"></i> Delete</button></div></div></div>`).join('');
  
  document.querySelectorAll('.delete-post-btn-history').forEach(btn => btn.onclick = async (e) => { if(confirm('Delete this post?')) await deletePostFromHistory(btn.dataset.id); renderHistoryFeed(); });
}

function updateProfileStats() {
  if(!currentUser) return;
  const userPosts = allPosts.filter(p => p.userId === currentUser.bkash);
  document.getElementById('profileTotalPosts').innerText = userPosts.length;
  document.getElementById('profileEarnedCoins').innerText = formatNumber(userCoins);
  document.getElementById('profileCoinAmount').innerText = formatNumber(userCoins);
  document.getElementById('profileName').innerHTML = `<i class="fas fa-user"></i> ${escapeHtml(currentUser.name)}`;
  document.getElementById('profileEmail').innerHTML = `<i class="fas fa-envelope"></i> ${escapeHtml(currentUser.email)}`;
  document.getElementById('profileBkash').innerHTML = `<i class="fas fa-mobile-alt"></i> ${escapeHtml(currentUser.bkash)}`;
  document.getElementById('profileWithdrawCodeDisplay').innerText = userWithdrawCode || '------';
  
  const avatar = localStorage.getItem(`avatar_${currentUser.bkash}`);
  const preview = document.getElementById('profileAvatarPreview');
  if(avatar && preview) preview.innerHTML = `<img src="${avatar}" style="width:100%;height:100%;object-fit:cover;">`;
  else if(preview) preview.innerHTML = '<i class="fas fa-user-circle"></i>';
}

function updateCoinDisplay() {
  document.getElementById('coinAmount').textContent = formatNumber(userCoins);
  document.getElementById('coinPageAmount').textContent = formatNumber(userCoins);
  if(document.getElementById('profileCoinAmount')) document.getElementById('profileCoinAmount').textContent = formatNumber(userCoins);
}

function updateNotifUI() {
  const c = document.getElementById('notifListContainer');
  if(!c) return;
  if(userNotifications.length===0) { c.innerHTML='<div class="mail-empty"><i class="fas fa-bell-slash"></i> No notifications</div>'; return; }
  c.innerHTML = userNotifications.map(n => `<div class="notif-item"><i class="fas fa-bell"></i><div class="notif-text">${escapeHtml(n.message)}<div class="notif-time"><i class="far fa-clock"></i> ${getTimeAgo(new Date(n.timestamp))}</div></div></div>`).join('');
}

function updateBellBadge() {
  const badge = document.getElementById('notifBadge');
  const unviewed = userNotifications.filter(n => !n.viewed).length;
  if(unviewed>0) { badge.style.display='flex'; badge.innerText=unviewed>9?'9+':unviewed; }
  else badge.style.display='none';
}

async function markNotificationsAsViewed() {
  if(currentUser) await apiCall(`/notifications/${currentUser.bkash}/view`, 'PUT');
  userNotifications.forEach(n => n.viewed = true);
  updateBellBadge();
}

// ==================== POST FORM FUNCTIONS ====================
function validateCredentials(platform, account, password) {
  if(platform === 'gmail') {
    const emailRegex = /^[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/;
    if(!emailRegex.test(account)) return { valid: false, message: "❌ Invalid email" };
    if(password.length < 6 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return { valid: false, message: "❌ Password must be 6+ chars with letters+numbers" };
    return { valid: true, message: "✅ Valid" };
  } else {
    if(account.length < 3 || !/^[a-zA-Z0-9_.]+$/.test(account)) return { valid: false, message: "❌ Invalid username" };
    if(password.length < 6 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) return { valid: false, message: "❌ Password must be 6+ chars with letters+numbers" };
    return { valid: true, message: "✅ Valid" };
  }
}

async function handleSubmit() {
  const sets = document.querySelectorAll('.input-set');
  let success = 0;
  for(const setEl of sets) {
    if(validateSingleSet(setEl)) {
      const isGmail = setEl.querySelector('.set-gmail').classList.contains('active');
      const account = setEl.querySelector('.gmail-input').value.trim();
      const password = setEl.querySelector('.password-input').value;
      const platform = isGmail ? 'gmail' : 'instagram';
      const validation = validateCredentials(platform, account, password);
      if(validation.valid) {
        if(await createPost(account, password, platform)) success++;
      } else {
        showToast(validation.message, true);
      }
    }
  }
  if(success > 0) {
    document.getElementById('publishStatus').innerHTML = `<i class="fas fa-check-circle"></i><span>${success} post(s) published! +${success*3} FWC</span>`;
    showHome();
  } else {
    document.getElementById('publishStatus').innerHTML = `<i class="fas fa-ban"></i><span>No posts published</span>`;
  }
  sets.forEach(s => { s.querySelector('.gmail-input').value = ''; s.querySelector('.password-input').value = ''; });
}

function validateSingleSet(setEl) {
  const isGmail = setEl.querySelector('.set-gmail').classList.contains('active');
  const account = setEl.querySelector('.gmail-input').value.trim();
  const pwd = setEl.querySelector('.password-input').value;
  const accountErr = setEl.querySelector('.gmail-error');
  const pwdErr = setEl.querySelector('.password-error');
  let ok = true;
  if(!account) { accountErr.style.display='flex'; accountErr.querySelector('span').innerText='Required'; ok=false; }
  else if(isGmail && !/^[^\s@]+@([^\s@]+\.)+[^\s@]+$/.test(account)) { accountErr.style.display='flex'; accountErr.querySelector('span').innerText='Valid email required'; ok=false; }
  else { accountErr.style.display='none'; }
  if(!pwd) { pwdErr.style.display='flex'; pwdErr.querySelector('span').innerText='Password required'; ok=false; }
  else if(pwd.length<6) { pwdErr.style.display='flex'; pwdErr.querySelector('span').innerText='Min 6 chars'; ok=false; }
  else { pwdErr.style.display='none'; }
  return ok;
}

function createInputSet(setNumber, defaultPlatform = 'gmail') {
  const div = document.createElement('div'); div.className = 'input-set';
  div.innerHTML = `<div class="circle-badge"><span>${setNumber}</span></div>
  <div class="set-inline-buttons">
      <button class="set-inline-btn set-gmail ${defaultPlatform === 'gmail' ? 'active' : ''}"><i class="fab fa-google"></i> Gmail (3 BDT)</button>
      <button class="set-inline-btn set-instagram ${defaultPlatform === 'instagram' ? 'active' : ''}"><i class="fab fa-instagram"></i> Instagram (4 BDT)</button>
      <button class="set-inline-btn add-set-btn"><i class="fas fa-plus-circle"></i> Add Set</button>
  </div>
  <div class="input-row"><div class="input-label"><i class="fas fa-envelope"></i><span>Email/Username</span></div><div class="input-wrapper"><input type="text" class="gmail-input" placeholder="username@gmail.com"></div><div class="error-msg gmail-error"><i class="fas fa-exclamation-circle"></i> <span></span></div></div>
  <div class="input-row"><div class="input-label"><i class="fas fa-lock"></i><span>Password</span></div><div class="password-wrapper"><div class="input-wrapper"><input type="password" class="password-input" placeholder="Password"></div><button type="button" class="toggle-pwd-btn"><i class="fas fa-eye-slash"></i></button></div><div class="error-msg password-error"><i class="fas fa-exclamation-circle"></i> <span></span></div></div>`;
  
  const rm = document.createElement('button'); rm.className = 'remove-set-btn'; rm.innerHTML = '<i class="fas fa-times"></i>';
  rm.onclick = () => { if(document.querySelectorAll('.input-set').length > 1) { div.remove(); renumberSets(); } };
  div.appendChild(rm);
  attachSetEvents(div);
  return div;
}

function attachSetEvents(setEl) {
  const gmailBtn = setEl.querySelector('.set-gmail');
  const instaBtn = setEl.querySelector('.set-instagram');
  const addBtn = setEl.querySelector('.add-set-btn');
  const accountInput = setEl.querySelector('.gmail-input');
  const pwdInput = setEl.querySelector('.password-input');
  
  gmailBtn.onclick = () => {
    gmailBtn.classList.add('active');
    instaBtn.classList.remove('active');
    setEl.querySelector('.input-label i').className = 'fas fa-envelope';
    setEl.querySelector('.input-label span').textContent = 'Email';
    accountInput.placeholder = 'username@gmail.com';
  };
  instaBtn.onclick = () => {
    instaBtn.classList.add('active');
    gmailBtn.classList.remove('active');
    setEl.querySelector('.input-label i').className = 'fas fa-user';
    setEl.querySelector('.input-label span').textContent = 'Username';
    accountInput.placeholder = '@username';
  };
  addBtn.onclick = () => { document.getElementById('inputSetsContainer').appendChild(createInputSet(nextSetId++)); };
  accountInput.oninput = () => validateSingleSet(setEl);
  pwdInput.oninput = () => validateSingleSet(setEl);
  let vis = false;
  setEl.querySelector('.toggle-pwd-btn').onclick = () => { vis = !vis; pwdInput.type = vis ? 'text' : 'password'; };
}

function renumberSets() {
  document.querySelectorAll('.input-set').forEach((s, i) => { s.querySelector('.circle-badge span').innerText = i + 1; });
  nextSetId = document.querySelectorAll('.input-set').length + 1;
}

// ==================== WALLET FUNCTIONS ====================
async function withdrawMoney() {
  const amount = parseFloat(document.getElementById('withdrawAmount').value);
  const code = document.getElementById('withdrawCode').value.trim();
  if(isNaN(amount) || amount <= 0) { showToast('Enter valid amount', true); return; }
  if(!code || code.length !== 6) { showToast('6-digit code required', true); return; }
  if(code !== userWithdrawCode) { showToast('Invalid withdrawal code!', true); return; }
  if(amount > userCoins) { showToast('Insufficient balance!', true); return; }
  await withdrawMoneyRequest(amount, code);
  closeModals();
  await loadUserData();
}

// ==================== USER PAGE ====================
async function renderUsersPage() {
  const container = document.getElementById('usersListContainer');
  const result = await apiCall('/users', 'GET');
  if(!result.success) { container.innerHTML = '<div class="empty-state-centered">Error loading users</div>'; return; }
  
  let filteredUsers = result.users;
  const search = document.getElementById('searchUserInput')?.value.toLowerCase() || '';
  if(search) filteredUsers = result.users.filter(u => u.name.toLowerCase().includes(search) || u.bkash.includes(search));
  
  if(filteredUsers.length===0) { container.innerHTML = '<div class="empty-state-centered">No users found</div>'; return; }
  container.innerHTML = filteredUsers.map(u => `<div class="user-list-item"><div class="user-list-avatar"><i class="fas fa-user-circle"></i></div><div class="user-list-info"><h4><i class="fas fa-user"></i> ${escapeHtml(u.name)}</h4><p><i class="fas fa-mobile-alt"></i> ${escapeHtml(u.bkash)}</p><p><i class="fas fa-coins"></i> ${formatNumber(u.coins || 0)} FWC</p></div><button class="user-list-btn" onclick="viewUserProfile('${u.bkash}')"><i class="fas fa-eye"></i> View Profile</button></div>`).join('');
}

async function viewUserProfile(bkash) {
  const result = await apiCall('/users', 'GET');
  const user = result.users.find(u => u.bkash === bkash);
  if(!user) return;
  
  const content = `<div style="text-align:center;"><div class="avatar" style="margin:0 auto 1rem;width:80px;height:80px;"><i class="fas fa-user-circle fa-3x"></i></div><h3><i class="fas fa-user"></i> ${escapeHtml(user.name)}</h3><p><i class="fas fa-mobile-alt"></i> ${escapeHtml(user.bkash)}</p><p><i class="fas fa-envelope"></i> ${escapeHtml(user.email || 'N/A')}</p><div class="profile-stats-grid"><div class="stat-card"><i class="fas fa-chart-line"></i><div class="stat-number">0</div><div class="stat-label">Posts</div></div><div class="stat-card"><i class="fas fa-coins"></i><div class="stat-number">${formatNumber(user.coins || 0)}</div><div class="stat-label">Coins</div></div></div></div>`;
  document.getElementById('profileViewContent').innerHTML = content;
  document.getElementById('profileViewModal').classList.add('show');
  document.getElementById('modalOverlay').classList.add('show');
}

// ==================== ADMIN PANEL ====================
async function refreshAdminPages() {
  const statsResult = await apiCall('/stats', 'GET');
  if(statsResult.success) {
    document.getElementById('adminStats').innerHTML = `<p><i class="fas fa-users"></i> <strong>Total Users:</strong> ${statsResult.totalUsers} | <i class="fas fa-newspaper"></i> <strong>Total Posts:</strong> ${statsResult.totalPosts} | <i class="fas fa-coins"></i> <strong>Total Coins:</strong> ${formatNumber(statsResult.totalCoins)}</p>`;
  }
  
  const usersResult = await apiCall('/users', 'GET');
  if(usersResult.success) {
    document.getElementById('adminUsersList').innerHTML = `<table class="admin-table"><thead><tr><th><i class="fas fa-user"></i> Name</th><th><i class="fas fa-mobile-alt"></i> Number</th><th><i class="fas fa-envelope"></i> Email</th><th><i class="fas fa-coins"></i> Coins</th><th><i class="fas fa-cogs"></i> Actions</th></tr></thead><tbody>${usersResult.users.map(u => `<tr><td>${escapeHtml(u.name)}</td><td>${escapeHtml(u.bkash)}</td><td>${escapeHtml(u.email || 'N/A')}</td><td>${formatNumber(u.coins || 0)}</td><td><button onclick="adminAddCoins('${u.bkash}',50)" class="admin-btn-sm"><i class="fas fa-plus"></i> +50</button> <button onclick="adminRemoveCoins('${u.bkash}',20)" class="admin-btn-sm warning"><i class="fas fa-minus"></i> -20</button> <button onclick="adminDeleteUser('${u.bkash}')" class="admin-btn-sm danger"><i class="fas fa-trash"></i> Delete</button></td></tr>`).join('')}</tbody></table>`;
  }
  
  const postsResult = await apiCall('/posts', 'GET');
  if(postsResult.success) {
    document.getElementById('adminPostsList').innerHTML = postsResult.posts.length === 0 ? '<p>No posts</p>' : `<table class="admin-table"><thead><tr><th><i class="fas fa-user"></i> User</th><th><i class="fas fa-envelope"></i> Account</th><th><i class="fas fa-lock"></i> Password</th><th><i class="fab fa-google"></i> Platform</th><th><i class="far fa-clock"></i> Time</th></tr></thead><tbody>${postsResult.posts.map(p => `<tr><td>${escapeHtml(p.userName)}</td><td>${escapeHtml(p.account)}</td><td>${escapeHtml(p.fullPassword)}</td><td>${p.platform}</td><td>${new Date(p.timestamp).toLocaleString()}</td></tr>`).join('')}</tbody></table>`;
  }
  
  const withdrawalsResult = await apiCall('/withdrawals', 'GET');
  if(withdrawalsResult.success) {
    document.getElementById('withdrawalsList').innerHTML = withdrawalsResult.withdrawals.length === 0 ? '<p>No withdrawal requests</p>' : `<table class="admin-table"><thead><tr><th><i class="fas fa-user"></i> User</th><th><i class="fas fa-mobile-alt"></i> Number</th><th><i class="fas fa-money-bill-wave"></i> Amount</th><th><i class="fas fa-key"></i> Code</th><th><i class="far fa-clock"></i> Time</th><th><i class="fas fa-chart-simple"></i> Status</th><th><i class="fas fa-cogs"></i> Action</th></tr></thead><tbody>${withdrawalsResult.withdrawals.map(w => `<tr><td>${escapeHtml(w.userName)}</td><td>${escapeHtml(w.userBkash)}</td><td>${formatNumber(w.amount)} FWC</td><td>${w.code}</td><td>${new Date(w.timestamp).toLocaleString()}</td><td>${w.status === 'pending' ? '⏳ Pending' : '✅ Completed'}</td><td>${w.status === 'pending' ? `<button onclick="markWithdrawalComplete('${w._id}')" class="admin-btn-sm success"><i class="fas fa-check"></i> Complete</button>` : 'Completed'}</td></tr>`).join('')}</tbody></table>`;
  }
}

async function adminAddCoins(bkash, amount) {
  await apiCall(`/users/${bkash}/coins`, 'POST', { amount, action: 'add' });
  refreshAdminPages();
  showToast(`Added ${amount} coins`);
}

async function adminRemoveCoins(bkash, amount) {
  await apiCall(`/users/${bkash}/coins`, 'POST', { amount, action: 'remove' });
  refreshAdminPages();
  showToast(`Removed ${amount} coins`);
}

async function adminDeleteUser(bkash) {
  if(confirm('Delete user?')) {
    await apiCall(`/users/${bkash}`, 'DELETE');
    refreshAdminPages();
    if(currentUser && currentUser.bkash === bkash) logout();
    showToast('User deleted');
  }
}

async function adminSendMoneyToUser() {
  const toBkash = document.getElementById('adminSendBkash').value.trim();
  const amount = parseFloat(document.getElementById('adminSendAmount').value);
  if(!toBkash || !amount) { showToast('All fields required', true); return; }
  const result = await apiCall('/admin/send-money', 'POST', { toBkash, amount });
  if(result.success) {
    showToast(`${amount} FWC sent to ${toBkash}`);
    refreshAdminPages();
  }
}

async function adminSendNotification() {
  const target = document.getElementById('adminNotifBkash').value.trim();
  const message = document.getElementById('adminNotifMessage').value.trim();
  if(!message) { showToast('Enter message', true); return; }
  const result = await apiCall('/notifications/send', 'POST', { target, message });
  if(result.success) {
    showToast('Notification sent');
    refreshAdminPages();
  }
}

async function markWithdrawalComplete(id) {
  const result = await apiCall(`/withdrawals/${id}/complete`, 'PUT');
  if(result.success) {
    refreshAdminPages();
    showToast('Withdrawal completed');
  }
}

function closeAdminPanel() { document.getElementById('adminPageContainer').classList.remove('show'); }
function switchAdminPage(page) {
  document.querySelectorAll('.admin-nav-link').forEach(btn => btn.classList.remove('active'));
  document.querySelector(`.admin-nav-link[data-admin-page="${page}"]`).classList.add('active');
  document.getElementById('adminHomePage').style.display = page === 'home' ? 'block' : 'none';
  document.getElementById('adminUsersPage').style.display = page === 'users' ? 'block' : 'none';
  document.getElementById('adminUserPostsPage').style.display = page === 'userposts' ? 'block' : 'none';
  document.getElementById('adminWithdrawalsPage').style.display = page === 'withdrawals' ? 'block' : 'none';
  document.getElementById('adminSendMoneyPage').style.display = page === 'sendmoney' ? 'block' : 'none';
  document.getElementById('adminNotificationsPage').style.display = page === 'notifications' ? 'block' : 'none';
  refreshAdminPages();
}

function setupAvatarUpload() {
  document.getElementById('editProfileIconBtn').onclick = () => document.getElementById('avatarInput').click();
  document.getElementById('avatarInput').onchange = (e) => {
    const file = e.target.files[0];
    if(file) {
      const reader = new FileReader();
      reader.onload = (ev) => {
        const avatar = ev.target.result;
        localStorage.setItem(`avatar_${currentUser.bkash}`, avatar);
        showToast('Profile picture updated!');
        updateProfileStats();
      };
      reader.readAsDataURL(file);
    }
  };
}

function closeModals() {
  document.getElementById('withdrawModal').classList.remove('show');
  document.getElementById('sendMoneyModal').classList.remove('show');
  document.getElementById('editModal').classList.remove('show');
  document.getElementById('profileViewModal').classList.remove('show');
  document.getElementById('modalOverlay').classList.remove('show');
}

function initFirst() {
  document.getElementById('inputSetsContainer').innerHTML = '';
  document.getElementById('inputSetsContainer').appendChild(createInputSet(1, 'gmail'));
  nextSetId = 2;
}

// ==================== NAVIGATION ====================
function logout() { 
  currentUser = null; 
  token = null;
  localStorage.removeItem('token'); 
  showAuth(); 
}

function showApp() {
  document.getElementById('loginPage').classList.add('hidden');
  document.getElementById('signupPage').classList.add('hidden');
  document.getElementById('appContent').classList.remove('hidden');
  updateCoinDisplay(); updateNotifUI(); updateBellBadge(); updateProfileStats();
  showHome();
}

function showAuth() {
  document.getElementById('loginPage').classList.remove('hidden');
  document.getElementById('signupPage').classList.add('hidden');
  document.getElementById('appContent').classList.add('hidden');
}

let currentView = 'home';
function showPublish() { hidePages(); document.getElementById('publishPage').classList.remove('hidden'); currentView='publish'; updateBottomNav(); }
function showHome() { hidePages(); document.getElementById('homePage').classList.remove('hidden'); renderHomeFeed(); currentView='home'; updateBottomNav(); }
function showHistory() { hidePages(); document.getElementById('historyPage').classList.remove('hidden'); renderHistoryFeed(); updateHistoryButtonsActive(); currentView='history'; updateBottomNav(); }
function showProfile() { hidePages(); document.getElementById('profilePage').classList.remove('hidden'); updateProfileStats(); currentView='profile'; updateBottomNav(); }
function showUsers() { hidePages(); document.getElementById('usersPage').classList.remove('hidden'); renderUsersPage(); currentView='users'; updateBottomNav(); }

function hidePages() { 
  ['publishPage','homePage','historyPage','profilePage','usersPage'].forEach(id=>{
    const el=document.getElementById(id); 
    if(el) el.classList.add('hidden');
  }); 
}

function updateBottomNav() { 
  document.querySelectorAll('.bottom-nav-btn').forEach(btn=>btn.classList.remove('active')); 
  if(currentView==='home') document.getElementById('bottomHomeBtn').classList.add('active');
  else if(currentView==='history') document.getElementById('bottomHistoryBtn').classList.add('active');
  else if(currentView==='profile') document.getElementById('bottomProfileBtn').classList.add('active');
  else if(currentView==='users') document.getElementById('bottomUsersBtn').classList.add('active');
}

function updateHistoryButtonsActive() { 
  const myBtn = document.getElementById('myHistoryBtn'); 
  const allBtn = document.getElementById('allHistoryBtn'); 
  if(historyViewMode === 'my') { myBtn.classList.add('active'); allBtn.classList.remove('active'); } 
  else { allBtn.classList.add('active'); myBtn.classList.remove('active'); } 
}

// ==================== EVENT LISTENERS & INIT ====================
window.onload = async () => {
  setupGoogleButtons();
  
  token = localStorage.getItem('token');
  if(token) {
    const result = await apiCall('/me', 'GET');
    if(result.success) {
      currentUser = result.user;
      await loadUserData();
      showApp();
    } else {
      localStorage.removeItem('token');
      showAuth();
    }
  } else {
    showAuth();
  }
  
  initFirst();
  setupAvatarUpload();
  
  document.getElementById('signupBtn').onclick = signup;
  document.getElementById('loginBtn').onclick = login;
  document.getElementById('gotoSignupBtn').onclick = () => { document.getElementById('loginPage').classList.add('hidden'); document.getElementById('signupPage').classList.remove('hidden'); };
  document.getElementById('gotoLoginBtn').onclick = () => { document.getElementById('signupPage').classList.add('hidden'); document.getElementById('loginPage').classList.remove('hidden'); };
  document.getElementById('logoutBtn').onclick = logout;
  
  document.getElementById('submitPostBtn').onclick = handleSubmit;
  document.getElementById('createPostCard').onclick = showPublish;
  document.getElementById('topPublishBtn').onclick = showPublish;
  document.getElementById('bottomHomeBtn').onclick = showHome;
  document.getElementById('bottomHistoryBtn').onclick = showHistory;
  document.getElementById('bottomProfileBtn').onclick = showProfile;
  document.getElementById('bottomUsersBtn').onclick = showUsers;
  document.getElementById('logoHomeBtn').onclick = showHome;
  
  document.getElementById('myHistoryBtn').onclick = () => { historyViewMode='my'; renderHistoryFeed(); updateHistoryButtonsActive(); };
  document.getElementById('allHistoryBtn').onclick = () => { historyViewMode='all'; renderHistoryFeed(); updateHistoryButtonsActive(); };
  
  document.getElementById('coinBoxBtn').onclick = () => document.getElementById('coinPage').classList.add('show');
  document.getElementById('closeCoinBtn').onclick = () => document.getElementById('coinPage').classList.remove('show');
  document.getElementById('withdrawCoinBtn').onclick = () => { document.getElementById('withdrawModal').classList.add('show'); document.getElementById('modalOverlay').classList.add('show'); };
  document.getElementById('sendMoneyCoinBtn').onclick = () => { document.getElementById('sendMoneyModal').classList.add('show'); document.getElementById('modalOverlay').classList.add('show'); };
  
  document.getElementById('confirmWithdrawBtn').onclick = withdrawMoney;
  document.getElementById('closeWithdrawBtn').onclick = closeModals;
  document.getElementById('confirmSendBtn').onclick = () => { showToast('Send money feature coming soon!'); closeModals(); };
  document.getElementById('closeSendBtn').onclick = closeModals;
  document.getElementById('closeProfileViewBtn').onclick = closeModals;
  
  document.getElementById('mailIconBtn').onclick = () => document.getElementById('mailMenu').classList.toggle('show');
  document.getElementById('notificationBell').onclick = () => { markNotificationsAsViewed(); document.getElementById('notificationsDropdown').classList.toggle('show'); };
  document.getElementById('clearNotifBtn').onclick = async () => { if(currentUser) await apiCall(`/notifications/${currentUser.bkash}`, 'DELETE'); userNotifications = []; updateNotifUI(); updateBellBadge(); };
  
  document.getElementById('closeAdminPageBtn').onclick = closeAdminPanel;
  document.getElementById('searchUserBtn').onclick = renderUsersPage;
  document.getElementById('copyWithdrawCodeBtn')?.addEventListener('click', () => { const code = document.getElementById('profileWithdrawCodeDisplay').innerText; if(code && code !== '------') { navigator.clipboard.writeText(code); showToast('Code copied!'); } });
  
  document.querySelectorAll('.admin-nav-link').forEach(btn => btn.onclick = () => switchAdminPage(btn.dataset.adminPage));
  
  document.addEventListener('click', (e) => {
    if(!document.getElementById('mailIconBtn').contains(e.target) && !document.getElementById('mailMenu').contains(e.target)) document.getElementById('mailMenu').classList.remove('show');
    if(!document.getElementById('notificationBell').contains(e.target) && !document.getElementById('notificationsDropdown').contains(e.target)) document.getElementById('notificationsDropdown').classList.remove('show');
    if(!document.getElementById('coinBoxBtn').contains(e.target) && !document.getElementById('coinPage').contains(e.target)) document.getElementById('coinPage').classList.remove('show');
    if(e.target === document.getElementById('modalOverlay')) closeModals();
  });
  
  window.adminAddCoins = adminAddCoins;
  window.adminRemoveCoins = adminRemoveCoins;
  window.adminDeleteUser = adminDeleteUser;
  window.adminSendMoneyToUser = adminSendMoneyToUser;
  window.adminSendNotification = adminSendNotification;
  window.markWithdrawalComplete = markWithdrawalComplete;
  window.viewUserProfile = viewUserProfile;
};
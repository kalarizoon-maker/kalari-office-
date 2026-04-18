const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { OAuth2Client } = require('google-auth-library');

const PORT = 5000;
const SECRET_KEY = 'kalarizoon_secret_key_2024';

// Fixed admin credentials
const ADMIN_NUMBER = 'kalarizoon';
const ADMIN_EMAIL = 'admin@kalarizoon.com';
const ADMIN_PASSWORD = '96321';

const GOOGLE_CLIENT_ID = "861715344690-5unee9541opt1dno0horahs82tsugbhn.apps.googleusercontent.com";
const client = new OAuth2Client(GOOGLE_CLIENT_ID);

// Create data directory if not exists
const dataDir = path.join(__dirname, 'data');
if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir);
}
const DB_PATH = path.join(dataDir, 'database.json');

function initializeAdminUser(db) {
    const adminExists = db.users.find(u => u.isAdmin === true);
    if (!adminExists) {
        const adminUser = {
            id: 'admin_' + Date.now(),
            name: 'Administrator',
            email: ADMIN_EMAIL,
            bkash: ADMIN_NUMBER,
            numberType: 'admin',
            password: bcrypt.hashSync(ADMIN_PASSWORD, 10),
            withdrawCode: '000000',
            referralCode: 'ADMIN001',
            referredBy: '',
            coins: 0,
            joinDate: new Date().toISOString(),
            bio: '',
            avatar: '',
            provider: 'email',
            isAdmin: true
        };
        db.users.push(adminUser);
        saveDatabase(db);
    }
}

function loadDatabase() {
    if (!fs.existsSync(DB_PATH)) {
        const initialData = { 
            users: [], 
            posts: [], 
            notifications: [], 
            withdrawals: [], 
            adminHistory: [],
            approvedPosts: [],
            rejectedPosts: [],
            pendingPosts: [],
            removedPendingPosts: [],
            payUserStats: {},
            payHistory: []
        };
        fs.writeFileSync(DB_PATH, JSON.stringify(initialData, null, 2));
        return initialData;
    }
    try {
        const data = JSON.parse(fs.readFileSync(DB_PATH));
        data.approvedPosts = data.approvedPosts || [];
        data.rejectedPosts = data.rejectedPosts || [];
        data.pendingPosts = data.pendingPosts || [];
        data.removedPendingPosts = data.removedPendingPosts || [];
        data.payUserStats = data.payUserStats || {};
        data.payHistory = data.payHistory || [];
        
        initializeAdminUser(data);
        
        return data;
    } catch (e) {
        return { users: [], posts: [], notifications: [], withdrawals: [], adminHistory: [], approvedPosts: [], rejectedPosts: [], pendingPosts: [], removedPendingPosts: [], payUserStats: {}, payHistory: [] };
    }
}

function saveDatabase(data) {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2));
}

function generateReferralCode(bkash) {
    return Buffer.from(bkash).toString('base64').substring(0, 8);
}

function createToken(user) {
    return jwt.sign({ id: user.id, bkash: user.bkash, email: user.email, isAdmin: user.isAdmin || false }, SECRET_KEY, { expiresIn: '7d' });
}

function verifyToken(req) {
    try {
        const token = req.headers.authorization;
        if (!token) return null;
        return jwt.verify(token, SECRET_KEY);
    } catch {
        return null;
    }
}

function updatePayUserStats(db, userId, reward) {
    if (!db.payUserStats) db.payUserStats = {};
    if (!db.payUserStats[userId]) {
        db.payUserStats[userId] = {
            weeklyBDT: 0,
            totalBDT: 0,
            postCount: 0,
            lastReset: new Date().toISOString(),
            weekStart: new Date().toISOString()
        };
    }
    
    db.payUserStats[userId].weeklyBDT = (db.payUserStats[userId].weeklyBDT || 0) + reward;
    db.payUserStats[userId].totalBDT = (db.payUserStats[userId].totalBDT || 0) + reward;
    db.payUserStats[userId].postCount = (db.payUserStats[userId].postCount || 0) + 1;
}

async function handleAPI(req, res, parsedUrl, body) {
    const pathname = parsedUrl.pathname;
    const db = loadDatabase();

    // ===== GOOGLE LOGIN =====
    if (pathname === '/api/auth/google' && req.method === 'POST') {
        try {
            const { token } = JSON.parse(body);
            const ticket = await client.verifyIdToken({ idToken: token, audience: GOOGLE_CLIENT_ID });
            const payload = ticket.getPayload();
            const { name, email, picture, email_verified } = payload;

            if (!email_verified) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Email not verified' }));
            }

            let user = db.users.find(u => u.email === email);

            if (!user) {
                // Generate a proper looking phone number for Google users
                const bkash = '01' + Math.floor(100000000 + Math.random() * 900000000).toString();
                const withdrawCode = Math.floor(100000 + Math.random() * 900000).toString();
                user = {
                    id: Date.now().toString(),
                    name: name || 'Google User',
                    email: email,
                    bkash: bkash,
                    numberType: 'google',
                    password: bcrypt.hashSync(Date.now().toString(), 10),
                    withdrawCode: withdrawCode,
                    referralCode: generateReferralCode(bkash),
                    referredBy: '',
                    coins: 10,
                    joinDate: new Date().toISOString(),
                    bio: '',
                    avatar: picture || '',
                    provider: 'google',
                    isAdmin: false
                };
                db.users.push(user);
                db.notifications = db.notifications || [];
                db.notifications.push({
                    id: Date.now(),
                    userId: bkash,
                    message: `🎉 Welcome ${user.name}! You got 10 BDT as welcome bonus!`,
                    timestamp: new Date().toISOString(),
                    viewed: false
                });
                saveDatabase(db);
            }

            const jwtToken = createToken(user);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                token: jwtToken,
                user: { name: user.name, email: user.email, bkash: user.bkash, avatar: user.avatar, coins: user.coins || 0, isAdmin: user.isAdmin || false }
            }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Google login failed' }));
        }
        return true;
    }

    // ===== SIGNUP =====
    if (pathname === '/api/signup' && req.method === 'POST') {
        try {
            const { name, email, bkash, password, withdrawCode, referralCode } = JSON.parse(body);

            if (!name || !email || !bkash || !password || !withdrawCode) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'All fields required' }));
            }

            if (db.users.find(u => u.email === email || u.bkash === bkash)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'User already exists' }));
            }

            const hashedPassword = bcrypt.hashSync(password, 10);

            let referrerBkash = null;
            if (referralCode) {
                const referrer = db.users.find(u => generateReferralCode(u.bkash) === referralCode);
                if (referrer) {
                    referrerBkash = referrer.bkash;
                    const referrerIndex = db.users.findIndex(u => u.bkash === referrerBkash);
                    if (referrerIndex !== -1) {
                        db.users[referrerIndex].coins = (db.users[referrerIndex].coins || 0) + 10;
                        db.notifications = db.notifications || [];
                        db.notifications.push({
                            id: Date.now(),
                            userId: referrerBkash,
                            message: `🎉 ${name} joined using your invite! +10 BDT bonus!`,
                            timestamp: new Date().toISOString(),
                            viewed: false
                        });
                    }
                }
            }

            const newUser = {
                id: Date.now().toString(),
                name,
                email,
                bkash,
                numberType: 'bkash',
                password: hashedPassword,
                withdrawCode: withdrawCode,
                referralCode: generateReferralCode(bkash),
                referredBy: referrerBkash || '',
                coins: 0,
                joinDate: new Date().toISOString(),
                bio: '',
                avatar: '',
                provider: 'email',
                isAdmin: false
            };

            db.users.push(newUser);
            saveDatabase(db);

            const token = createToken(newUser);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                token,
                user: { name: newUser.name, bkash: newUser.bkash, email: newUser.email, coins: newUser.coins, avatar: newUser.avatar, isAdmin: false }
            }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Signup error' }));
        }
        return true;
    }

    // ===== LOGIN (User and Admin both) =====
    if (pathname === '/api/login' && req.method === 'POST') {
        try {
            const { identifier, password } = JSON.parse(body);
            
            // Admin login check
            if (identifier === ADMIN_NUMBER && password === ADMIN_PASSWORD) {
                let adminUser = db.users.find(u => u.isAdmin === true);
                if (!adminUser) {
                    initializeAdminUser(db);
                    adminUser = db.users.find(u => u.isAdmin === true);
                }
                const token = createToken(adminUser);
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({
                    success: true,
                    token,
                    user: { name: adminUser.name, bkash: adminUser.bkash, email: adminUser.email, coins: adminUser.coins || 0, avatar: adminUser.avatar, isAdmin: true }
                }));
                return true;
            }
            
            // Regular user login
            const user = db.users.find(u => u.email === identifier || u.bkash === identifier);

            if (!user) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'User not found' }));
            }

            if (!bcrypt.compareSync(password, user.password)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Wrong password' }));
            }

            const token = createToken(user);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({
                success: true,
                token,
                user: { name: user.name, bkash: user.bkash, email: user.email, coins: user.coins || 0, avatar: user.avatar, isAdmin: user.isAdmin || false }
            }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Login error' }));
        }
        return true;
    }

    // ===== GET PAY USER LIST =====
    if (pathname === '/api/pay-user-stats' && req.method === 'GET') {
        const decoded = verifyToken(req);
        if (!decoded || !decoded.isAdmin) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Unauthorized' }));
        }
        
        const payStats = db.payUserStats || {};
        const users = db.users.filter(u => !u.isAdmin);
        
        const payUserList = users.map(user => {
            const stats = payStats[user.bkash] || { weeklyBDT: 0, totalBDT: 0, postCount: 0, weekStart: new Date().toISOString() };
            return {
                userId: user.bkash,
                name: user.name,
                avatar: user.avatar || '',
                bkash: user.bkash,
                email: user.email,
                weeklyBDT: stats.weeklyBDT || 0,
                totalBDT: stats.totalBDT || 0,
                postCount: stats.postCount || 0,
                weekStart: stats.weekStart || new Date().toISOString()
            };
        }).sort((a, b) => b.totalBDT - a.totalBDT);
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, payUserList }));
        return true;
    }

    // ===== GET PAY HISTORY =====
    if (pathname === '/api/pay-history' && req.method === 'GET') {
        const decoded = verifyToken(req);
        if (!decoded || !decoded.isAdmin) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Unauthorized' }));
        }
        
        const history = (db.payHistory || []).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, history }));
        return true;
    }

    // ===== MARK USER AS PAID (SUCCESSFUL) =====
    if (pathname === '/api/pay-user-stats/success' && req.method === 'POST') {
        const decoded = verifyToken(req);
        if (!decoded || !decoded.isAdmin) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false, message: 'Unauthorized' }));
        }
        
        try {
            const { userId } = JSON.parse(body);
            
            if (!userId) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'User ID required' }));
            }
            
            const user = db.users.find(u => u.bkash === userId);
            if (!user) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'User not found' }));
            }
            
            const stats = db.payUserStats[userId] || { weeklyBDT: 0, totalBDT: 0, postCount: 0 };
            
            db.payHistory = db.payHistory || [];
            db.payHistory.push({
                id: Date.now().toString(),
                userId: userId,
                userName: user.name,
                userAvatar: user.avatar || '',
                userBkash: user.bkash,
                weeklyBDT: stats.weeklyBDT || 0,
                totalBDT: stats.totalBDT || 0,
                postCount: stats.postCount || 0,
                timestamp: new Date().toISOString(),
                adminName: decoded.name || 'Admin'
            });
            
            db.payUserStats[userId] = {
                weeklyBDT: 0,
                totalBDT: 0,
                postCount: 0,
                lastReset: new Date().toISOString(),
                weekStart: new Date().toISOString()
            };
            
            saveDatabase(db);
            
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'Payment marked as successful' }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Error' }));
        }
        return true;
    }

    // ===== GET PROFILE =====
    if (pathname === '/api/me' && req.method === 'GET') {
        const decoded = verifyToken(req);
        if (!decoded) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false }));
        }

        const user = db.users.find(u => u.id === decoded.id);
        if (!user) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            return res.end(JSON.stringify({ success: false }));
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
            success: true,
            user: { name: user.name, bkash: user.bkash, email: user.email, coins: user.coins || 0, withdrawCode: user.withdrawCode, avatar: user.avatar, isAdmin: user.isAdmin || false }
        }));
        return true;
    }

    // ===== GET ALL USERS =====
    if (pathname === '/api/users' && req.method === 'GET') {
        const users = db.users.map(u => ({
            id: u.id,
            name: u.name,
            bkash: u.bkash,
            email: u.email,
            coins: u.coins || 0,
            withdrawCode: u.withdrawCode,
            joinDate: u.joinDate,
            avatar: u.avatar,
            isAdmin: u.isAdmin || false
        }));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, users }));
        return true;
    }

    // ===== GET ALL POSTS =====
    if (pathname === '/api/posts' && req.method === 'GET') {
        const posts = (db.posts || []).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, posts }));
        return true;
    }

    // ===== CREATE POST =====
    if (pathname === '/api/posts' && req.method === 'POST') {
        try {
            const { account, platform, fullPassword, password, userId, userName, userAvatar, token } = JSON.parse(body);
            const decoded = verifyToken({ headers: { authorization: token } });
            
            if (!decoded || (decoded.bkash !== userId && decoded.email !== userId)) {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                return res.end(JSON.stringify({ success: false, message: 'Unauthorized' }));
            }
            
            const newPost = {
                _id: Date.now().toString(),
                account, platform, fullPassword,
                password: password.substring(0, 4) + '****',
                timestamp: new Date().toISOString(),
                userId, userName, userAvatar: userAvatar || '',
                status: 'pending',
                copied: false,
                removed: false,
                adminRemoved: false
            };
            
            db.posts = db.posts || [];
            db.posts.push(newPost);
            
            db.pendingPosts = db.pendingPosts || [];
            db.pendingPosts.push(newPost);
            
            db.notifications = db.notifications || [];
            db.notifications.push({
                id: Date.now(),
                userId: userId,
                message: `📢 New ${platform} post pending approval: ${account}`,
                timestamp: new Date().toISOString(),
                viewed: false
            });
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'Post submitted for approval' }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Post error' }));
        }
        return true;
    }

    // ===== GET PENDING POSTS =====
    if (pathname === '/api/pending-posts' && req.method === 'GET') {
        const showRemoved = parsedUrl.query.showRemoved === 'true';
        let pendingPosts = [];
        
        if (showRemoved) {
            pendingPosts = [...(db.pendingPosts || []), ...(db.removedPendingPosts || [])];
        } else {
            pendingPosts = (db.pendingPosts || []);
        }
        
        pendingPosts.sort((a, b) => {
            if (a.copied && !b.copied) return 1;
            if (!a.copied && b.copied) return -1;
            return new Date(b.timestamp) - new Date(a.timestamp);
        });
        
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, posts: pendingPosts }));
        return true;
    }

    // ===== RESTORE REMOVED PENDING POST =====
    if (pathname.startsWith('/api/pending-posts/') && pathname.endsWith('/restore') && req.method === 'PUT') {
        const postId = pathname.split('/')[3];
        const removedIndex = (db.removedPendingPosts || []).findIndex(p => p._id === postId);
        if (removedIndex !== -1) {
            const post = db.removedPendingPosts[removedIndex];
            post.adminRemoved = false;
            post.removed = false;
            db.pendingPosts = db.pendingPosts || [];
            db.pendingPosts.push(post);
            db.removedPendingPosts.splice(removedIndex, 1);
            
            const mainPostIndex = (db.posts || []).findIndex(p => p._id === postId);
            if (mainPostIndex !== -1) {
                db.posts[mainPostIndex].adminRemoved = false;
                db.posts[mainPostIndex].removed = false;
            }
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Post not found' }));
        }
        return true;
    }

    // ===== APPROVE POST =====
    if (pathname.startsWith('/api/posts/') && pathname.endsWith('/approve') && req.method === 'PUT') {
        const postId = pathname.split('/')[3];
        
        let postIndex = (db.pendingPosts || []).findIndex(p => p._id === postId);
        let post = null;
        
        if (postIndex !== -1) {
            post = db.pendingPosts[postIndex];
            db.pendingPosts.splice(postIndex, 1);
        } else {
            const removedIndex = (db.removedPendingPosts || []).findIndex(p => p._id === postId);
            if (removedIndex !== -1) {
                post = db.removedPendingPosts[removedIndex];
                db.removedPendingPosts.splice(removedIndex, 1);
            }
        }
        
        if (post) {
            post.status = 'approved';
            post.approvedAt = new Date().toISOString();
            post.removed = false;
            post.adminRemoved = false;
            db.approvedPosts = db.approvedPosts || [];
            db.approvedPosts.push(post);
            
            const mainPostIndex = (db.posts || []).findIndex(p => p._id === postId);
            if (mainPostIndex !== -1) {
                db.posts[mainPostIndex].status = 'approved';
                db.posts[mainPostIndex].removed = false;
                db.posts[mainPostIndex].adminRemoved = false;
            }
            
            const reward = post.platform === 'gmail' ? 3 : 4;
            const userIndex = db.users.findIndex(u => u.bkash === post.userId || u.email === post.userId);
            if (userIndex !== -1) {
                db.users[userIndex].coins = (db.users[userIndex].coins || 0) + reward;
            }
            
            updatePayUserStats(db, post.userId, reward);
            
            db.notifications = db.notifications || [];
            db.notifications.push({
                id: Date.now(),
                userId: post.userId,
                message: `✅ Your ${post.platform} post was approved! +${reward} BDT added!`,
                timestamp: new Date().toISOString(),
                viewed: false
            });
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, reward: reward }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false }));
        }
        return true;
    }

    // ===== REJECT POST =====
    if (pathname.startsWith('/api/posts/') && pathname.endsWith('/reject') && req.method === 'PUT') {
        const postId = pathname.split('/')[3];
        const postIndex = (db.pendingPosts || []).findIndex(p => p._id === postId);
        if (postIndex !== -1) {
            const post = db.pendingPosts[postIndex];
            post.status = 'rejected';
            post.rejectedAt = new Date().toISOString();
            db.rejectedPosts = db.rejectedPosts || [];
            db.rejectedPosts.push(post);
            db.pendingPosts.splice(postIndex, 1);
            
            const mainPostIndex = (db.posts || []).findIndex(p => p._id === postId);
            if (mainPostIndex !== -1) {
                db.posts[mainPostIndex].status = 'rejected';
                db.posts[mainPostIndex].removed = true;
            }
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false }));
        }
        return true;
    }

    // ===== REMOVE FROM PENDING =====
    if (pathname.startsWith('/api/pending-posts/') && req.method === 'DELETE' && !pathname.endsWith('/restore')) {
        const postId = pathname.split('/').pop();
        const postIndex = (db.pendingPosts || []).findIndex(p => p._id === postId);
        if (postIndex !== -1) {
            const post = db.pendingPosts[postIndex];
            post.adminRemoved = true;
            post.removed = true;
            db.removedPendingPosts = db.removedPendingPosts || [];
            db.removedPendingPosts.push(post);
            db.pendingPosts.splice(postIndex, 1);
            
            const mainPostIndex = (db.posts || []).findIndex(p => p._id === postId);
            if (mainPostIndex !== -1) {
                db.posts[mainPostIndex].adminRemoved = true;
                db.posts[mainPostIndex].removed = true;
            }
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false }));
        }
        return true;
    }

    // ===== MARK POST AS COPIED =====
    if (pathname.startsWith('/api/posts/') && pathname.endsWith('/copied') && req.method === 'PUT') {
        const postId = pathname.split('/')[3];
        
        const pendingIndex = (db.pendingPosts || []).findIndex(p => p._id === postId);
        if (pendingIndex !== -1) {
            db.pendingPosts[pendingIndex].copied = true;
        }
        
        const removedIndex = (db.removedPendingPosts || []).findIndex(p => p._id === postId);
        if (removedIndex !== -1) {
            db.removedPendingPosts[removedIndex].copied = true;
        }
        
        const mainPostIndex = (db.posts || []).findIndex(p => p._id === postId);
        if (mainPostIndex !== -1) {
            db.posts[mainPostIndex].copied = true;
        }
        
        saveDatabase(db);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== GET APPROVED POSTS =====
    if (pathname === '/api/approved-posts' && req.method === 'GET') {
        const approvedPosts = (db.approvedPosts || []).sort((a, b) => new Date(b.approvedAt) - new Date(a.approvedAt));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, posts: approvedPosts }));
        return true;
    }

    // ===== GET REJECTED POSTS =====
    if (pathname === '/api/rejected-posts' && req.method === 'GET') {
        const rejectedPosts = (db.rejectedPosts || []).sort((a, b) => new Date(b.rejectedAt) - new Date(a.rejectedAt));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, posts: rejectedPosts }));
        return true;
    }

    // ===== GET USER POSTS =====
    if (pathname.startsWith('/api/user-posts/') && req.method === 'GET') {
        const userId = pathname.split('/').pop();
        const posts = (db.posts || []).filter(p => p.userId === userId).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, posts }));
        return true;
    }

    // ===== GET STATS =====
    if (pathname === '/api/stats' && req.method === 'GET') {
        const totalUsers = db.users.filter(u => !u.isAdmin).length;
        const totalPosts = (db.posts || []).filter(p => p.status === 'approved').length;
        const totalCoins = db.users.reduce((sum, u) => sum + (u.coins || 0), 0);
        const pendingCount = (db.pendingPosts || []).length;
        const approvedCount = (db.approvedPosts || []).length;
        const rejectedCount = (db.rejectedPosts || []).length;
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, totalUsers, totalPosts, totalCoins, pendingCount, approvedCount, rejectedCount }));
        return true;
    }

    // ===== UPDATE USER COINS =====
    if (pathname.startsWith('/api/users/') && pathname.endsWith('/coins') && req.method === 'POST') {
        const identifier = pathname.split('/')[3];
        const { amount, action } = JSON.parse(body);
        const userIndex = db.users.findIndex(u => u.bkash === identifier || u.email === identifier);
        if (userIndex !== -1) {
            if (action === 'add') db.users[userIndex].coins = (db.users[userIndex].coins || 0) + amount;
            else if (action === 'remove') db.users[userIndex].coins = Math.max(0, (db.users[userIndex].coins || 0) - amount);
            saveDatabase(db);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== GET NOTIFICATIONS =====
    if (pathname.startsWith('/api/notifications/') && req.method === 'GET') {
        const userId = pathname.split('/').pop();
        const notifications = (db.notifications || []).filter(n => n.userId === userId).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 50);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, notifications }));
        return true;
    }

    // ===== MARK NOTIFICATIONS VIEWED =====
    if (pathname.startsWith('/api/notifications/') && pathname.endsWith('/view') && req.method === 'PUT') {
        const userId = pathname.split('/')[3];
        (db.notifications || []).forEach(n => { if (n.userId === userId) n.viewed = true; });
        saveDatabase(db);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== CLEAR NOTIFICATIONS =====
    if (pathname.startsWith('/api/notifications/') && req.method === 'DELETE') {
        const userId = pathname.split('/').pop();
        db.notifications = (db.notifications || []).filter(n => n.userId !== userId);
        saveDatabase(db);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== CREATE WITHDRAWAL =====
    if (pathname === '/api/withdrawals' && req.method === 'POST') {
        try {
            const { userName, userBkash, amount, code } = JSON.parse(body);
            db.withdrawals = db.withdrawals || [];
            db.withdrawals.push({
                _id: Date.now().toString(), userName, userBkash, amount, code,
                timestamp: new Date().toISOString(), status: 'pending'
            });
            const userIndex = db.users.findIndex(u => u.bkash === userBkash);
            if (userIndex !== -1) db.users[userIndex].coins = (db.users[userIndex].coins || 0) - amount;
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } catch (error) {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false }));
        }
        return true;
    }

    // ===== GET WITHDRAWALS =====
    if (pathname === '/api/withdrawals' && req.method === 'GET') {
        const withdrawals = (db.withdrawals || []).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true, withdrawals }));
        return true;
    }

    // ===== COMPLETE WITHDRAWAL =====
    if (pathname.startsWith('/api/withdrawals/') && pathname.endsWith('/complete') && req.method === 'PUT') {
        const id = pathname.split('/')[3];
        const withdrawalIndex = (db.withdrawals || []).findIndex(w => w._id === id);
        if (withdrawalIndex !== -1) {
            db.withdrawals[withdrawalIndex].status = 'completed';
            saveDatabase(db);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== UPDATE USER AVATAR =====
    if (pathname.startsWith('/api/users/') && pathname.endsWith('/avatar') && req.method === 'PUT') {
        const identifier = pathname.split('/')[3];
        const { avatar } = JSON.parse(body);
        const userIndex = db.users.findIndex(u => u.bkash === identifier || u.email === identifier);
        if (userIndex !== -1) {
            db.users[userIndex].avatar = avatar;
            
            (db.posts || []).forEach(p => {
                if (p.userId === identifier) p.userAvatar = avatar;
            });
            (db.pendingPosts || []).forEach(p => {
                if (p.userId === identifier) p.userAvatar = avatar;
            });
            (db.approvedPosts || []).forEach(p => {
                if (p.userId === identifier) p.userAvatar = avatar;
            });
            (db.rejectedPosts || []).forEach(p => {
                if (p.userId === identifier) p.userAvatar = avatar;
            });
            
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false }));
        }
        return true;
    }

    // ===== DELETE USER =====
    if (pathname.startsWith('/api/users/') && req.method === 'DELETE') {
        const identifier = pathname.split('/').pop();
        db.users = db.users.filter(u => u.bkash !== identifier && u.email !== identifier);
        db.posts = (db.posts || []).filter(p => p.userId !== identifier);
        db.notifications = (db.notifications || []).filter(n => n.userId !== identifier);
        saveDatabase(db);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== ADMIN SEND MONEY =====
    if (pathname === '/api/admin/send-money' && req.method === 'POST') {
        const { toBkash, amount } = JSON.parse(body);
        const userIndex = db.users.findIndex(u => u.bkash === toBkash);
        if (userIndex !== -1) {
            db.users[userIndex].coins = (db.users[userIndex].coins || 0) + amount;
            db.adminHistory = db.adminHistory || [];
            db.adminHistory.push({ id: Date.now(), toBkash, amount, timestamp: new Date().toISOString() });
            db.notifications = db.notifications || [];
            db.notifications.push({ id: Date.now(), userId: toBkash, message: `💰 Admin sent ${amount} BDT!`, timestamp: new Date().toISOString(), viewed: false });
            saveDatabase(db);
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== SEND NOTIFICATION =====
    if (pathname === '/api/notifications/send' && req.method === 'POST') {
        const { target, message } = JSON.parse(body);
        db.notifications = db.notifications || [];
        if (target) {
            db.notifications.push({ id: Date.now(), userId: target, message, timestamp: new Date().toISOString(), viewed: false });
        } else {
            db.users.filter(u => !u.isAdmin).forEach(u => {
                db.notifications.push({ id: Date.now() + Math.random(), userId: u.bkash, message, timestamp: new Date().toISOString(), viewed: false });
            });
        }
        saveDatabase(db);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ success: true }));
        return true;
    }

    // ===== UPDATE POST =====
    if (pathname.startsWith('/api/posts/') && req.method === 'PUT' && !pathname.endsWith('/approve') && !pathname.endsWith('/reject') && !pathname.endsWith('/copied')) {
        const postId = pathname.split('/').pop();
        const { account, fullPassword } = JSON.parse(body);
        const postIndex = (db.posts || []).findIndex(p => p._id === postId);
        if (postIndex !== -1) {
            db.posts[postIndex].account = account;
            db.posts[postIndex].fullPassword = fullPassword;
            db.posts[postIndex].password = fullPassword.substring(0, 4) + '****';
            saveDatabase(db);
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: true, message: 'Post updated' }));
        } else {
            res.writeHead(200, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ success: false, message: 'Post not found' }));
        }
        return true;
    }

    return false;
}

const server = http.createServer((req, res) => {
    const parsedUrl = url.parse(req.url, true);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

    if (req.method === 'OPTIONS') {
        res.writeHead(200);
        res.end();
        return;
    }

    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', async () => {
        if (parsedUrl.pathname.startsWith('/api/')) {
            res.setHeader('Content-Type', 'application/json');
            const handled = await handleAPI(req, res, parsedUrl, body);
            if (!handled) {
                res.writeHead(404);
                res.end(JSON.stringify({ error: 'API endpoint not found' }));
            }
        } else {
            let filePath = path.join(__dirname, 'public', parsedUrl.pathname === '/' ? 'index.html' : parsedUrl.pathname);
            let contentType = 'text/html';
            
            if (parsedUrl.pathname.endsWith('.css')) {
                contentType = 'text/css';
            } else if (parsedUrl.pathname.endsWith('.js')) {
                contentType = 'application/javascript';
            } else if (parsedUrl.pathname.endsWith('.png') || parsedUrl.pathname.endsWith('.jpg') || parsedUrl.pathname.endsWith('.jpeg')) {
                contentType = 'image/' + parsedUrl.pathname.split('.').pop();
            }
            
            if (!fs.existsSync(filePath) || parsedUrl.pathname === '/') {
                filePath = path.join(__dirname, 'public', 'index.html');
            }
            
            fs.readFile(filePath, (err, content) => {
                if (err) {
                    res.writeHead(404);
                    res.end('File not found');
                } else {
                    res.writeHead(200, { 'Content-Type': contentType });
                    res.end(content);
                }
            });
        }
    });
});

server.listen(PORT, () => {
    console.log(`🚀 Server running: http://localhost:${PORT}`);
    console.log(`👑 Admin Login: Number = ${ADMIN_NUMBER}, Password = ${ADMIN_PASSWORD}`);
});
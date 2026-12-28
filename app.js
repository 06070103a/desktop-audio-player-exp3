// 校园跑腿 - 全局逻辑与全局状态
// userInfo / isLoggedIn / unreadCount 集中保存在 globalData，页面在 onShow 中刷新，
// 避免每个页面各自重复读取缓存造成状态不一致。

const { store } = require('./utils/errand-store');
const request = require('./utils/request');

const USER_KEY = 'campus_errand_user';

App({
    globalData: {
        appName: '校园跑腿',
        userInfo: null,
        isLoggedIn: false,
        unreadCount: 0,
        apiMode: 'local',
    },

    onLaunch() {
        this.refreshGlobalState();
    },

    // 读取本机模拟用户（同步），未登录返回 null；保留旧接口名以兼容页面。
    getCurrentUser() {
        try {
            const user = wx.getStorageSync(USER_KEY);
            if (user && typeof user.id === 'string' && typeof user.name === 'string') {
                return user;
            }
        } catch (error) {
            // 忽略，视为未登录
        }
        return null;
    },

    getGlobalState() {
        return Object.assign({}, this.globalData, {
            userInfo: this.globalData.userInfo ? Object.assign({}, this.globalData.userInfo) : null,
        });
    },

    // 登录（模拟授权）：写入本地用户并刷新全局状态。
    login(user) {
        try {
            wx.setStorageSync(USER_KEY, user);
        } catch (error) {
            // 存储不可用时仍允许本次会话进入
        }
        return this.refreshGlobalState();
    },

    signOut() {
        try {
            wx.removeStorageSync(USER_KEY);
        } catch (error) {
            // 忽略
        }
        return this.refreshGlobalState();
    },

    // 从缓存与任务列表重算全局状态；未读订单数 = 非自己发布且待接单的任务数。
    refreshGlobalState() {
        const user = this.getCurrentUser();
        this.globalData.userInfo = user;
        this.globalData.isLoggedIn = !!user;
        this.globalData.apiMode = request.isRemoteMode() ? 'remote' : 'local';
        if (!user) {
            this.globalData.unreadCount = 0;
            return Promise.resolve(this.getGlobalState());
        }
        return store.list().then(result => {
            const tasks = result.error ? [] : (result.data || []);
            this.globalData.unreadCount = tasks.filter(task =>
                task.status === 'PENDING' && task.publisher !== '我').length;
            return this.getGlobalState();
        });
    },
});

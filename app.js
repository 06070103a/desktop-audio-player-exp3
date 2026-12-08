// 校园跑腿 - 课堂作业演示版
// 模拟用户身份保存在本机缓存，不涉及微信登录、验证码或后端。

const USER_KEY = 'campus_errand_user';

App({
    globalData: {
        appName: '校园跑腿',
    },

    // 读取本机模拟用户（同步），未登录返回 null。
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

    signOut() {
        try {
            wx.removeStorageSync(USER_KEY);
        } catch (error) {
            // 忽略
        }
    },
});

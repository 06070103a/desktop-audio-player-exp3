// 模拟微信授权登录组件（课堂作业演示用）
// 不调用真实微信登录，也不发验证码：点一下授权，本地记住一个模拟用户身份即可。
// 登录成功触发 signedin 事件，并携带模拟用户 { id, name }。

const USER_KEY = 'campus_errand_user';
const DEFAULT_NAME = '校园同学';

Component({
    data: {
        nickname: '',
    },

    methods: {
        onNicknameInput(event) {
            this.setData({ nickname: event.detail.value });
        },

        handleLogin() {
            const name = (this.data.nickname || '').trim() || DEFAULT_NAME;
            const user = { id: 'demo-user', name: name };
            const app = getApp();
            if (app && typeof app.login === 'function') {
                app.login(user);
            } else {
                try {
                    wx.setStorageSync(USER_KEY, user);
                } catch (error) {
                    // 存储不可用时仍允许本次会话进入
                }
            }
            this.triggerEvent('signedin', user);
        },
    },
});

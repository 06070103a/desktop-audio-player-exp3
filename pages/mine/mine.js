const { store } = require('../../utils/errand-store');

Page({
    data: {
        authState: 'checking',
        viewState: 'loading',
        published: [],
        taken: [],
        stats: { published: 0, taken: 0, finished: 0 },
        unreadCount: 0,
        userName: '',
    },

    onShow() {
        this.restore();
    },

    restore() {
        getApp().refreshGlobalState().then(state => {
            this.setData({ unreadCount: state.unreadCount });
            if (!state.isLoggedIn) {
                this.setData({ authState: 'signed-out', published: [], taken: [] });
                return;
            }
            this.setData({ authState: 'signed-in', userName: state.userInfo.name });
            this.loadData();
        });
    },

    onSignedIn() {
        this.restore();
    },

    loadData() {
        this.setData({ viewState: 'loading' });
        store.list().then(result => {
            if (result.error) {
                this.setData({ viewState: 'error' });
                return;
            }
            const tasks = (result.data || []).map(task => Object.assign({}, task, {
                timeText: formatTime(task.createdAt),
            }));
            const published = tasks.filter(task => task.publisher === '我');
            const taken = tasks.filter(task => task.taker === '我');
            const finished = taken.filter(task => task.status === 'COMPLETED').length;
            this.setData({
                published,
                taken,
                stats: { published: published.length, taken: taken.length, finished },
                viewState: 'ready',
            });
            getApp().refreshGlobalState().then(state => this.setData({ unreadCount: state.unreadCount }));
        });
    },

    handleFinish(event) {
        store.finish(event.detail.id).then(result => {
            wx.showToast({ title: result.error ? result.error.message : '已完成', icon: result.error ? 'none' : 'success' });
            if (!result.error) this.loadData();
        });
    },

    handleGiveUp(event) {
        wx.showModal({
            title: '放弃接单',
            content: '放弃后任务会退回大厅，其他同学可以接单。确定吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.giveUp(event.detail.id).then(result => {
                    wx.showToast({ title: result.error ? result.error.message : '已退回大厅', icon: result.error ? 'none' : 'success' });
                    if (!result.error) this.loadData();
                });
            },
        });
    },

    handleCancel(event) {
        wx.showModal({
            title: '取消订单',
            content: '确定取消这条任务吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.cancel(event.detail.id).then(result => {
                    wx.showToast({ title: result.error ? result.error.message : '已取消', icon: result.error ? 'none' : 'success' });
                    if (!result.error) this.loadData();
                });
            },
        });
    },

    handleRemove(event) {
        wx.showModal({
            title: '删除任务',
            content: '确定要删除这条任务吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.remove(event.detail.id).then(result => {
                    wx.showToast({ title: result.error ? result.error.message : '已删除', icon: result.error ? 'none' : 'success' });
                    if (!result.error) this.loadData();
                });
            },
        });
    },

    handleDetail(event) {
        wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(event.detail.id) });
    },

    handleRate(event) {
        wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(event.detail.id) + '&focus=rate' });
    },

    handleRoute(event) {
        const d = event.detail || {};
        wx.navigateTo({
            url: '/pages/route/route?from=' + encodeURIComponent(d.from || '') + '&to=' + encodeURIComponent(d.to || ''),
        });
    },

    handleRetry() {
        this.loadData();
    },

    handleSignOut() {
        getApp().signOut().then(state => {
            this.setData({
                authState: 'signed-out',
                published: [],
                taken: [],
                unreadCount: state.unreadCount,
            });
        });
    },
});

function formatTime(timestamp) {
    const diff = Math.max(0, Date.now() - Number(timestamp) || 0);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return minutes + ' 分钟前';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' 小时前';
    return Math.floor(hours / 24) + ' 天前';
}

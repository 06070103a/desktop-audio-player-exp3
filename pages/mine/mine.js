const { store } = require('../../utils/errand-store');

Page({
    data: {
        authState: 'checking',
        viewState: 'loading',
        published: [],
        taken: [],
        stats: { published: 0, taken: 0, finished: 0 },
        userName: '',
    },

    onShow() {
        this.restore();
    },

    restore() {
        const user = getApp().getCurrentUser();
        if (!user) {
            this.setData({ authState: 'signed-out', published: [], taken: [] });
            return;
        }
        this.setData({ authState: 'signed-in', userName: user.name });
        this.loadData();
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
            const tasks = result.data || [];
            const published = tasks.filter(task => task.publisher === '我');
            const taken = tasks.filter(task => task.taker === '我');
            const finished = taken.filter(task => task.status === 'done').length;
            this.setData({
                published,
                taken,
                stats: { published: published.length, taken: taken.length, finished },
                viewState: 'ready',
            });
        });
    },

    handleFinish(event) {
        const id = event.currentTarget.dataset.id;
        store.finish(id).then(result => {
            if (result.error) {
                wx.showToast({ title: result.error.message || '操作失败', icon: 'none' });
                return;
            }
            wx.showToast({ title: '已完成', icon: 'success' });
            this.loadData();
        });
    },

    handleGiveUp(event) {
        const id = event.currentTarget.dataset.id;
        wx.showModal({
            title: '放弃接单',
            content: '放弃后任务会退回大厅，其他同学可以接单。确定吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) {
                    return;
                }
                store.giveUp(id).then(result => {
                    if (result.error) {
                        wx.showToast({ title: result.error.message || '操作失败', icon: 'none' });
                        return;
                    }
                    wx.showToast({ title: '已退回大厅', icon: 'success' });
                    this.loadData();
                });
            },
        });
    },

    handleRemove(event) {
        const id = event.currentTarget.dataset.id;
        wx.showModal({
            title: '删除任务',
            content: '确定要删除这条任务吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) {
                    return;
                }
                store.remove(id).then(result => {
                    if (result.error) {
                        wx.showToast({ title: result.error.message || '删除失败', icon: 'none' });
                        return;
                    }
                    wx.showToast({ title: '已删除', icon: 'success' });
                    this.loadData();
                });
            },
        });
    },

    handleRetry() {
        this.loadData();
    },

    handleSignOut() {
        getApp().signOut();
        this.setData({ authState: 'signed-out', published: [], taken: [] });
    },
});

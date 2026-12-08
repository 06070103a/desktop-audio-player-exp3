const { store } = require('../../utils/errand-store');

const FILTERS = [
    { key: 'all', label: '全部' },
    { key: 'open', label: '待接单' },
    { key: 'doing', label: '进行中' },
    { key: 'done', label: '已完成' },
];

Page({
    data: {
        authState: 'checking',
        viewState: 'loading',
        filters: FILTERS,
        filter: 'all',
        tasks: [],
        visibleTasks: [],
        openCount: 0,
        userName: '',
        takingId: '',
    },

    onShow() {
        this.restore();
    },

    restore() {
        const user = getApp().getCurrentUser();
        if (!user) {
            this.setData({ authState: 'signed-out', tasks: [], visibleTasks: [], openCount: 0 });
            return;
        }
        this.setData({ authState: 'signed-in', userName: user.name });
        this.loadTasks();
    },

    onSignedIn() {
        this.restore();
    },

    loadTasks() {
        this.setData({ viewState: 'loading' });
        store.list().then(result => {
            if (result.error) {
                this.setData({ viewState: 'error' });
                return;
            }
            const tasks = (result.data || []).map(task => Object.assign({}, task, {
                timeText: formatTime(task.createdAt),
            }));
            const openCount = tasks.filter(task => task.status === 'open').length;
            this.setData({
                tasks,
                openCount,
                viewState: tasks.length === 0 ? 'empty' : 'ready',
            });
            this.applyFilter(this.data.filter);
        });
    },

    applyFilter(filter) {
        const tasks = this.data.tasks;
        const visibleTasks = filter === 'all'
            ? tasks
            : tasks.filter(task => task.status === filter);
        this.setData({ filter, visibleTasks });
    },

    handleFilter(event) {
        this.applyFilter(event.currentTarget.dataset.key);
    },

    handleTake(event) {
        const id = event.currentTarget.dataset.id;
        // 防止连点：同一条任务正在提交时忽略后续点击。
        if (this.data.takingId) {
            return;
        }
        this.setData({ takingId: id });
        store.take(id).then(result => {
            this.setData({ takingId: '' });
            if (result.error) {
                wx.showToast({ title: result.error.message || '接单失败', icon: 'none' });
                return;
            }
            wx.showToast({ title: '接单成功', icon: 'success' });
            this.loadTasks();
        });
    },

    handleViewRoute(event) {
        const id = event.currentTarget.dataset.id;
        const task = this.data.tasks.find(item => item.id === id);
        if (!task) {
            return;
        }
        wx.navigateTo({
            url: '/pages/route/route?from=' + encodeURIComponent(task.from) + '&to=' + encodeURIComponent(task.to),
        });
    },

    handleRetry() {
        this.loadTasks();
    },

    handleSignOut() {
        getApp().signOut();
        this.setData({ authState: 'signed-out', tasks: [], visibleTasks: [], openCount: 0 });
    },

    onPullDownRefresh() {
        if (this.data.authState === 'signed-in') {
            this.loadTasks();
        }
        wx.stopPullDownRefresh();
    },
});

function formatTime(timestamp) {
    // 设备时间被往前调时 diff 可能为负，钳到 0，避免出现"-5 分钟前"。
    const diff = Math.max(0, Date.now() - Number(timestamp) || 0);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) {
        return '刚刚';
    }
    if (minutes < 60) {
        return minutes + ' 分钟前';
    }
    const hours = Math.floor(minutes / 60);
    if (hours < 24) {
        return hours + ' 小时前';
    }
    return Math.floor(hours / 24) + ' 天前';
}

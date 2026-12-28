const { store } = require('../../utils/errand-store');

const FILTERS = [
    { key: 'ALL', label: '全部' },
    { key: 'PENDING', label: '待接单' },
    { key: 'ONGOING', label: '进行中' },
    { key: 'COMPLETED', label: '已完成' },
    { key: 'CANCELLED', label: '已取消' },
];
const PAGE_SIZE = 4;

Page({
    data: {
        authState: 'checking',
        viewState: 'loading',
        filters: FILTERS,
        filter: 'ALL',
        page: 1,
        pageSize: PAGE_SIZE,
        hasMore: false,
        loadingMore: false,
        visibleTasks: [],
        openCount: 0,
        unreadCount: 0,
        userName: '',
        takingId: '',
    },

    onShow() {
        this.restore();
    },

    restore() {
        getApp().refreshGlobalState().then(state => {
            this.setData({ unreadCount: state.unreadCount });
            if (!state.isLoggedIn) {
                this.setData({
                    authState: 'signed-out',
                    visibleTasks: [],
                    openCount: 0,
                    viewState: 'empty',
                });
                return;
            }
            this.setData({ authState: 'signed-in', userName: state.userInfo.name });
            this.reload();
        });
    },

    onSignedIn() {
        this.restore();
    },

    reload() {
        this.setData({ page: 1, hasMore: false, loadingMore: false });
        return this.loadPage(1, false);
    },

    // 分页加载：下拉刷新重置 page=1；触底加载 page+1，并按 id 去重防止重复数据。
    loadPage(page, append) {
        if (append) {
            this.setData({ loadingMore: true });
        } else {
            this.setData({ viewState: 'loading' });
        }
        return store.query({ page, pageSize: this.data.pageSize, status: this.data.filter }).then(result => {
            const more = append ? { loadingMore: false } : { loadingMore: false };
            if (result.error) {
                this.setData(Object.assign(more, { viewState: 'error' }));
                return;
            }
            const payload = result.data || { items: [], hasMore: false };
            const incoming = (payload.items || []).map(task => Object.assign({}, task, {
                timeText: formatTime(task.createdAt),
            }));
            const oldItems = append ? this.data.visibleTasks : [];
            const seen = {};
            oldItems.forEach(item => { seen[item.id] = true; });
            const merged = oldItems.concat(incoming.filter(item => {
                if (seen[item.id]) return false;
                seen[item.id] = true;
                return true;
            }));
            return store.list().then(allResult => {
                const all = allResult.error ? [] : (allResult.data || []);
                const openCount = all.filter(task => task.status === 'PENDING').length;
                this.setData(Object.assign(more, {
                    page,
                    visibleTasks: merged,
                    openCount,
                    hasMore: !!payload.hasMore,
                    viewState: merged.length === 0 ? 'empty' : 'ready',
                }));
                getApp().refreshGlobalState().then(state => this.setData({ unreadCount: state.unreadCount }));
            });
        });
    },

    handleFilter(event) {
        const key = event.currentTarget.dataset.key;
        this.setData({ filter: key });
        this.reload();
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
            this.reload();
        });
    },

    handleViewDetail(event) {
        wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(event.detail.id) });
    },

    handleViewRoute(event) {
        const detail = event.detail || {};
        wx.navigateTo({
            url: '/pages/route/route?from=' + encodeURIComponent(detail.from || '') + '&to=' + encodeURIComponent(detail.to || ''),
        });
    },

    handleGoPublish() {
        wx.navigateTo({ url: '/pages/publish/publish' });
    },

    handleRetry() {
        this.reload();
    },

    handleSignOut() {
        getApp().signOut().then(state => {
            this.setData({
                authState: 'signed-out',
                visibleTasks: [],
                openCount: 0,
                unreadCount: state.unreadCount,
                viewState: 'empty',
            });
        });
    },

    onPullDownRefresh() {
        if (this.data.authState !== 'signed-in') {
            wx.stopPullDownRefresh();
            return;
        }
        this.reload().then(() => {
            wx.stopPullDownRefresh();
            wx.showToast({ title: '已刷新', icon: 'success', duration: 800 });
        });
    },

    onReachBottom() {
        if (this.data.authState === 'signed-in' && this.data.hasMore && !this.data.loadingMore) {
            this.loadPage(this.data.page + 1, true);
        }
    },
});

function formatTime(timestamp) {
    // 设备时间被往前调时 diff 可能为负，钳到 0，避免出现"-5 分钟前"。
    const diff = Math.max(0, Date.now() - Number(timestamp) || 0);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return minutes + ' 分钟前';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' 小时前';
    return Math.floor(hours / 24) + ' 天前';
}

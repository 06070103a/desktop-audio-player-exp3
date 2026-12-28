const { store } = require('../../utils/errand-store');

const STATUS_FILTERS = [
    { key: 'ALL', label: '全部' },
    { key: 'PENDING', label: '待接单' },
    { key: 'ONGOING', label: '进行中' },
    { key: 'COMPLETED', label: '已完成' },
    { key: 'CANCELLED', label: '已取消' },
];
const ROLES = [
    { key: 'all', label: '全部订单' },
    { key: 'published', label: '我发布的' },
    { key: 'taken', label: '我接的' },
];
const PAGE_SIZE = 4;

Page({
    data: {
        authState: 'checking',
        viewState: 'loading',
        roles: ROLES,
        statusFilters: STATUS_FILTERS,
        role: 'all',
        status: 'ALL',
        page: 1,
        pageSize: PAGE_SIZE,
        hasMore: false,
        loadingMore: false,
        orders: [],
        userName: '',
    },

    onShow() {
        this.restore();
    },

    restore() {
        getApp().refreshGlobalState().then(state => {
            if (!state.isLoggedIn) {
                this.setData({ authState: 'signed-out', orders: [], viewState: 'empty' });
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

    loadPage(page, append) {
        if (append) {
            this.setData({ loadingMore: true });
        } else {
            this.setData({ viewState: 'loading' });
        }
        return store.query({
            page,
            pageSize: this.data.pageSize,
            status: this.data.status,
            role: this.data.role,
        }).then(result => {
            if (result.error) {
                this.setData({ loadingMore: false, viewState: 'error' });
                return;
            }
            const payload = result.data || { items: [], hasMore: false };
            const incoming = (payload.items || []).map(task => Object.assign({}, task, {
                timeText: formatTime(task.createdAt),
            }));
            const oldItems = append ? this.data.orders : [];
            const seen = {};
            oldItems.forEach(item => { seen[item.id] = true; });
            const merged = oldItems.concat(incoming.filter(item => {
                if (seen[item.id]) return false;
                seen[item.id] = true;
                return true;
            }));
            this.setData({
                loadingMore: false,
                page,
                orders: merged,
                hasMore: !!payload.hasMore,
                viewState: merged.length === 0 ? 'empty' : 'ready',
            });
        });
    },

    handleRoleChange(event) {
        this.setData({ role: event.currentTarget.dataset.key });
        this.reload();
    },

    handleStatusChange(event) {
        this.setData({ status: event.currentTarget.dataset.key });
        this.reload();
    },

    handleDetail(event) {
        wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(event.detail.id) });
    },

    handleRoute(event) {
        const d = event.detail || {};
        wx.navigateTo({
            url: '/pages/route/route?from=' + encodeURIComponent(d.from || '') + '&to=' + encodeURIComponent(d.to || ''),
        });
    },

    handleTake(event) {
        store.take(event.detail.id).then(result => {
            wx.showToast({ title: result.error ? result.error.message : '接单成功', icon: result.error ? 'none' : 'success' });
            if (!result.error) this.reload();
        });
    },

    handleCancel(event) {
        this.confirmAction('取消订单', '取消后任务将标记为已取消，确定吗？', () =>
            store.cancel(event.detail.id).then(result => {
                wx.showToast({ title: result.error ? result.error.message : '已取消', icon: result.error ? 'none' : 'success' });
                if (!result.error) this.reload();
            }));
    },

    handleRemove(event) {
        this.confirmAction('删除任务', '确定要删除这条任务吗？', () =>
            store.remove(event.detail.id).then(result => {
                wx.showToast({ title: result.error ? result.error.message : '已删除', icon: result.error ? 'none' : 'success' });
                if (!result.error) this.reload();
            }));
    },

    handleFinish(event) {
        store.finish(event.detail.id).then(result => {
            wx.showToast({ title: result.error ? result.error.message : '已完成', icon: result.error ? 'none' : 'success' });
            if (!result.error) this.reload();
        });
    },

    handleGiveUp(event) {
        this.confirmAction('放弃接单', '放弃后任务会退回大厅，其他同学可以接单。确定吗？', () =>
            store.giveUp(event.detail.id).then(result => {
                wx.showToast({ title: result.error ? result.error.message : '已退回大厅', icon: result.error ? 'none' : 'success' });
                if (!result.error) this.reload();
            }));
    },

    handleRate(event) {
        wx.navigateTo({ url: '/pages/order-detail/order-detail?id=' + encodeURIComponent(event.detail.id) + '&focus=rate' });
    },

    confirmAction(title, content, action) {
        wx.showModal({ title, content, confirmColor: '#e8590c', success: res => {
            if (res.confirm) action();
        } });
    },

    handleRetry() {
        this.reload();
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
    const diff = Math.max(0, Date.now() - Number(timestamp) || 0);
    const minutes = Math.floor(diff / 60000);
    if (minutes < 1) return '刚刚';
    if (minutes < 60) return minutes + ' 分钟前';
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return hours + ' 小时前';
    return Math.floor(hours / 24) + ' 天前';
}

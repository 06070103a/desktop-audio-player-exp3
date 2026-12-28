const { store } = require('../../utils/errand-store');

Page({
    data: {
        viewState: 'loading',
        task: null,
        isPublisher: false,
        isTaker: false,
        ratings: [1, 2, 3, 4, 5],
        rating: 5,
        comment: '',
        showRateForm: false,
        submitting: false,
    },

    onLoad(options) {
        this.taskId = options && options.id ? decodeURIComponent(options.id) : '';
        this.focusRate = options && options.focus === 'rate';
    },

    onShow() {
        this.loadDetail();
    },

    loadDetail() {
        if (!this.taskId) {
            this.setData({ viewState: 'error' });
            return;
        }
        this.setData({ viewState: 'loading' });
        store.detail(this.taskId).then(result => {
            if (result.error || !result.data) {
                this.setData({ viewState: 'error' });
                return;
            }
            const task = result.data;
            this.setData({
                viewState: 'ready',
                task,
                isPublisher: task.publisher === '我',
                isTaker: task.taker === '我',
                rating: task.rating || 5,
                comment: task.comment || '',
                showRateForm: !!this.focusRate && task.status === 'COMPLETED',
            });
        });
    },

    handleTake() {
        store.take(this.taskId).then(result => {
            wx.showToast({ title: result.error ? result.error.message : '接单成功', icon: result.error ? 'none' : 'success' });
            if (!result.error) this.loadDetail();
        });
    },

    handleFinish() {
        store.finish(this.taskId).then(result => {
            wx.showToast({ title: result.error ? result.error.message : '已标记完成', icon: result.error ? 'none' : 'success' });
            if (!result.error) this.loadDetail();
        });
    },

    handleGiveUp() {
        wx.showModal({
            title: '放弃接单',
            content: '放弃后任务会退回大厅，其他同学可以接单。确定吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.giveUp(this.taskId).then(result => {
                    wx.showToast({ title: result.error ? result.error.message : '已退回大厅', icon: result.error ? 'none' : 'success' });
                    if (!result.error) this.loadDetail();
                });
            },
        });
    },

    handleCancel() {
        wx.showModal({
            title: '取消订单',
            content: '取消后该任务将标记为「已取消」，确定吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.cancel(this.taskId).then(result => {
                    wx.showToast({ title: result.error ? result.error.message : '订单已取消', icon: result.error ? 'none' : 'success' });
                    if (!result.error) this.loadDetail();
                });
            },
        });
    },

    handleRemove() {
        wx.showModal({
            title: '删除任务',
            content: '确定要删除这条任务吗？',
            confirmColor: '#e8590c',
            success: res => {
                if (!res.confirm) return;
                store.remove(this.taskId).then(result => {
                    if (result.error) {
                        wx.showToast({ title: result.error.message, icon: 'none' });
                        return;
                    }
                    wx.navigateBack();
                });
            },
        });
    },

    handleOpenRate() {
        this.setData({ showRateForm: true });
    },

    handleRatingChange(event) {
        this.setData({ rating: Number(event.currentTarget.dataset.value) });
    },

    handleCommentInput(event) {
        this.setData({ comment: event.detail.value });
    },

    handleSubmitRate() {
        if (this.data.submitting) return;
        this.setData({ submitting: true });
        store.rate(this.taskId, this.data.rating, this.data.comment).then(result => {
            this.setData({ submitting: false });
            wx.showToast({ title: result.error ? result.error.message : '评价已提交', icon: result.error ? 'none' : 'success' });
            if (!result.error) {
                this.setData({ showRateForm: false });
                this.loadDetail();
            }
        });
    },

    handleViewRoute() {
        const task = this.data.task;
        if (!task) return;
        wx.navigateTo({
            url: '/pages/route/route?from=' + encodeURIComponent(task.from) + '&to=' + encodeURIComponent(task.to),
        });
    },

    handleRetry() {
        this.loadDetail();
    },
});

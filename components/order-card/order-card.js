// 订单卡片组件：由属性接收任务对象，按「角色 + 状态」决定操作按钮，
// 通过 triggerEvent 把用户操作回传给父页面，页面不直接操作组件内部界面。
Component({
    properties: {
        task: { type: Object, value: {} },
        mode: { type: String, value: 'hall' },
        busy: { type: Boolean, value: false },
    },

    methods: {
        noop() {},

        onTake() {
            this.triggerEvent('take', { id: this.data.task.id });
        },
        onDetail() {
            this.triggerEvent('detail', { id: this.data.task.id });
        },
        onRoute() {
            this.triggerEvent('route', {
                id: this.data.task.id,
                from: this.data.task.from,
                to: this.data.task.to,
            });
        },
        onFinish() {
            this.triggerEvent('finish', { id: this.data.task.id });
        },
        onGiveUp() {
            this.triggerEvent('giveup', { id: this.data.task.id });
        },
        onCancel() {
            this.triggerEvent('cancel', { id: this.data.task.id });
        },
        onRemove() {
            this.triggerEvent('remove', { id: this.data.task.id });
        },
        onRate() {
            this.triggerEvent('rate', { id: this.data.task.id });
        },
    },
});
